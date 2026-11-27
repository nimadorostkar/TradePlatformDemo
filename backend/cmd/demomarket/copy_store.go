package main

// Copy trading in Postgres and in memory: the strategies clients offer from
// one of their accounts, and the links that copy a strategy onto a
// follower's account. A login offers at most one active strategy and
// follows at most one strategy at a time; both are enforced here, so two
// requests racing each other cannot break either rule.

import (
	"context"
	"errors"
	"sort"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	strategyActive = "active"
	strategyClosed = "closed"

	copyActive  = "active"
	copyPaused  = "paused"
	copyStopped = "stopped"

	copyProportional = "proportional"
	copyFixed        = "fixed"
)

type Strategy struct {
	ID          int64
	UserID      int64
	Login       int64
	Kind        string // real | demo, the account's
	Name        string
	Description string
	MinFollow   int64 // minor units of equity a follower's account needs
	Status      string
	Created     time.Time
	Closed      *time.Time
}

type CopyLink struct {
	ID          int64
	UserID      int64 // the follower
	StrategyID  int64
	Login       int64 // the follower's account
	Mode        string
	Multiplier  float64 // proportional sizing
	FixedVolume int64   // units, fixed sizing
	MaxDrawdown float64 // percent of StartEquity the copies may lose; 0 for no limit
	StartEquity float64
	Status      string
	Reason      string // why it stopped: client | max_loss | strategy_closed
	Created     time.Time
	Updated     time.Time
}

type CopyStore interface {
	// CreateStrategy offers a login's trading; errDuplicate when the login
	// already offers an active strategy.
	CreateStrategy(ctx context.Context, s Strategy) (*Strategy, error)
	Strategy(ctx context.Context, id int64) (*Strategy, error)
	// Strategies lists one user's strategies (userID > 0) or everyone's
	// active ones (userID 0), newest first.
	Strategies(ctx context.Context, userID int64) ([]Strategy, error)
	// CloseStrategy ends an active strategy; errStateChanged otherwise.
	CloseStrategy(ctx context.Context, id int64) (*Strategy, error)

	// CreateCopyLink starts copying; errDuplicate when the login already
	// copies a strategy.
	CreateCopyLink(ctx context.Context, l CopyLink) (*CopyLink, error)
	CopyLink(ctx context.Context, id int64) (*CopyLink, error)
	// CopyLinks lists a user's links, newest first.
	CopyLinks(ctx context.Context, userID int64) ([]CopyLink, error)
	// LiveCopyLinks lists the active and paused links of one strategy, or
	// of all (strategyID 0).
	LiveCopyLinks(ctx context.Context, strategyID int64) ([]CopyLink, error)
	// SetCopyLinkStatus moves a link from one of the given states;
	// errStateChanged when it is in none of them.
	SetCopyLinkStatus(ctx context.Context, id int64, from []string, to, reason string) (*CopyLink, error)
	// FollowerCounts is the number of live links per strategy.
	FollowerCounts(ctx context.Context) (map[int64]int, error)
}

const copySchema = `
CREATE TABLE IF NOT EXISTS copy_strategies (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  login       BIGINT NOT NULL,
  kind        TEXT NOT NULL,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  min_follow  BIGINT NOT NULL DEFAULT 0 CHECK (min_follow >= 0),
  status      TEXT NOT NULL DEFAULT 'active',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at   TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS copy_strategies_login ON copy_strategies(login) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS copy_strategies_user ON copy_strategies(user_id, id DESC);
CREATE TABLE IF NOT EXISTS copy_links (
  id           BIGSERIAL PRIMARY KEY,
  user_id      BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  strategy_id  BIGINT NOT NULL REFERENCES copy_strategies(id) ON DELETE CASCADE,
  login        BIGINT NOT NULL,
  mode         TEXT NOT NULL,
  multiplier   DOUBLE PRECISION NOT NULL DEFAULT 1,
  fixed_volume BIGINT NOT NULL DEFAULT 0,
  max_drawdown DOUBLE PRECISION NOT NULL DEFAULT 0,
  start_equity DOUBLE PRECISION NOT NULL DEFAULT 0,
  status       TEXT NOT NULL DEFAULT 'active',
  reason       TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS copy_links_login ON copy_links(login) WHERE status <> 'stopped';
CREATE INDEX IF NOT EXISTS copy_links_user ON copy_links(user_id, id DESC);
CREATE INDEX IF NOT EXISTS copy_links_strategy ON copy_links(strategy_id) WHERE status <> 'stopped';
`

// ── Postgres ────────────────────────────────────────────────────────────────

const strategyColumns = `id, user_id, login, kind, name, description, min_follow, status, created_at, closed_at`

func scanStrategy(row pgx.Row) (*Strategy, error) {
	var s Strategy
	err := row.Scan(&s.ID, &s.UserID, &s.Login, &s.Kind, &s.Name, &s.Description, &s.MinFollow, &s.Status, &s.Created, &s.Closed)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	return &s, nil
}

func (s *pgStore) CreateStrategy(ctx context.Context, st Strategy) (*Strategy, error) {
	out, err := scanStrategy(s.pool.QueryRow(ctx, `INSERT INTO copy_strategies (user_id, login, kind, name, description, min_follow)
		VALUES ($1,$2,$3,$4,$5,$6) RETURNING `+strategyColumns, st.UserID, st.Login, st.Kind, st.Name, st.Description, st.MinFollow))
	if uniqueViolation(err) {
		return nil, errDuplicate
	}
	return out, err
}

func (s *pgStore) Strategy(ctx context.Context, id int64) (*Strategy, error) {
	return scanStrategy(s.pool.QueryRow(ctx, `SELECT `+strategyColumns+` FROM copy_strategies WHERE id = $1`, id))
}

func (s *pgStore) Strategies(ctx context.Context, userID int64) ([]Strategy, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+strategyColumns+` FROM copy_strategies
		WHERE ($1 > 0 AND user_id = $1) OR ($1 = 0 AND status = 'active') ORDER BY id DESC LIMIT 500`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Strategy
	for rows.Next() {
		st, err := scanStrategy(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *st)
	}
	return out, rows.Err()
}

func (s *pgStore) CloseStrategy(ctx context.Context, id int64) (*Strategy, error) {
	st, err := scanStrategy(s.pool.QueryRow(ctx, `UPDATE copy_strategies SET status = 'closed', closed_at = now()
		WHERE id = $1 AND status = 'active' RETURNING `+strategyColumns, id))
	if errors.Is(err, errNotFound) {
		if _, err := s.Strategy(ctx, id); err != nil {
			return nil, err
		}
		return nil, errStateChanged
	}
	return st, err
}

const copyLinkColumns = `id, user_id, strategy_id, login, mode, multiplier, fixed_volume, max_drawdown, start_equity, status, reason, created_at, updated_at`

func scanCopyLink(row pgx.Row) (*CopyLink, error) {
	var l CopyLink
	err := row.Scan(&l.ID, &l.UserID, &l.StrategyID, &l.Login, &l.Mode, &l.Multiplier, &l.FixedVolume, &l.MaxDrawdown, &l.StartEquity, &l.Status, &l.Reason, &l.Created, &l.Updated)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	return &l, nil
}

func (s *pgStore) copyLinks(ctx context.Context, query string, args ...any) ([]CopyLink, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+copyLinkColumns+` FROM copy_links `+query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []CopyLink
	for rows.Next() {
		l, err := scanCopyLink(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *l)
	}
	return out, rows.Err()
}

func (s *pgStore) CreateCopyLink(ctx context.Context, l CopyLink) (*CopyLink, error) {
	out, err := scanCopyLink(s.pool.QueryRow(ctx, `INSERT INTO copy_links (user_id, strategy_id, login, mode, multiplier, fixed_volume, max_drawdown, start_equity)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING `+copyLinkColumns,
		l.UserID, l.StrategyID, l.Login, l.Mode, l.Multiplier, l.FixedVolume, l.MaxDrawdown, l.StartEquity))
	if uniqueViolation(err) {
		return nil, errDuplicate
	}
	return out, err
}

func (s *pgStore) CopyLink(ctx context.Context, id int64) (*CopyLink, error) {
	return scanCopyLink(s.pool.QueryRow(ctx, `SELECT `+copyLinkColumns+` FROM copy_links WHERE id = $1`, id))
}

func (s *pgStore) CopyLinks(ctx context.Context, userID int64) ([]CopyLink, error) {
	return s.copyLinks(ctx, `WHERE user_id = $1 ORDER BY id DESC LIMIT 200`, userID)
}

func (s *pgStore) LiveCopyLinks(ctx context.Context, strategyID int64) ([]CopyLink, error) {
	return s.copyLinks(ctx, `WHERE status <> 'stopped' AND ($1 = 0 OR strategy_id = $1) ORDER BY id`, strategyID)
}

func (s *pgStore) SetCopyLinkStatus(ctx context.Context, id int64, from []string, to, reason string) (*CopyLink, error) {
	l, err := scanCopyLink(s.pool.QueryRow(ctx, `UPDATE copy_links SET status = $3, reason = $4, updated_at = now()
		WHERE id = $1 AND status = ANY($2) RETURNING `+copyLinkColumns, id, from, to, reason))
	if errors.Is(err, errNotFound) {
		if _, err := s.CopyLink(ctx, id); err != nil {
			return nil, err
		}
		return nil, errStateChanged
	}
	return l, err
}

func (s *pgStore) FollowerCounts(ctx context.Context) (map[int64]int, error) {
	rows, err := s.pool.Query(ctx, `SELECT strategy_id, COUNT(*) FROM copy_links WHERE status <> 'stopped' GROUP BY strategy_id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[int64]int{}
	for rows.Next() {
		var id int64
		var n int
		if err := rows.Scan(&id, &n); err != nil {
			return nil, err
		}
		out[id] = n
	}
	return out, rows.Err()
}

// ── Memory ──────────────────────────────────────────────────────────────────

type memCopy struct {
	strategies []*Strategy
	links      []*CopyLink
}

func (s *memStore) CreateStrategy(_ context.Context, st Strategy) (*Strategy, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, o := range s.copy.strategies {
		if o.Login == st.Login && o.Status == strategyActive {
			return nil, errDuplicate
		}
	}
	stored := st
	stored.ID = int64(len(s.copy.strategies) + 1)
	stored.Status, stored.Created, stored.Closed = strategyActive, time.Now(), nil
	s.copy.strategies = append(s.copy.strategies, &stored)
	out := stored
	return &out, nil
}

func (s *memStore) Strategy(_ context.Context, id int64) (*Strategy, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if id < 1 || id > int64(len(s.copy.strategies)) {
		return nil, errNotFound
	}
	out := *s.copy.strategies[id-1]
	return &out, nil
}

func (s *memStore) Strategies(_ context.Context, userID int64) ([]Strategy, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []Strategy
	for i := len(s.copy.strategies) - 1; i >= 0; i-- {
		st := s.copy.strategies[i]
		if (userID > 0 && st.UserID == userID) || (userID == 0 && st.Status == strategyActive) {
			out = append(out, *st)
		}
	}
	return out, nil
}

func (s *memStore) CloseStrategy(_ context.Context, id int64) (*Strategy, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if id < 1 || id > int64(len(s.copy.strategies)) {
		return nil, errNotFound
	}
	st := s.copy.strategies[id-1]
	if st.Status != strategyActive {
		return nil, errStateChanged
	}
	now := time.Now()
	st.Status, st.Closed = strategyClosed, &now
	out := *st
	return &out, nil
}

func (s *memStore) CreateCopyLink(_ context.Context, l CopyLink) (*CopyLink, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, o := range s.copy.links {
		if o.Login == l.Login && o.Status != copyStopped {
			return nil, errDuplicate
		}
	}
	stored := l
	stored.ID = int64(len(s.copy.links) + 1)
	stored.Status, stored.Reason = copyActive, ""
	stored.Created = time.Now()
	stored.Updated = stored.Created
	s.copy.links = append(s.copy.links, &stored)
	out := stored
	return &out, nil
}

func (s *memStore) CopyLink(_ context.Context, id int64) (*CopyLink, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if id < 1 || id > int64(len(s.copy.links)) {
		return nil, errNotFound
	}
	out := *s.copy.links[id-1]
	return &out, nil
}

func (s *memStore) CopyLinks(_ context.Context, userID int64) ([]CopyLink, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []CopyLink
	for i := len(s.copy.links) - 1; i >= 0; i-- {
		if l := s.copy.links[i]; l.UserID == userID {
			out = append(out, *l)
		}
	}
	return out, nil
}

func (s *memStore) LiveCopyLinks(_ context.Context, strategyID int64) ([]CopyLink, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []CopyLink
	for _, l := range s.copy.links {
		if l.Status != copyStopped && (strategyID == 0 || l.StrategyID == strategyID) {
			out = append(out, *l)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

func (s *memStore) SetCopyLinkStatus(_ context.Context, id int64, from []string, to, reason string) (*CopyLink, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if id < 1 || id > int64(len(s.copy.links)) {
		return nil, errNotFound
	}
	l := s.copy.links[id-1]
	allowed := false
	for _, f := range from {
		allowed = allowed || l.Status == f
	}
	if !allowed {
		return nil, errStateChanged
	}
	l.Status, l.Reason, l.Updated = to, reason, time.Now()
	out := *l
	return &out, nil
}

func (s *memStore) FollowerCounts(_ context.Context) (map[int64]int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := map[int64]int{}
	for _, l := range s.copy.links {
		if l.Status != copyStopped {
			out[l.StrategyID]++
		}
	}
	return out, nil
}
