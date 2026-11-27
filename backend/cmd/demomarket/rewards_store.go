package main

// The partner programme and rewards, in Postgres and in memory: partner
// applications, who referred whom, the rebate each referred client's trade
// earned, loyalty points, promotion codes taken, and how far the rewards
// job has read the trading server's deals.
//
// A rebate and a points entry are each unique per deal, so reading the
// same deal twice (after a restart, say) never pays twice. Rebates are paid
// in batches: a batch is first claimed under a key, then paid as one money
// operation with that key, then marked paid. A batch claimed but not yet
// marked is found again and paid under the same key, which the ledger
// accepts only once.

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	partnerPending  = "pending"
	partnerApproved = "approved"
	partnerRejected = "rejected"
)

type Partner struct {
	UserID    int64
	Status    string
	Code      string // given on approval
	Website   string
	Promotion string // how they will promote us
	Audience  string // who they reach
	Reason    string // why an application was turned down
	Payout    string // wallet | login:N
	Created   time.Time
	Decided   *time.Time
}

// Referral is a client a partner brought in, with what their trades earned.
type Referral struct {
	ClientID  int64
	PartnerID int64
	Created   time.Time
	Trades    int
	Volume    int64 // units; 10000 to a lot
	Earned    int64 // minor units
}

type Rebate struct {
	ID        int64
	PartnerID int64
	ClientID  int64
	Deal      int64
	Login     int64
	Symbol    string
	Volume    int64
	Amount    int64 // minor units
	PayoutKey string
	PaidOp    int64
	Created   time.Time
}

type PointsEntry struct {
	ID      int64
	UserID  int64
	Points  int64
	Reason  string // trade
	Deal    int64  // the deal that earned them; 0 for none
	Detail  string
	Created time.Time
	// Detail's English template and values, for the client to translate
	// (phrases.go); empty on older entries.
	DetailTemplate string
	Vars           map[string]any
}

type PromoRedemption struct {
	UserID       int64
	Code         string
	TermsVersion string
	OpID         int64
	Amount       int64
	Created      time.Time
}

type RewardsStore interface {
	// ApplyPartner files an application. One that is pending or approved
	// cannot be filed again (errDuplicate); a rejected one can.
	ApplyPartner(ctx context.Context, p Partner) (*Partner, error)
	PartnerByUser(ctx context.Context, userID int64) (*Partner, error)
	PartnerByCode(ctx context.Context, code string) (*Partner, error)
	PartnersByStatus(ctx context.Context, status string, limit int) ([]Partner, error)
	// DecidePartner approves (with a code) or rejects a pending application
	// (errStateChanged otherwise; errDuplicate when the code is taken).
	DecidePartner(ctx context.Context, userID int64, status, code, reason string) (*Partner, error)
	// SetPartnerPayout changes where an approved partner is paid.
	SetPartnerPayout(ctx context.Context, userID int64, payout string) (*Partner, error)

	// AddReferral records who referred a client; only the first counts.
	AddReferral(ctx context.Context, clientID, partnerID int64) (bool, error)
	ReferralOf(ctx context.Context, clientID int64) (int64, bool, error)
	Referrals(ctx context.Context, partnerID int64) ([]Referral, error)

	// AddRebate records a rebate; false when the deal already earned one.
	AddRebate(ctx context.Context, r Rebate) (bool, error)
	Rebates(ctx context.Context, partnerID int64, limit int) ([]Rebate, error)
	// UnpaidRebates is what the partner earned and was not paid yet.
	UnpaidRebates(ctx context.Context, partnerID int64) (int64, error)
	// PartnersOwed lists the partners with rebates not yet paid.
	PartnersOwed(ctx context.Context) ([]int64, error)
	// ClaimRebates returns the partner's claimed but unpaid batch, or else
	// claims every unclaimed rebate under key when they come to at least
	// min. An empty key means there is nothing to pay yet.
	ClaimRebates(ctx context.Context, partnerID int64, key string, min int64) (string, int64, error)
	// SettleRebates marks a claimed batch as paid by the operation.
	SettleRebates(ctx context.Context, partnerID int64, key string, opID int64) error

	// AddPoints records points; false when the deal already earned some.
	AddPoints(ctx context.Context, e PointsEntry) (bool, error)
	PointsHistory(ctx context.Context, userID int64, limit int) ([]PointsEntry, error)
	PointsTotal(ctx context.Context, userID int64) (int64, error)

	// AddRedemption records a promotion taken; false when it already was.
	AddRedemption(ctx context.Context, r PromoRedemption) (bool, error)
	Redemptions(ctx context.Context, userID int64) ([]PromoRedemption, error)

	// RewardCursor is the last deal the rewards job read; false before its
	// first run.
	RewardCursor(ctx context.Context) (int64, bool, error)
	SetRewardCursor(ctx context.Context, ticket int64) error
}

const rewardsSchema = `
CREATE TABLE IF NOT EXISTS partners (
  user_id    BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status     TEXT NOT NULL,
  code       TEXT UNIQUE,
  website    TEXT NOT NULL DEFAULT '',
  promotion  TEXT NOT NULL DEFAULT '',
  audience   TEXT NOT NULL DEFAULT '',
  reason     TEXT NOT NULL DEFAULT '',
  payout     TEXT NOT NULL DEFAULT 'wallet',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS partners_status ON partners(status, created_at);
CREATE TABLE IF NOT EXISTS referrals (
  client_id  BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  partner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (client_id <> partner_id)
);
CREATE INDEX IF NOT EXISTS referrals_partner ON referrals(partner_id);
CREATE TABLE IF NOT EXISTS partner_rebates (
  id           BIGSERIAL PRIMARY KEY,
  partner_id   BIGINT NOT NULL REFERENCES users(id),
  client_id    BIGINT NOT NULL REFERENCES users(id),
  deal         BIGINT NOT NULL UNIQUE,
  login        BIGINT NOT NULL,
  symbol       TEXT NOT NULL,
  volume       BIGINT NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  payout_key   TEXT NOT NULL DEFAULT '',
  paid_op_id   BIGINT NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS partner_rebates_partner ON partner_rebates(partner_id, id DESC);
CREATE INDEX IF NOT EXISTS partner_rebates_unpaid ON partner_rebates(partner_id) WHERE paid_op_id = 0;
CREATE TABLE IF NOT EXISTS reward_points (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  points     BIGINT NOT NULL,
  reason     TEXT NOT NULL,
  deal       BIGINT NOT NULL DEFAULT 0,
  detail     TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE reward_points
  ADD COLUMN IF NOT EXISTS detail_template TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS vars            JSONB NOT NULL DEFAULT '{}';
CREATE UNIQUE INDEX IF NOT EXISTS reward_points_deal ON reward_points(deal) WHERE deal > 0;
CREATE INDEX IF NOT EXISTS reward_points_user ON reward_points(user_id, id DESC);
CREATE TABLE IF NOT EXISTS promo_redemptions (
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code          TEXT NOT NULL,
  terms_version TEXT NOT NULL,
  op_id         BIGINT NOT NULL,
  amount_minor  BIGINT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, code)
);
CREATE TABLE IF NOT EXISTS reward_cursor (
  id     INT PRIMARY KEY CHECK (id = 1),
  ticket BIGINT NOT NULL
);
`

func uniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

const partnerColumns = `user_id, status, COALESCE(code, ''), website, promotion, audience, reason, payout, created_at, decided_at`

func scanPartner(row pgx.Row) (*Partner, error) {
	var p Partner
	err := row.Scan(&p.UserID, &p.Status, &p.Code, &p.Website, &p.Promotion, &p.Audience, &p.Reason, &p.Payout, &p.Created, &p.Decided)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	return &p, nil
}

func (s *pgStore) ApplyPartner(ctx context.Context, p Partner) (*Partner, error) {
	out, err := scanPartner(s.pool.QueryRow(ctx, `INSERT INTO partners (user_id, status, website, promotion, audience) VALUES ($1, 'pending', $2, $3, $4)
		ON CONFLICT (user_id) DO UPDATE SET status = 'pending', website = EXCLUDED.website, promotion = EXCLUDED.promotion, audience = EXCLUDED.audience,
		  reason = '', created_at = now(), decided_at = NULL
		WHERE partners.status = 'rejected'
		RETURNING `+partnerColumns, p.UserID, p.Website, p.Promotion, p.Audience))
	if errors.Is(err, errNotFound) {
		return nil, errDuplicate
	}
	return out, err
}

func (s *pgStore) PartnerByUser(ctx context.Context, userID int64) (*Partner, error) {
	return scanPartner(s.pool.QueryRow(ctx, `SELECT `+partnerColumns+` FROM partners WHERE user_id = $1`, userID))
}

func (s *pgStore) PartnerByCode(ctx context.Context, code string) (*Partner, error) {
	return scanPartner(s.pool.QueryRow(ctx, `SELECT `+partnerColumns+` FROM partners WHERE code = $1`, code))
}

func (s *pgStore) PartnersByStatus(ctx context.Context, status string, limit int) ([]Partner, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+partnerColumns+` FROM partners WHERE $1 = '' OR status = $1 ORDER BY created_at DESC LIMIT $2`, status, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Partner
	for rows.Next() {
		p, err := scanPartner(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *p)
	}
	return out, rows.Err()
}

func (s *pgStore) DecidePartner(ctx context.Context, userID int64, status, code, reason string) (*Partner, error) {
	var codeArg any
	if code != "" {
		codeArg = code
	}
	p, err := scanPartner(s.pool.QueryRow(ctx, `UPDATE partners SET status = $2, code = $3, reason = $4, decided_at = now()
		WHERE user_id = $1 AND status = 'pending' RETURNING `+partnerColumns, userID, status, codeArg, reason))
	switch {
	case uniqueViolation(err):
		return nil, errDuplicate
	case errors.Is(err, errNotFound):
		if _, err := s.PartnerByUser(ctx, userID); err != nil {
			return nil, err
		}
		return nil, errStateChanged
	}
	return p, err
}

func (s *pgStore) SetPartnerPayout(ctx context.Context, userID int64, payout string) (*Partner, error) {
	p, err := scanPartner(s.pool.QueryRow(ctx, `UPDATE partners SET payout = $2 WHERE user_id = $1 AND status = 'approved' RETURNING `+partnerColumns, userID, payout))
	if errors.Is(err, errNotFound) {
		return nil, errStateChanged
	}
	return p, err
}

func (s *pgStore) AddReferral(ctx context.Context, clientID, partnerID int64) (bool, error) {
	tag, err := s.pool.Exec(ctx, `INSERT INTO referrals (client_id, partner_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, clientID, partnerID)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() == 1, nil
}

func (s *pgStore) ReferralOf(ctx context.Context, clientID int64) (int64, bool, error) {
	var partner int64
	err := s.pool.QueryRow(ctx, `SELECT partner_id FROM referrals WHERE client_id = $1`, clientID).Scan(&partner)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, false, nil
	}
	return partner, err == nil, err
}

func (s *pgStore) Referrals(ctx context.Context, partnerID int64) ([]Referral, error) {
	rows, err := s.pool.Query(ctx, `SELECT r.client_id, r.partner_id, r.created_at, COUNT(b.id), COALESCE(SUM(b.volume), 0), COALESCE(SUM(b.amount_minor), 0)
		FROM referrals r LEFT JOIN partner_rebates b ON b.partner_id = r.partner_id AND b.client_id = r.client_id
		WHERE r.partner_id = $1 GROUP BY r.client_id, r.partner_id, r.created_at ORDER BY r.created_at DESC`, partnerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Referral
	for rows.Next() {
		var r Referral
		if err := rows.Scan(&r.ClientID, &r.PartnerID, &r.Created, &r.Trades, &r.Volume, &r.Earned); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *pgStore) AddRebate(ctx context.Context, r Rebate) (bool, error) {
	tag, err := s.pool.Exec(ctx, `INSERT INTO partner_rebates (partner_id, client_id, deal, login, symbol, volume, amount_minor) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (deal) DO NOTHING`,
		r.PartnerID, r.ClientID, r.Deal, r.Login, r.Symbol, r.Volume, r.Amount)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() == 1, nil
}

func (s *pgStore) Rebates(ctx context.Context, partnerID int64, limit int) ([]Rebate, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, partner_id, client_id, deal, login, symbol, volume, amount_minor, payout_key, paid_op_id, created_at
		FROM partner_rebates WHERE partner_id = $1 ORDER BY id DESC LIMIT $2`, partnerID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Rebate
	for rows.Next() {
		var r Rebate
		if err := rows.Scan(&r.ID, &r.PartnerID, &r.ClientID, &r.Deal, &r.Login, &r.Symbol, &r.Volume, &r.Amount, &r.PayoutKey, &r.PaidOp, &r.Created); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *pgStore) UnpaidRebates(ctx context.Context, partnerID int64) (int64, error) {
	var total int64
	err := s.pool.QueryRow(ctx, `SELECT COALESCE(SUM(amount_minor), 0) FROM partner_rebates WHERE partner_id = $1 AND paid_op_id = 0`, partnerID).Scan(&total)
	return total, err
}

func (s *pgStore) PartnersOwed(ctx context.Context) ([]int64, error) {
	rows, err := s.pool.Query(ctx, `SELECT DISTINCT partner_id FROM partner_rebates WHERE paid_op_id = 0 ORDER BY partner_id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}

func (s *pgStore) ClaimRebates(ctx context.Context, partnerID int64, key string, min int64) (string, int64, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return "", 0, err
	}
	defer tx.Rollback(ctx)
	// One claim at a time per partner.
	if _, err := tx.Exec(ctx, `SELECT 1 FROM partners WHERE user_id = $1 FOR UPDATE`, partnerID); err != nil {
		return "", 0, err
	}
	var claimed string
	var total int64
	err = tx.QueryRow(ctx, `SELECT payout_key, SUM(amount_minor) FROM partner_rebates WHERE partner_id = $1 AND payout_key <> '' AND paid_op_id = 0
		GROUP BY payout_key ORDER BY MIN(id) LIMIT 1`, partnerID).Scan(&claimed, &total)
	if err == nil {
		return claimed, total, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", 0, err
	}
	if err := tx.QueryRow(ctx, `SELECT COALESCE(SUM(amount_minor), 0) FROM partner_rebates WHERE partner_id = $1 AND payout_key = ''`, partnerID).Scan(&total); err != nil {
		return "", 0, err
	}
	if total == 0 || total < min {
		return "", 0, nil
	}
	if err := tx.QueryRow(ctx, `WITH c AS (UPDATE partner_rebates SET payout_key = $2 WHERE partner_id = $1 AND payout_key = '' RETURNING amount_minor)
		SELECT COALESCE(SUM(amount_minor), 0) FROM c`, partnerID, key).Scan(&total); err != nil {
		return "", 0, err
	}
	return key, total, tx.Commit(ctx)
}

func (s *pgStore) SettleRebates(ctx context.Context, partnerID int64, key string, opID int64) error {
	_, err := s.pool.Exec(ctx, `UPDATE partner_rebates SET paid_op_id = $3 WHERE partner_id = $1 AND payout_key = $2 AND paid_op_id = 0`, partnerID, key, opID)
	return err
}

func (s *pgStore) AddPoints(ctx context.Context, e PointsEntry) (bool, error) {
	vars := []byte("{}")
	if e.Vars != nil {
		var err error
		if vars, err = json.Marshal(e.Vars); err != nil {
			return false, err
		}
	}
	tag, err := s.pool.Exec(ctx, `INSERT INTO reward_points (user_id, points, reason, deal, detail, detail_template, vars) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)
		ON CONFLICT (deal) WHERE deal > 0 DO NOTHING`,
		e.UserID, e.Points, e.Reason, e.Deal, e.Detail, e.DetailTemplate, string(vars))
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() == 1, nil
}

func (s *pgStore) PointsHistory(ctx context.Context, userID int64, limit int) ([]PointsEntry, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, user_id, points, reason, deal, detail, created_at, detail_template, vars FROM reward_points WHERE user_id = $1 ORDER BY id DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []PointsEntry
	for rows.Next() {
		var e PointsEntry
		var vars []byte
		if err := rows.Scan(&e.ID, &e.UserID, &e.Points, &e.Reason, &e.Deal, &e.Detail, &e.Created, &e.DetailTemplate, &vars); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(vars, &e.Vars)
		out = append(out, e)
	}
	return out, rows.Err()
}

func (s *pgStore) PointsTotal(ctx context.Context, userID int64) (int64, error) {
	var total int64
	err := s.pool.QueryRow(ctx, `SELECT COALESCE(SUM(points), 0) FROM reward_points WHERE user_id = $1`, userID).Scan(&total)
	return total, err
}

func (s *pgStore) AddRedemption(ctx context.Context, r PromoRedemption) (bool, error) {
	tag, err := s.pool.Exec(ctx, `INSERT INTO promo_redemptions (user_id, code, terms_version, op_id, amount_minor) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
		r.UserID, r.Code, r.TermsVersion, r.OpID, r.Amount)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() == 1, nil
}

func (s *pgStore) Redemptions(ctx context.Context, userID int64) ([]PromoRedemption, error) {
	rows, err := s.pool.Query(ctx, `SELECT user_id, code, terms_version, op_id, amount_minor, created_at FROM promo_redemptions WHERE user_id = $1 ORDER BY created_at DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []PromoRedemption
	for rows.Next() {
		var r PromoRedemption
		if err := rows.Scan(&r.UserID, &r.Code, &r.TermsVersion, &r.OpID, &r.Amount, &r.Created); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *pgStore) RewardCursor(ctx context.Context) (int64, bool, error) {
	var t int64
	err := s.pool.QueryRow(ctx, `SELECT ticket FROM reward_cursor WHERE id = 1`).Scan(&t)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, false, nil
	}
	return t, err == nil, err
}

func (s *pgStore) SetRewardCursor(ctx context.Context, ticket int64) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO reward_cursor (id, ticket) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET ticket = EXCLUDED.ticket`, ticket)
	return err
}

// ── In-memory ───────────────────────────────────────────────────────────────

type memRewards struct {
	partners    map[int64]*Partner
	referrals   []Referral // ClientID, PartnerID and Created only
	rebates     []*Rebate
	points      []PointsEntry
	redemptions []PromoRedemption
	cursor      *int64
}

func (s *memStore) ApplyPartner(_ context.Context, p Partner) (*Partner, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.rewards.partners == nil {
		s.rewards.partners = map[int64]*Partner{}
	}
	if old, ok := s.rewards.partners[p.UserID]; ok && old.Status != partnerRejected {
		return nil, errDuplicate
	}
	stored := &Partner{UserID: p.UserID, Status: partnerPending, Website: p.Website, Promotion: p.Promotion, Audience: p.Audience, Payout: ledgerWallet, Created: time.Now()}
	if old, ok := s.rewards.partners[p.UserID]; ok {
		stored.Payout = old.Payout
	}
	s.rewards.partners[p.UserID] = stored
	out := *stored
	return &out, nil
}

func (s *memStore) PartnerByUser(_ context.Context, userID int64) (*Partner, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, ok := s.rewards.partners[userID]
	if !ok {
		return nil, errNotFound
	}
	out := *p
	return &out, nil
}

func (s *memStore) PartnerByCode(_ context.Context, code string) (*Partner, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, p := range s.rewards.partners {
		if p.Code != "" && p.Code == code {
			out := *p
			return &out, nil
		}
	}
	return nil, errNotFound
}

func (s *memStore) PartnersByStatus(_ context.Context, status string, limit int) ([]Partner, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []Partner
	for _, p := range s.rewards.partners {
		if status == "" || p.Status == status {
			out = append(out, *p)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Created.After(out[j].Created) })
	if len(out) > limit {
		out = out[:limit]
	}
	return out, nil
}

func (s *memStore) DecidePartner(_ context.Context, userID int64, status, code, reason string) (*Partner, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, ok := s.rewards.partners[userID]
	switch {
	case !ok:
		return nil, errNotFound
	case p.Status != partnerPending:
		return nil, errStateChanged
	}
	if code != "" {
		for _, o := range s.rewards.partners {
			if o.Code == code {
				return nil, errDuplicate
			}
		}
	}
	now := time.Now()
	p.Status, p.Code, p.Reason, p.Decided = status, code, reason, &now
	out := *p
	return &out, nil
}

func (s *memStore) SetPartnerPayout(_ context.Context, userID int64, payout string) (*Partner, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, ok := s.rewards.partners[userID]
	if !ok || p.Status != partnerApproved {
		return nil, errStateChanged
	}
	p.Payout = payout
	out := *p
	return &out, nil
}

func (s *memStore) AddReferral(_ context.Context, clientID, partnerID int64) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if clientID == partnerID {
		return false, errInvalidInput
	}
	for _, r := range s.rewards.referrals {
		if r.ClientID == clientID {
			return false, nil
		}
	}
	s.rewards.referrals = append(s.rewards.referrals, Referral{ClientID: clientID, PartnerID: partnerID, Created: time.Now()})
	return true, nil
}

func (s *memStore) ReferralOf(_ context.Context, clientID int64) (int64, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, r := range s.rewards.referrals {
		if r.ClientID == clientID {
			return r.PartnerID, true, nil
		}
	}
	return 0, false, nil
}

func (s *memStore) Referrals(_ context.Context, partnerID int64) ([]Referral, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []Referral
	for i := len(s.rewards.referrals) - 1; i >= 0; i-- {
		r := s.rewards.referrals[i]
		if r.PartnerID != partnerID {
			continue
		}
		for _, b := range s.rewards.rebates {
			if b.PartnerID == partnerID && b.ClientID == r.ClientID {
				r.Trades++
				r.Volume += b.Volume
				r.Earned += b.Amount
			}
		}
		out = append(out, r)
	}
	return out, nil
}

func (s *memStore) AddRebate(_ context.Context, r Rebate) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, b := range s.rewards.rebates {
		if b.Deal == r.Deal {
			return false, nil
		}
	}
	r.ID, r.Created, r.PayoutKey, r.PaidOp = int64(len(s.rewards.rebates)+1), time.Now(), "", 0
	s.rewards.rebates = append(s.rewards.rebates, &r)
	return true, nil
}

func (s *memStore) Rebates(_ context.Context, partnerID int64, limit int) ([]Rebate, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []Rebate
	for i := len(s.rewards.rebates) - 1; i >= 0 && len(out) < limit; i-- {
		if b := s.rewards.rebates[i]; b.PartnerID == partnerID {
			out = append(out, *b)
		}
	}
	return out, nil
}

func (s *memStore) UnpaidRebates(_ context.Context, partnerID int64) (int64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var total int64
	for _, b := range s.rewards.rebates {
		if b.PartnerID == partnerID && b.PaidOp == 0 {
			total += b.Amount
		}
	}
	return total, nil
}

func (s *memStore) PartnersOwed(_ context.Context) ([]int64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	seen := map[int64]bool{}
	var out []int64
	for _, b := range s.rewards.rebates {
		if b.PaidOp == 0 && !seen[b.PartnerID] {
			seen[b.PartnerID] = true
			out = append(out, b.PartnerID)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i] < out[j] })
	return out, nil
}

func (s *memStore) ClaimRebates(_ context.Context, partnerID int64, key string, min int64) (string, int64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var claimed string
	var total int64
	for _, b := range s.rewards.rebates {
		if b.PartnerID == partnerID && b.PayoutKey != "" && b.PaidOp == 0 && (claimed == "" || b.PayoutKey == claimed) {
			claimed = b.PayoutKey
			total += b.Amount
		}
	}
	if claimed != "" {
		return claimed, total, nil
	}
	for _, b := range s.rewards.rebates {
		if b.PartnerID == partnerID && b.PayoutKey == "" {
			total += b.Amount
		}
	}
	if total == 0 || total < min {
		return "", 0, nil
	}
	for _, b := range s.rewards.rebates {
		if b.PartnerID == partnerID && b.PayoutKey == "" {
			b.PayoutKey = key
		}
	}
	return key, total, nil
}

func (s *memStore) SettleRebates(_ context.Context, partnerID int64, key string, opID int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, b := range s.rewards.rebates {
		if b.PartnerID == partnerID && b.PayoutKey == key && b.PaidOp == 0 {
			b.PaidOp = opID
		}
	}
	return nil
}

func (s *memStore) AddPoints(_ context.Context, e PointsEntry) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if e.Deal > 0 {
		for _, o := range s.rewards.points {
			if o.Deal == e.Deal {
				return false, nil
			}
		}
	}
	e.ID, e.Created = int64(len(s.rewards.points)+1), time.Now()
	s.rewards.points = append(s.rewards.points, e)
	return true, nil
}

func (s *memStore) PointsHistory(_ context.Context, userID int64, limit int) ([]PointsEntry, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []PointsEntry
	for i := len(s.rewards.points) - 1; i >= 0 && len(out) < limit; i-- {
		if e := s.rewards.points[i]; e.UserID == userID {
			out = append(out, e)
		}
	}
	return out, nil
}

func (s *memStore) PointsTotal(_ context.Context, userID int64) (int64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var total int64
	for _, e := range s.rewards.points {
		if e.UserID == userID {
			total += e.Points
		}
	}
	return total, nil
}

func (s *memStore) AddRedemption(_ context.Context, r PromoRedemption) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, o := range s.rewards.redemptions {
		if o.UserID == r.UserID && o.Code == r.Code {
			return false, nil
		}
	}
	r.Created = time.Now()
	s.rewards.redemptions = append(s.rewards.redemptions, r)
	return true, nil
}

func (s *memStore) Redemptions(_ context.Context, userID int64) ([]PromoRedemption, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []PromoRedemption
	for i := len(s.rewards.redemptions) - 1; i >= 0; i-- {
		if r := s.rewards.redemptions[i]; r.UserID == userID {
			out = append(out, r)
		}
	}
	return out, nil
}

func (s *memStore) RewardCursor(_ context.Context) (int64, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.rewards.cursor == nil {
		return 0, false, nil
	}
	return *s.rewards.cursor, true, nil
}

func (s *memStore) SetRewardCursor(_ context.Context, ticket int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.rewards.cursor = &ticket
	return nil
}
