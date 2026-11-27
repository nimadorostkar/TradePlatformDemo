package main

// The client's money outside the trading accounts: a double-entry ledger
// and the operations that post to it.
//
// Every amount is an integer number of minor units (cents). Every step of
// an operation posts entries that sum to zero, so money is only ever moved,
// never made: from "external" (the world beyond the firm: a card, a bank)
// into the client's "wallet", from the wallet into "hold" while something
// is in flight, out to "mt5" when it reaches a trading account, and so on.
// The client's own accounts (wallet, hold, bonus) can never go below zero.
// Entries are append-only and hash-chained in the order they were written,
// so a changed or deleted line breaks the chain (VerifyLedger).
//
// An operation (money_operations) is the client's request and its state:
// pending → applied | failed | rejected | cancelled, with a phase for the
// step it is on. Each carries the idempotency key its request came with,
// unique per client: a retried request finds the operation it already
// created instead of moving money twice.

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strconv"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
)

var (
	errInsufficient = errors.New("insufficient funds")
	errStateChanged = errors.New("operation moved on")
	errUnbalanced   = errors.New("ledger entries do not balance")
	errDuplicate    = errors.New("already on the profile")
)

// Ledger accounts. The first three belong to the client; the rest are the
// firm's side of each movement.
const (
	ledgerWallet   = "wallet"
	ledgerHold     = "hold"
	ledgerBonus    = "bonus"
	ledgerExternal = "external"
	ledgerMT5      = "mt5"
	ledgerFees     = "fees"
	// The firm's budget for partner rebates and promotion bonuses.
	ledgerRebates    = "rebates"
	ledgerPromotions = "promotions"
)

func clientLedgerAccount(account string) bool {
	return account == ledgerWallet || account == ledgerHold || account == ledgerBonus
}

const (
	opPending   = "pending"
	opApplied   = "applied"
	opFailed    = "failed"
	opRejected  = "rejected"
	opCancelled = "cancelled"
)

type MoneyOp struct {
	ID       int64
	UserID   int64
	Key      string
	Kind     string // deposit | withdrawal | transfer | rebate | bonus
	Status   string
	Phase    string // checkout | wire | broker | broker_in | review | ""
	Amount   int64  // minor units, what the client asked for (a deposit: what the PSP reported)
	Fee      int64
	Currency string
	Method   string // card | wire | demo | internal | return_to_source
	Source   string // wallet | login:N | external
	Target   string // wallet | login:N | external
	Virtual  bool   // demo money: no ledger entries
	PSPRef   string
	DealOut  int64
	DealIn   int64
	Failure  string
	Detail   map[string]any
	DueAt    *time.Time
	Created  time.Time
	Updated  time.Time
}

type LedgerEntry struct {
	ID       int64
	OpID     int64
	UserID   int64
	Account  string
	Currency string
	Amount   int64
	Created  time.Time
	PrevHash string
	Hash     string
}

// opChange is one atomic step: it applies only while the operation is
// still in (FromStatus, FromPhase), posts Entries, and sets the rest.
type opChange struct {
	FromStatus, FromPhase string
	Status, Phase         string
	Entries               []LedgerEntry // Account and Amount; the rest is filled in
	Amount                *int64
	Fee                   *int64
	Target                *string
	PSPRef                *string
	DealOut, DealIn       *int64
	Failure               *string
	Detail                map[string]any // merged into the existing detail
	DueAt                 *time.Time
	ClearDue              bool
}

type BankAccount struct {
	ID         int64
	UserID     int64
	Holder     string
	IBANSealed string
	IBANHash   string
	Last4      string
	BankName   string
	Status     string // pending | verified | rejected
	Reason     string
	Created    time.Time
	VerifiedAt *time.Time
}

type LedgerStore interface {
	// CreateOp stores a new operation with its first entries, or, when this
	// client already used the key, returns that operation and false.
	CreateOp(ctx context.Context, op MoneyOp, entries []LedgerEntry) (*MoneyOp, bool, error)
	OpByKey(ctx context.Context, userID int64, key string) (*MoneyOp, bool)
	OpByID(ctx context.Context, id int64) (*MoneyOp, bool)
	Ops(ctx context.Context, userID int64, limit int) ([]MoneyOp, error)
	PendingOps(ctx context.Context, limit int) ([]MoneyOp, error)
	AdvanceOp(ctx context.Context, id int64, ch opChange) (*MoneyOp, error)
	LedgerBalances(ctx context.Context, userID int64, currency string) (map[string]int64, error)
	LedgerEntries(ctx context.Context, userID int64, limit int) ([]LedgerEntry, error)
	// LedgerStatement gives the wallet's balance (available and held) at
	// from, and the wallet and hold entries in [from, to), oldest first.
	LedgerStatement(ctx context.Context, userID int64, currency string, from, to time.Time) (int64, []LedgerEntry, error)
	// DepositedTotal is the real money a client has paid in: applied
	// deposits, plus deposits to live accounts from before the ledger.
	DepositedTotal(ctx context.Context, userID int64) (float64, error)
	// SeenPSPEvent records a payment provider event; true when it was
	// recorded before (a replay).
	SeenPSPEvent(ctx context.Context, eventID string) (bool, error)
	VerifyLedger(ctx context.Context) (int, error)

	AddBankAccount(ctx context.Context, b BankAccount) (*BankAccount, error)
	BankAccounts(ctx context.Context, userID int64) ([]BankAccount, error)
	BankAccountByID(ctx context.Context, id int64) (*BankAccount, bool)
	SetBankAccountStatus(ctx context.Context, id int64, status, reason string) error
	RemoveBankAccount(ctx context.Context, userID, id int64) error
}

const ledgerSchema = `
CREATE TABLE IF NOT EXISTS money_operations (
  id              BIGSERIAL PRIMARY KEY,
  user_id         BIGINT NOT NULL REFERENCES users(id),
  idempotency_key TEXT NOT NULL,
  kind            TEXT NOT NULL,
  status          TEXT NOT NULL,
  phase           TEXT NOT NULL DEFAULT '',
  amount_minor    BIGINT NOT NULL CHECK (amount_minor > 0),
  fee_minor       BIGINT NOT NULL DEFAULT 0,
  currency        TEXT NOT NULL,
  method          TEXT NOT NULL DEFAULT '',
  source          TEXT NOT NULL DEFAULT '',
  target          TEXT NOT NULL DEFAULT '',
  is_virtual      BOOLEAN NOT NULL DEFAULT false,
  psp_ref         TEXT NOT NULL DEFAULT '',
  deal_out        BIGINT NOT NULL DEFAULT 0,
  deal_in         BIGINT NOT NULL DEFAULT 0,
  failure         TEXT NOT NULL DEFAULT '',
  detail          JSONB NOT NULL DEFAULT '{}',
  due_at          TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS money_operations_user ON money_operations(user_id, id DESC);
CREATE INDEX IF NOT EXISTS money_operations_pending ON money_operations(id) WHERE status = 'pending';
CREATE TABLE IF NOT EXISTS ledger_entries (
  id           BIGSERIAL PRIMARY KEY,
  op_id        BIGINT NOT NULL REFERENCES money_operations(id),
  user_id      BIGINT NOT NULL,
  account      TEXT NOT NULL,
  currency     TEXT NOT NULL,
  amount_minor BIGINT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL,
  prev_hash    TEXT NOT NULL,
  hash         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ledger_entries_user ON ledger_entries(user_id, account, currency);
CREATE OR REPLACE FUNCTION ledger_entries_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries is append-only';
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'ledger_entries_no_change' AND tgrelid = 'ledger_entries'::regclass) THEN
    CREATE TRIGGER ledger_entries_no_change BEFORE UPDATE OR DELETE ON ledger_entries
      FOR EACH ROW EXECUTE FUNCTION ledger_entries_append_only();
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS psp_events (
  event_id    TEXT PRIMARY KEY,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS bank_accounts (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id),
  holder      TEXT NOT NULL,
  iban_sealed TEXT NOT NULL,
  iban_hash   TEXT NOT NULL,
  last4       TEXT NOT NULL,
  bank_name   TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL,
  reason      TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  verified_at TIMESTAMPTZ,
  removed_at  TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS bank_accounts_live ON bank_accounts(user_id, iban_hash) WHERE removed_at IS NULL;
`

// entryHash chains an entry to the one written before it.
func entryHash(prev string, e LedgerEntry) string {
	sum := sha256.Sum256([]byte(fmt.Sprintf("%s|%d|%d|%s|%s|%d|%s", prev, e.OpID, e.UserID, e.Account, e.Currency, e.Amount, e.Created.UTC().Format(time.RFC3339Nano))))
	return hex.EncodeToString(sum[:])
}

func balanced(entries []LedgerEntry) bool {
	var sum int64
	for _, e := range entries {
		sum += e.Amount
	}
	return sum == 0
}

func cloneDetail(d map[string]any) map[string]any {
	out := make(map[string]any, len(d))
	for k, v := range d {
		out[k] = v
	}
	return out
}

func applyChange(op *MoneyOp, ch opChange, now time.Time) {
	op.Status, op.Phase, op.Updated = ch.Status, ch.Phase, now
	if ch.Amount != nil {
		op.Amount = *ch.Amount
	}
	if ch.Fee != nil {
		op.Fee = *ch.Fee
	}
	if ch.Target != nil {
		op.Target = *ch.Target
	}
	if ch.PSPRef != nil {
		op.PSPRef = *ch.PSPRef
	}
	if ch.DealOut != nil {
		op.DealOut = *ch.DealOut
	}
	if ch.DealIn != nil {
		op.DealIn = *ch.DealIn
	}
	if ch.Failure != nil {
		op.Failure = *ch.Failure
	}
	if len(ch.Detail) > 0 {
		if op.Detail == nil {
			op.Detail = map[string]any{}
		}
		for k, v := range ch.Detail {
			op.Detail[k] = v
		}
	}
	if ch.DueAt != nil {
		t := *ch.DueAt
		op.DueAt = &t
	}
	if ch.ClearDue {
		op.DueAt = nil
	}
}

// ── PostgreSQL ──────────────────────────────────────────────────────────────

const opColumns = `id, user_id, idempotency_key, kind, status, phase, amount_minor, fee_minor, currency, method, source, target, is_virtual, psp_ref, deal_out, deal_in, failure, detail, due_at, created_at, updated_at`

func scanOp(row pgx.Row) (*MoneyOp, error) {
	var op MoneyOp
	var raw []byte
	if err := row.Scan(&op.ID, &op.UserID, &op.Key, &op.Kind, &op.Status, &op.Phase, &op.Amount, &op.Fee, &op.Currency, &op.Method, &op.Source, &op.Target, &op.Virtual, &op.PSPRef, &op.DealOut, &op.DealIn, &op.Failure, &raw, &op.DueAt, &op.Created, &op.Updated); err != nil {
		return nil, err
	}
	_ = json.Unmarshal(raw, &op.Detail)
	if op.Detail == nil {
		op.Detail = map[string]any{}
	}
	return &op, nil
}

// ledgerLock serialises every write to the chain (and the balance checks
// that go with it) across connections.
const ledgerLock = 0x1ed9e7

// postEntries writes entries inside tx: chained, balanced, and never taking
// a client account below zero.
func postEntries(ctx context.Context, tx pgx.Tx, op *MoneyOp, entries []LedgerEntry) error {
	if len(entries) == 0 {
		return nil
	}
	if !balanced(entries) {
		return errUnbalanced
	}
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, ledgerLock); err != nil {
		return err
	}
	delta := map[string]int64{}
	for _, e := range entries {
		if clientLedgerAccount(e.Account) {
			delta[e.Account] += e.Amount
		}
	}
	for account, d := range delta {
		if d >= 0 {
			continue
		}
		var bal int64
		if err := tx.QueryRow(ctx, `SELECT COALESCE(SUM(amount_minor),0) FROM ledger_entries WHERE user_id = $1 AND account = $2 AND currency = $3`, op.UserID, account, op.Currency).Scan(&bal); err != nil {
			return err
		}
		if bal+d < 0 {
			return errInsufficient
		}
	}
	var prev string
	if err := tx.QueryRow(ctx, `SELECT hash FROM ledger_entries ORDER BY id DESC LIMIT 1`).Scan(&prev); err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	now := time.Now().UTC().Truncate(time.Microsecond)
	for _, e := range entries {
		e.OpID, e.UserID, e.Currency, e.Created, e.PrevHash = op.ID, op.UserID, op.Currency, now, prev
		e.Hash = entryHash(prev, e)
		if _, err := tx.Exec(ctx, `INSERT INTO ledger_entries (op_id, user_id, account, currency, amount_minor, created_at, prev_hash, hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
			e.OpID, e.UserID, e.Account, e.Currency, e.Amount, e.Created, e.PrevHash, e.Hash); err != nil {
			return err
		}
		prev = e.Hash
	}
	return nil
}

func (s *pgStore) CreateOp(ctx context.Context, op MoneyOp, entries []LedgerEntry) (*MoneyOp, bool, error) {
	if existing, ok := s.OpByKey(ctx, op.UserID, op.Key); ok {
		return existing, false, nil
	}
	detail, err := json.Marshal(op.Detail)
	if err != nil {
		return nil, false, err
	}
	if op.Detail == nil {
		detail = []byte(`{}`)
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, false, err
	}
	defer tx.Rollback(ctx)
	created, err := scanOp(tx.QueryRow(ctx, `INSERT INTO money_operations (user_id, idempotency_key, kind, status, phase, amount_minor, fee_minor, currency, method, source, target, is_virtual, psp_ref, detail, due_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
		ON CONFLICT (user_id, idempotency_key) DO NOTHING RETURNING `+opColumns,
		op.UserID, op.Key, op.Kind, op.Status, op.Phase, op.Amount, op.Fee, op.Currency, op.Method, op.Source, op.Target, op.Virtual, op.PSPRef, detail, op.DueAt))
	if errors.Is(err, pgx.ErrNoRows) {
		// Another request with the same key won the race.
		_ = tx.Rollback(ctx)
		existing, ok := s.OpByKey(ctx, op.UserID, op.Key)
		if !ok {
			return nil, false, errStateChanged
		}
		return existing, false, nil
	}
	if err != nil {
		return nil, false, err
	}
	if err := postEntries(ctx, tx, created, entries); err != nil {
		return nil, false, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, false, err
	}
	return created, true, nil
}

func (s *pgStore) OpByKey(ctx context.Context, userID int64, key string) (*MoneyOp, bool) {
	op, err := scanOp(s.pool.QueryRow(ctx, `SELECT `+opColumns+` FROM money_operations WHERE user_id = $1 AND idempotency_key = $2`, userID, key))
	return op, err == nil
}

func (s *pgStore) OpByID(ctx context.Context, id int64) (*MoneyOp, bool) {
	op, err := scanOp(s.pool.QueryRow(ctx, `SELECT `+opColumns+` FROM money_operations WHERE id = $1`, id))
	return op, err == nil
}

func (s *pgStore) queryOps(ctx context.Context, sql string, args ...any) ([]MoneyOp, error) {
	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []MoneyOp{}
	for rows.Next() {
		op, err := scanOp(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *op)
	}
	return out, rows.Err()
}

func (s *pgStore) Ops(ctx context.Context, userID int64, limit int) ([]MoneyOp, error) {
	return s.queryOps(ctx, `SELECT `+opColumns+` FROM money_operations WHERE user_id = $1 ORDER BY id DESC LIMIT $2`, userID, limit)
}

func (s *pgStore) PendingOps(ctx context.Context, limit int) ([]MoneyOp, error) {
	return s.queryOps(ctx, `SELECT `+opColumns+` FROM money_operations WHERE status = 'pending' ORDER BY id LIMIT $1`, limit)
}

func (s *pgStore) AdvanceOp(ctx context.Context, id int64, ch opChange) (*MoneyOp, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	op, err := scanOp(tx.QueryRow(ctx, `SELECT `+opColumns+` FROM money_operations WHERE id = $1 FOR UPDATE`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	if op.Status != ch.FromStatus || op.Phase != ch.FromPhase {
		return op, errStateChanged
	}
	if err := postEntries(ctx, tx, op, ch.Entries); err != nil {
		return nil, err
	}
	applyChange(op, ch, time.Now())
	detail, err := json.Marshal(op.Detail)
	if err != nil {
		return nil, err
	}
	updated, err := scanOp(tx.QueryRow(ctx, `UPDATE money_operations SET status=$2, phase=$3, amount_minor=$4, fee_minor=$5, target=$6, psp_ref=$7, deal_out=$8, deal_in=$9, failure=$10, detail=$11, due_at=$12, updated_at=now()
		WHERE id = $1 RETURNING `+opColumns,
		id, op.Status, op.Phase, op.Amount, op.Fee, op.Target, op.PSPRef, op.DealOut, op.DealIn, op.Failure, detail, op.DueAt))
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return updated, nil
}

func (s *pgStore) LedgerBalances(ctx context.Context, userID int64, currency string) (map[string]int64, error) {
	rows, err := s.pool.Query(ctx, `SELECT account, COALESCE(SUM(amount_minor),0) FROM ledger_entries WHERE user_id = $1 AND currency = $2 AND account IN ('wallet','hold','bonus') GROUP BY account`, userID, currency)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]int64{ledgerWallet: 0, ledgerHold: 0, ledgerBonus: 0}
	for rows.Next() {
		var account string
		var sum int64
		if err := rows.Scan(&account, &sum); err != nil {
			return nil, err
		}
		out[account] = sum
	}
	return out, rows.Err()
}

func (s *pgStore) LedgerEntries(ctx context.Context, userID int64, limit int) ([]LedgerEntry, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, op_id, user_id, account, currency, amount_minor, created_at, prev_hash, hash FROM ledger_entries WHERE user_id = $1 AND account IN ('wallet','hold','bonus') ORDER BY id DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []LedgerEntry{}
	for rows.Next() {
		var e LedgerEntry
		if err := rows.Scan(&e.ID, &e.OpID, &e.UserID, &e.Account, &e.Currency, &e.Amount, &e.Created, &e.PrevHash, &e.Hash); err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

func (s *pgStore) LedgerStatement(ctx context.Context, userID int64, currency string, from, to time.Time) (int64, []LedgerEntry, error) {
	var opening int64
	if err := s.pool.QueryRow(ctx, `SELECT COALESCE(SUM(amount_minor),0)::bigint FROM ledger_entries
		WHERE user_id = $1 AND currency = $2 AND account IN ('wallet','hold') AND created_at < $3`, userID, currency, from).Scan(&opening); err != nil {
		return 0, nil, err
	}
	rows, err := s.pool.Query(ctx, `SELECT id, op_id, user_id, account, currency, amount_minor, created_at, prev_hash, hash FROM ledger_entries
		WHERE user_id = $1 AND currency = $2 AND account IN ('wallet','hold') AND created_at >= $3 AND created_at < $4 ORDER BY id`, userID, currency, from, to)
	if err != nil {
		return 0, nil, err
	}
	defer rows.Close()
	out := []LedgerEntry{}
	for rows.Next() {
		var e LedgerEntry
		if err := rows.Scan(&e.ID, &e.OpID, &e.UserID, &e.Account, &e.Currency, &e.Amount, &e.Created, &e.PrevHash, &e.Hash); err != nil {
			return 0, nil, err
		}
		out = append(out, e)
	}
	return opening, out, rows.Err()
}

func (s *pgStore) DepositedTotal(ctx context.Context, userID int64) (float64, error) {
	var legacy float64
	if err := s.pool.QueryRow(ctx, `SELECT COALESCE(SUM(t.amount),0)::float8 FROM transactions t JOIN accounts a ON a.login = t.login
		WHERE t.user_id = $1 AND t.kind = 'deposit' AND a.kind = 'real'`, userID).Scan(&legacy); err != nil {
		return 0, err
	}
	var minor int64
	if err := s.pool.QueryRow(ctx, `SELECT COALESCE(SUM(amount_minor),0) FROM money_operations WHERE user_id = $1 AND kind = 'deposit' AND status = 'applied' AND NOT is_virtual`, userID).Scan(&minor); err != nil {
		return 0, err
	}
	return round2(legacy + float64(minor)/100), nil
}

func (s *pgStore) SeenPSPEvent(ctx context.Context, eventID string) (bool, error) {
	tag, err := s.pool.Exec(ctx, `INSERT INTO psp_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING`, eventID)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() == 0, nil
}

func (s *pgStore) VerifyLedger(ctx context.Context) (int, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, op_id, user_id, account, currency, amount_minor, created_at, prev_hash, hash FROM ledger_entries ORDER BY id`)
	if err != nil {
		return 0, err
	}
	defer rows.Close()
	var entries []LedgerEntry
	for rows.Next() {
		var e LedgerEntry
		if err := rows.Scan(&e.ID, &e.OpID, &e.UserID, &e.Account, &e.Currency, &e.Amount, &e.Created, &e.PrevHash, &e.Hash); err != nil {
			return 0, err
		}
		entries = append(entries, e)
	}
	if err := rows.Err(); err != nil {
		return 0, err
	}
	return verifyChain(entries)
}

// verifyChain checks the hash chain and that every operation balances.
func verifyChain(entries []LedgerEntry) (int, error) {
	prev := ""
	perOp := map[int64]int64{}
	for i, e := range entries {
		if e.PrevHash != prev || entryHash(prev, e) != e.Hash {
			return i, fmt.Errorf("ledger entry %d does not match the chain", e.ID)
		}
		prev = e.Hash
		perOp[e.OpID] += e.Amount
	}
	ids := make([]int64, 0, len(perOp))
	for id, sum := range perOp {
		if sum != 0 {
			ids = append(ids, id)
		}
	}
	if len(ids) > 0 {
		sort.Slice(ids, func(i, j int) bool { return ids[i] < ids[j] })
		return len(entries), fmt.Errorf("operations do not balance: %v", ids)
	}
	return len(entries), nil
}

const bankColumns = `id, user_id, holder, iban_sealed, iban_hash, last4, bank_name, status, reason, created_at, verified_at`

func scanBank(row pgx.Row) (*BankAccount, error) {
	var b BankAccount
	if err := row.Scan(&b.ID, &b.UserID, &b.Holder, &b.IBANSealed, &b.IBANHash, &b.Last4, &b.BankName, &b.Status, &b.Reason, &b.Created, &b.VerifiedAt); err != nil {
		return nil, err
	}
	return &b, nil
}

func (s *pgStore) AddBankAccount(ctx context.Context, b BankAccount) (*BankAccount, error) {
	var verifiedAt any
	if b.Status == "verified" {
		verifiedAt = time.Now()
	}
	out, err := scanBank(s.pool.QueryRow(ctx, `INSERT INTO bank_accounts (user_id, holder, iban_sealed, iban_hash, last4, bank_name, status, reason, verified_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (user_id, iban_hash) WHERE removed_at IS NULL DO NOTHING RETURNING `+bankColumns,
		b.UserID, b.Holder, b.IBANSealed, b.IBANHash, b.Last4, b.BankName, b.Status, b.Reason, verifiedAt))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errDuplicate
	}
	return out, err
}

func (s *pgStore) BankAccounts(ctx context.Context, userID int64) ([]BankAccount, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+bankColumns+` FROM bank_accounts WHERE user_id = $1 AND removed_at IS NULL ORDER BY id`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []BankAccount{}
	for rows.Next() {
		b, err := scanBank(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *b)
	}
	return out, rows.Err()
}

func (s *pgStore) BankAccountByID(ctx context.Context, id int64) (*BankAccount, bool) {
	b, err := scanBank(s.pool.QueryRow(ctx, `SELECT `+bankColumns+` FROM bank_accounts WHERE id = $1 AND removed_at IS NULL`, id))
	return b, err == nil
}

func (s *pgStore) SetBankAccountStatus(ctx context.Context, id int64, status, reason string) error {
	tag, err := s.pool.Exec(ctx, `UPDATE bank_accounts SET status = $2, reason = $3, verified_at = CASE WHEN $2 = 'verified' THEN now() ELSE verified_at END WHERE id = $1 AND removed_at IS NULL`, id, status, reason)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errNotFound
	}
	return nil
}

func (s *pgStore) RemoveBankAccount(ctx context.Context, userID, id int64) error {
	tag, err := s.pool.Exec(ctx, `UPDATE bank_accounts SET removed_at = now() WHERE id = $1 AND user_id = $2 AND removed_at IS NULL`, id, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errNotFound
	}
	return nil
}

// ── In memory ───────────────────────────────────────────────────────────────

type memLedger struct {
	mu      sync.Mutex
	ops     []*MoneyOp
	byKey   map[string]*MoneyOp
	entries []LedgerEntry
	events  map[string]bool
	banks   []*BankAccount
	removed map[int64]bool
}

func newMemLedger() *memLedger {
	return &memLedger{byKey: map[string]*MoneyOp{}, events: map[string]bool{}, removed: map[int64]bool{}}
}

func opKey(userID int64, key string) string { return strconv.FormatInt(userID, 10) + "\x00" + key }

func copyOp(op *MoneyOp) *MoneyOp {
	c := *op
	c.Detail = cloneDetail(op.Detail)
	if op.DueAt != nil {
		t := *op.DueAt
		c.DueAt = &t
	}
	return &c
}

func (l *memLedger) post(op *MoneyOp, entries []LedgerEntry) error {
	if len(entries) == 0 {
		return nil
	}
	if !balanced(entries) {
		return errUnbalanced
	}
	delta := map[string]int64{}
	for _, e := range entries {
		if clientLedgerAccount(e.Account) {
			delta[e.Account] += e.Amount
		}
	}
	for account, d := range delta {
		if d >= 0 {
			continue
		}
		var bal int64
		for _, e := range l.entries {
			if e.UserID == op.UserID && e.Account == account && e.Currency == op.Currency {
				bal += e.Amount
			}
		}
		if bal+d < 0 {
			return errInsufficient
		}
	}
	prev := ""
	if n := len(l.entries); n > 0 {
		prev = l.entries[n-1].Hash
	}
	now := time.Now().UTC().Truncate(time.Microsecond)
	for _, e := range entries {
		e.ID = int64(len(l.entries) + 1)
		e.OpID, e.UserID, e.Currency, e.Created, e.PrevHash = op.ID, op.UserID, op.Currency, now, prev
		e.Hash = entryHash(prev, e)
		l.entries = append(l.entries, e)
		prev = e.Hash
	}
	return nil
}

func (s *memStore) CreateOp(_ context.Context, op MoneyOp, entries []LedgerEntry) (*MoneyOp, bool, error) {
	l := s.ledger
	l.mu.Lock()
	defer l.mu.Unlock()
	if existing, ok := l.byKey[opKey(op.UserID, op.Key)]; ok {
		return copyOp(existing), false, nil
	}
	now := time.Now()
	stored := op
	stored.ID = int64(len(l.ops) + 1)
	stored.Created, stored.Updated = now, now
	stored.Detail = cloneDetail(op.Detail)
	if err := l.post(&stored, entries); err != nil {
		return nil, false, err
	}
	l.ops = append(l.ops, &stored)
	l.byKey[opKey(op.UserID, op.Key)] = &stored
	return copyOp(&stored), true, nil
}

func (s *memStore) OpByKey(_ context.Context, userID int64, key string) (*MoneyOp, bool) {
	l := s.ledger
	l.mu.Lock()
	defer l.mu.Unlock()
	op, ok := l.byKey[opKey(userID, key)]
	if !ok {
		return nil, false
	}
	return copyOp(op), true
}

func (s *memStore) OpByID(_ context.Context, id int64) (*MoneyOp, bool) {
	l := s.ledger
	l.mu.Lock()
	defer l.mu.Unlock()
	if id < 1 || id > int64(len(l.ops)) {
		return nil, false
	}
	return copyOp(l.ops[id-1]), true
}

func (s *memStore) Ops(_ context.Context, userID int64, limit int) ([]MoneyOp, error) {
	l := s.ledger
	l.mu.Lock()
	defer l.mu.Unlock()
	out := []MoneyOp{}
	for i := len(l.ops) - 1; i >= 0 && len(out) < limit; i-- {
		if l.ops[i].UserID == userID {
			out = append(out, *copyOp(l.ops[i]))
		}
	}
	return out, nil
}

func (s *memStore) PendingOps(_ context.Context, limit int) ([]MoneyOp, error) {
	l := s.ledger
	l.mu.Lock()
	defer l.mu.Unlock()
	out := []MoneyOp{}
	for _, op := range l.ops {
		if op.Status == opPending && len(out) < limit {
			out = append(out, *copyOp(op))
		}
	}
	return out, nil
}

func (s *memStore) AdvanceOp(_ context.Context, id int64, ch opChange) (*MoneyOp, error) {
	l := s.ledger
	l.mu.Lock()
	defer l.mu.Unlock()
	if id < 1 || id > int64(len(l.ops)) {
		return nil, errNotFound
	}
	op := l.ops[id-1]
	if op.Status != ch.FromStatus || op.Phase != ch.FromPhase {
		return copyOp(op), errStateChanged
	}
	if err := l.post(op, ch.Entries); err != nil {
		return nil, err
	}
	applyChange(op, ch, time.Now())
	return copyOp(op), nil
}

func (s *memStore) LedgerBalances(_ context.Context, userID int64, currency string) (map[string]int64, error) {
	l := s.ledger
	l.mu.Lock()
	defer l.mu.Unlock()
	out := map[string]int64{ledgerWallet: 0, ledgerHold: 0, ledgerBonus: 0}
	for _, e := range l.entries {
		if e.UserID == userID && e.Currency == currency && clientLedgerAccount(e.Account) {
			out[e.Account] += e.Amount
		}
	}
	return out, nil
}

func (s *memStore) LedgerEntries(_ context.Context, userID int64, limit int) ([]LedgerEntry, error) {
	l := s.ledger
	l.mu.Lock()
	defer l.mu.Unlock()
	out := []LedgerEntry{}
	for i := len(l.entries) - 1; i >= 0 && len(out) < limit; i-- {
		if e := l.entries[i]; e.UserID == userID && clientLedgerAccount(e.Account) {
			out = append(out, e)
		}
	}
	return out, nil
}

func (s *memStore) LedgerStatement(_ context.Context, userID int64, currency string, from, to time.Time) (int64, []LedgerEntry, error) {
	l := s.ledger
	l.mu.Lock()
	defer l.mu.Unlock()
	var opening int64
	out := []LedgerEntry{}
	for _, e := range l.entries {
		if e.UserID != userID || e.Currency != currency || (e.Account != ledgerWallet && e.Account != ledgerHold) {
			continue
		}
		switch {
		case e.Created.Before(from):
			opening += e.Amount
		case e.Created.Before(to):
			out = append(out, e)
		}
	}
	return opening, out, nil
}

func (s *memStore) DepositedTotal(ctx context.Context, userID int64) (float64, error) {
	txs, _ := s.Transactions(ctx, userID, 1<<30)
	accounts, _ := s.Accounts(ctx, userID)
	real := map[int64]bool{}
	for _, a := range accounts {
		real[a.Login] = a.Kind == accountKindReal
	}
	var total float64
	for _, t := range txs {
		if t.Kind == "deposit" && real[t.Login] {
			total += t.Amount
		}
	}
	l := s.ledger
	l.mu.Lock()
	defer l.mu.Unlock()
	for _, op := range l.ops {
		if op.UserID == userID && op.Kind == "deposit" && op.Status == opApplied && !op.Virtual {
			total += float64(op.Amount) / 100
		}
	}
	return round2(total), nil
}

func (s *memStore) SeenPSPEvent(_ context.Context, eventID string) (bool, error) {
	l := s.ledger
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.events[eventID] {
		return true, nil
	}
	l.events[eventID] = true
	return false, nil
}

func (s *memStore) VerifyLedger(_ context.Context) (int, error) {
	l := s.ledger
	l.mu.Lock()
	entries := append([]LedgerEntry(nil), l.entries...)
	l.mu.Unlock()
	return verifyChain(entries)
}

func (s *memStore) AddBankAccount(_ context.Context, b BankAccount) (*BankAccount, error) {
	l := s.ledger
	l.mu.Lock()
	defer l.mu.Unlock()
	for _, existing := range l.banks {
		if existing.UserID == b.UserID && existing.IBANHash == b.IBANHash && !l.removed[existing.ID] {
			return nil, errDuplicate
		}
	}
	b.ID, b.Created = int64(len(l.banks)+1), time.Now()
	if b.Status == "verified" {
		now := time.Now()
		b.VerifiedAt = &now
	}
	l.banks = append(l.banks, &b)
	c := b
	return &c, nil
}

func (s *memStore) BankAccounts(_ context.Context, userID int64) ([]BankAccount, error) {
	l := s.ledger
	l.mu.Lock()
	defer l.mu.Unlock()
	out := []BankAccount{}
	for _, b := range l.banks {
		if b.UserID == userID && !l.removed[b.ID] {
			out = append(out, *b)
		}
	}
	return out, nil
}

func (s *memStore) BankAccountByID(_ context.Context, id int64) (*BankAccount, bool) {
	l := s.ledger
	l.mu.Lock()
	defer l.mu.Unlock()
	if id < 1 || id > int64(len(l.banks)) || l.removed[id] {
		return nil, false
	}
	c := *l.banks[id-1]
	return &c, true
}

func (s *memStore) SetBankAccountStatus(_ context.Context, id int64, status, reason string) error {
	l := s.ledger
	l.mu.Lock()
	defer l.mu.Unlock()
	if id < 1 || id > int64(len(l.banks)) || l.removed[id] {
		return errNotFound
	}
	b := l.banks[id-1]
	b.Status, b.Reason = status, reason
	if status == "verified" {
		now := time.Now()
		b.VerifiedAt = &now
	}
	return nil
}

func (s *memStore) RemoveBankAccount(_ context.Context, userID, id int64) error {
	l := s.ledger
	l.mu.Lock()
	defer l.mu.Unlock()
	if id < 1 || id > int64(len(l.banks)) || l.removed[id] || l.banks[id-1].UserID != userID {
		return errNotFound
	}
	l.removed[id] = true
	return nil
}
