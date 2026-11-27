package main

// What the security features keep: sessions with the device and address they
// came from, the authenticator-app secret (sealed) and recovery codes (keyed
// hashes), passkeys, the devices a user has signed in from, the append-only
// security and money activity log, and in-app notifications. Both user stores
// implement it, like the rest of UserStore.

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"time"

	"github.com/go-webauthn/webauthn/webauthn"
	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"
)

const (
	sessionTTLRemembered = sessionTTL     // "keep me signed in"
	sessionTTLShort      = 12 * time.Hour // a browser-session sign-in
)

// SessionMeta is what a new session records about where it came from.
type SessionMeta struct {
	IP         string
	UserAgent  string
	DeviceKey  string
	AuthMethod string // password | password+totp | password+recovery | password+passkey | passkey
	Remember   bool
}

// SessionInfo is one signed-in session as the Security page lists it. ID is
// the first 16 hex characters of the token's hash: enough to name it, useless
// for signing in.
type SessionInfo struct {
	ID         string
	UserID     int64
	IP         string
	UserAgent  string
	AuthMethod string
	CreatedAt  time.Time
	LastSeenAt time.Time
	ExpiresAt  time.Time
}

func sessionPublicID(token string) string { return hashToken(token)[:16] }

// MFAState is the authenticator-app part of a user record.
type MFAState struct {
	TOTPSecret    string // sealed; empty when not enabled
	TOTPPending   string // sealed; a secret shown but not yet confirmed
	TOTPEnabledAt *time.Time
	RecoveryLeft  int
}

type Passkey struct {
	ID         int64
	UserID     int64
	Name       string
	Credential webauthn.Credential
	CreatedAt  time.Time
	LastUsedAt *time.Time
}

// AuditEvent is one line of a user's security and money activity. The log is
// append-only (PostgreSQL refuses UPDATE and DELETE on it).
type AuditEvent struct {
	ID        int64
	UserID    int64
	Kind      string
	IP        string
	UserAgent string
	Detail    map[string]any
	CreatedAt time.Time
}

type Notification struct {
	ID        int64
	UserID    int64
	Category  string // security | account | payments | trading | support | marketing
	Title     string
	Body      string
	Link      string
	ReadAt    *time.Time
	CreatedAt time.Time
	// The English templates of Title and Body and the values they share,
	// for the client to translate (phrases.go); empty on older rows.
	TitleTemplate string
	BodyTemplate  string
	Vars          map[string]any
}

type SecurityStore interface {
	// VerifyPassword checks a sign-in password without opening a session.
	// On a wrong password for an existing user the user comes back with
	// errBadCredentials, so the failure can be logged on their account; the
	// HTTP answer is the same either way.
	VerifyPassword(ctx context.Context, email, password string) (*User, error)
	CreateSession(ctx context.Context, userID int64, meta SessionMeta) (string, error)
	SessionByToken(ctx context.Context, token string) (*SessionInfo, bool)
	TouchSession(ctx context.Context, token, ip string) error
	Sessions(ctx context.Context, userID int64) ([]SessionInfo, error)
	RevokeSession(ctx context.Context, userID int64, id string) error
	RevokeOtherSessions(ctx context.Context, userID int64, keepToken string) (int, error)

	MFA(ctx context.Context, userID int64) (MFAState, error)
	SetPendingTOTP(ctx context.Context, userID int64, sealed string) error
	// ActivateTOTP moves the pending secret into place.
	ActivateTOTP(ctx context.Context, userID int64) error
	DisableTOTP(ctx context.Context, userID int64) error
	ReplaceRecoveryCodes(ctx context.Context, userID int64, hashes []string) error
	// ConsumeRecoveryCode marks an unused code used; false when it is not one.
	ConsumeRecoveryCode(ctx context.Context, userID int64, hash string) (bool, error)

	AddPasskey(ctx context.Context, p Passkey) (*Passkey, error)
	Passkeys(ctx context.Context, userID int64) ([]Passkey, error)
	PasskeyByCredentialID(ctx context.Context, credentialID []byte) (*Passkey, bool)
	UpdatePasskeyCredential(ctx context.Context, id int64, c webauthn.Credential) error
	RenamePasskey(ctx context.Context, userID, id int64, name string) error
	DeletePasskey(ctx context.Context, userID, id int64) error

	// HoldWithdrawals pauses withdrawals until `until`; an earlier time never
	// shortens a hold already in place.
	HoldWithdrawals(ctx context.Context, userID int64, until time.Time) error
	// SeenDevice records a sign-in from a device and says whether it is new
	// and whether the user had signed in from any other device before.
	SeenDevice(ctx context.Context, userID int64, key string) (isNew, hadOthers bool, err error)

	AppendAudit(ctx context.Context, e AuditEvent) error
	AuditEvents(ctx context.Context, userID int64, limit int) ([]AuditEvent, error)

	AddNotification(ctx context.Context, n Notification) (*Notification, error)
	Notifications(ctx context.Context, userID int64, limit int) ([]Notification, error)
	// MarkNotificationsRead marks the given ids read, or all when ids is nil.
	MarkNotificationsRead(ctx context.Context, userID int64, ids []int64) error
}

// ── PostgreSQL ──────────────────────────────────────────────────────────────

const securitySchema = `
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS totp_secret            TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS totp_pending           TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS totp_enabled_at        TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS withdrawals_held_until TIMESTAMPTZ;
ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS ip           TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS user_agent   TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS device_key   TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS auth_method  TEXT NOT NULL DEFAULT 'password',
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE TABLE IF NOT EXISTS recovery_codes (
  user_id   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  used_at   TIMESTAMPTZ,
  PRIMARY KEY (user_id, code_hash)
);
CREATE TABLE IF NOT EXISTS passkeys (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id BYTEA NOT NULL UNIQUE,
  name          TEXT NOT NULL DEFAULT '',
  credential    JSONB NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS passkeys_user_id ON passkeys(user_id);
CREATE TABLE IF NOT EXISTS known_devices (
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_key    TEXT NOT NULL,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, device_key)
);
CREATE TABLE IF NOT EXISTS audit_events (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL,
  kind       TEXT NOT NULL,
  ip         TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  detail     JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_events_user ON audit_events(user_id, id DESC);
CREATE OR REPLACE FUNCTION audit_events_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only';
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'audit_events_no_change' AND tgrelid = 'audit_events'::regclass) THEN
    CREATE TRIGGER audit_events_no_change BEFORE UPDATE OR DELETE ON audit_events
      FOR EACH ROW EXECUTE FUNCTION audit_events_append_only();
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS notifications (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category   TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  link       TEXT NOT NULL DEFAULT '',
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id, id DESC);
`

func sessionTTLFor(meta SessionMeta) time.Duration {
	if meta.Remember {
		return sessionTTLRemembered
	}
	return sessionTTLShort
}

// dummyHash is compared against when no user matches, so a wrong email costs
// the same time as a wrong password and timing says nothing about who exists.
const dummyHash = "$2a$10$0123456789012345678901uZ4jn3q4pM0fYbF0O7KM0oTz6aMyeYq"

func (s *pgStore) VerifyPassword(ctx context.Context, email, password string) (*User, error) {
	var u User
	var hash string
	err := s.pool.QueryRow(ctx, `SELECT `+userColumns+`, password_hash FROM users WHERE email = $1`, normalizeEmail(email)).
		Scan(append(userFields(&u), &hash)...)
	if errors.Is(err, pgx.ErrNoRows) {
		_ = bcrypt.CompareHashAndPassword([]byte(dummyHash), []byte(password))
		return nil, errBadCredentials
	}
	if err != nil {
		return nil, err
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) != nil {
		return &u, errBadCredentials
	}
	if !u.Enabled {
		return &u, errDisabled
	}
	return &u, nil
}

func (s *pgStore) CreateSession(ctx context.Context, userID int64, meta SessionMeta) (string, error) {
	token, tokenHash, err := newSessionToken()
	if err != nil {
		return "", err
	}
	method := meta.AuthMethod
	if method == "" {
		method = "password"
	}
	if _, err := s.pool.Exec(ctx, `INSERT INTO sessions (token_hash, user_id, expires_at, ip, user_agent, device_key, auth_method)
		VALUES ($1,$2,$3,$4,$5,$6,$7)`, tokenHash, userID, time.Now().Add(sessionTTLFor(meta)), meta.IP, meta.UserAgent, meta.DeviceKey, method); err != nil {
		return "", err
	}
	_, _ = s.pool.Exec(ctx, `UPDATE users SET last_login_at = now() WHERE id = $1`, userID)
	_, _ = s.pool.Exec(ctx, `DELETE FROM sessions WHERE expires_at < now()`)
	return token, nil
}

const sessionColumns = `left(token_hash, 16), user_id, ip, user_agent, auth_method, created_at, last_seen_at, expires_at`

func sessionFields(si *SessionInfo) []any {
	return []any{&si.ID, &si.UserID, &si.IP, &si.UserAgent, &si.AuthMethod, &si.CreatedAt, &si.LastSeenAt, &si.ExpiresAt}
}

func (s *pgStore) SessionByToken(ctx context.Context, token string) (*SessionInfo, bool) {
	var si SessionInfo
	err := s.pool.QueryRow(ctx, `SELECT `+sessionColumns+` FROM sessions WHERE token_hash = $1 AND expires_at > now()`, hashToken(token)).Scan(sessionFields(&si)...)
	if err != nil {
		return nil, false
	}
	return &si, true
}

func (s *pgStore) TouchSession(ctx context.Context, token, ip string) error {
	_, err := s.pool.Exec(ctx, `UPDATE sessions SET last_seen_at = now(), ip = CASE WHEN $2 <> '' THEN $2 ELSE ip END WHERE token_hash = $1`, hashToken(token), ip)
	return err
}

func (s *pgStore) Sessions(ctx context.Context, userID int64) ([]SessionInfo, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+sessionColumns+` FROM sessions WHERE user_id = $1 AND expires_at > now() ORDER BY last_seen_at DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []SessionInfo
	for rows.Next() {
		var si SessionInfo
		if err := rows.Scan(sessionFields(&si)...); err != nil {
			return nil, err
		}
		out = append(out, si)
	}
	return out, rows.Err()
}

func (s *pgStore) RevokeSession(ctx context.Context, userID int64, id string) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM sessions WHERE user_id = $1 AND left(token_hash, 16) = $2`, userID, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errNotFound
	}
	return nil
}

func (s *pgStore) RevokeOtherSessions(ctx context.Context, userID int64, keepToken string) (int, error) {
	tag, err := s.pool.Exec(ctx, `DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2`, userID, hashToken(keepToken))
	if err != nil {
		return 0, err
	}
	return int(tag.RowsAffected()), nil
}

func (s *pgStore) MFA(ctx context.Context, userID int64) (MFAState, error) {
	var m MFAState
	err := s.pool.QueryRow(ctx, `SELECT totp_secret, totp_pending, totp_enabled_at,
		(SELECT count(*) FROM recovery_codes WHERE user_id = $1 AND used_at IS NULL) FROM users WHERE id = $1`, userID).
		Scan(&m.TOTPSecret, &m.TOTPPending, &m.TOTPEnabledAt, &m.RecoveryLeft)
	if errors.Is(err, pgx.ErrNoRows) {
		return m, errNotFound
	}
	return m, err
}

func (s *pgStore) SetPendingTOTP(ctx context.Context, userID int64, sealed string) error {
	_, err := s.pool.Exec(ctx, `UPDATE users SET totp_pending = $2 WHERE id = $1`, userID, sealed)
	return err
}

func (s *pgStore) ActivateTOTP(ctx context.Context, userID int64) error {
	tag, err := s.pool.Exec(ctx, `UPDATE users SET totp_secret = totp_pending, totp_pending = '', totp_enabled_at = now(), updated_at = now()
		WHERE id = $1 AND totp_pending <> ''`, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errNotFound
	}
	return nil
}

func (s *pgStore) DisableTOTP(ctx context.Context, userID int64) error {
	_, err := s.pool.Exec(ctx, `UPDATE users SET totp_secret = '', totp_pending = '', totp_enabled_at = NULL, updated_at = now() WHERE id = $1`, userID)
	return err
}

func (s *pgStore) ReplaceRecoveryCodes(ctx context.Context, userID int64, hashes []string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `DELETE FROM recovery_codes WHERE user_id = $1`, userID); err != nil {
		return err
	}
	for _, h := range hashes {
		if _, err := tx.Exec(ctx, `INSERT INTO recovery_codes (user_id, code_hash) VALUES ($1,$2)`, userID, h); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

func (s *pgStore) ConsumeRecoveryCode(ctx context.Context, userID int64, hash string) (bool, error) {
	tag, err := s.pool.Exec(ctx, `UPDATE recovery_codes SET used_at = now() WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL`, userID, hash)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() == 1, nil
}

func scanPasskey(row pgx.Row) (*Passkey, error) {
	var p Passkey
	var raw []byte
	if err := row.Scan(&p.ID, &p.UserID, &p.Name, &raw, &p.CreatedAt, &p.LastUsedAt); err != nil {
		return nil, err
	}
	if err := json.Unmarshal(raw, &p.Credential); err != nil {
		return nil, err
	}
	return &p, nil
}

const passkeyColumns = `id, user_id, name, credential, created_at, last_used_at`

func (s *pgStore) AddPasskey(ctx context.Context, p Passkey) (*Passkey, error) {
	raw, err := json.Marshal(p.Credential)
	if err != nil {
		return nil, err
	}
	out, err := scanPasskey(s.pool.QueryRow(ctx, `INSERT INTO passkeys (user_id, credential_id, name, credential) VALUES ($1,$2,$3,$4)
		ON CONFLICT (credential_id) DO NOTHING RETURNING `+passkeyColumns, p.UserID, p.Credential.ID, p.Name, raw))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errEmailTaken // the credential is registered already
	}
	return out, err
}

func (s *pgStore) Passkeys(ctx context.Context, userID int64) ([]Passkey, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+passkeyColumns+` FROM passkeys WHERE user_id = $1 ORDER BY id`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Passkey
	for rows.Next() {
		p, err := scanPasskey(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *p)
	}
	return out, rows.Err()
}

func (s *pgStore) PasskeyByCredentialID(ctx context.Context, credentialID []byte) (*Passkey, bool) {
	p, err := scanPasskey(s.pool.QueryRow(ctx, `SELECT `+passkeyColumns+` FROM passkeys WHERE credential_id = $1`, credentialID))
	return p, err == nil
}

func (s *pgStore) UpdatePasskeyCredential(ctx context.Context, id int64, c webauthn.Credential) error {
	raw, err := json.Marshal(c)
	if err != nil {
		return err
	}
	_, err = s.pool.Exec(ctx, `UPDATE passkeys SET credential = $2, last_used_at = now() WHERE id = $1`, id, raw)
	return err
}

func (s *pgStore) RenamePasskey(ctx context.Context, userID, id int64, name string) error {
	tag, err := s.pool.Exec(ctx, `UPDATE passkeys SET name = $3 WHERE id = $2 AND user_id = $1`, userID, id, name)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errNotFound
	}
	return nil
}

func (s *pgStore) DeletePasskey(ctx context.Context, userID, id int64) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM passkeys WHERE id = $2 AND user_id = $1`, userID, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errNotFound
	}
	return nil
}

func (s *pgStore) HoldWithdrawals(ctx context.Context, userID int64, until time.Time) error {
	_, err := s.pool.Exec(ctx, `UPDATE users SET withdrawals_held_until = GREATEST(COALESCE(withdrawals_held_until, $2), $2) WHERE id = $1`, userID, until)
	return err
}

func (s *pgStore) SeenDevice(ctx context.Context, userID int64, key string) (bool, bool, error) {
	var others int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM known_devices WHERE user_id = $1 AND device_key <> $2`, userID, key).Scan(&others); err != nil {
		return false, false, err
	}
	tag, err := s.pool.Exec(ctx, `INSERT INTO known_devices (user_id, device_key) VALUES ($1,$2)
		ON CONFLICT (user_id, device_key) DO UPDATE SET last_seen_at = now()`, userID, key)
	if err != nil {
		return false, false, err
	}
	// An upsert reports 1 row either way; ask whether this was the first sighting.
	var first time.Time
	var last time.Time
	_ = tag
	if err := s.pool.QueryRow(ctx, `SELECT first_seen_at, last_seen_at FROM known_devices WHERE user_id = $1 AND device_key = $2`, userID, key).Scan(&first, &last); err != nil {
		return false, false, err
	}
	return first.Equal(last), others > 0, nil
}

func (s *pgStore) AppendAudit(ctx context.Context, e AuditEvent) error {
	detail := e.Detail
	if detail == nil {
		detail = map[string]any{}
	}
	raw, err := json.Marshal(detail)
	if err != nil {
		return err
	}
	_, err = s.pool.Exec(ctx, `INSERT INTO audit_events (user_id, kind, ip, user_agent, detail) VALUES ($1,$2,$3,$4,$5)`, e.UserID, e.Kind, e.IP, e.UserAgent, raw)
	return err
}

func (s *pgStore) AuditEvents(ctx context.Context, userID int64, limit int) ([]AuditEvent, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, user_id, kind, ip, user_agent, detail, created_at FROM audit_events WHERE user_id = $1 ORDER BY id DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []AuditEvent
	for rows.Next() {
		var e AuditEvent
		var raw []byte
		if err := rows.Scan(&e.ID, &e.UserID, &e.Kind, &e.IP, &e.UserAgent, &raw, &e.CreatedAt); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(raw, &e.Detail)
		out = append(out, e)
	}
	return out, rows.Err()
}

func (s *pgStore) AddNotification(ctx context.Context, n Notification) (*Notification, error) {
	vars, err := json.Marshal(n.Vars)
	if err != nil {
		return nil, err
	}
	if n.Vars == nil {
		vars = []byte("{}")
	}
	err = s.pool.QueryRow(ctx, `INSERT INTO notifications (user_id, category, title, body, link, title_template, body_template, vars)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb) RETURNING id, created_at`,
		n.UserID, n.Category, n.Title, n.Body, n.Link, n.TitleTemplate, n.BodyTemplate, string(vars)).Scan(&n.ID, &n.CreatedAt)
	if err != nil {
		return nil, err
	}
	return &n, nil
}

func (s *pgStore) Notifications(ctx context.Context, userID int64, limit int) ([]Notification, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+notificationColumns+` FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Notification
	for rows.Next() {
		n, err := scanNotification(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

func (s *pgStore) MarkNotificationsRead(ctx context.Context, userID int64, ids []int64) error {
	if ids == nil {
		_, err := s.pool.Exec(ctx, `UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL`, userID)
		return err
	}
	_, err := s.pool.Exec(ctx, `UPDATE notifications SET read_at = now() WHERE user_id = $1 AND id = ANY($2) AND read_at IS NULL`, userID, ids)
	return err
}

// ── In-memory ───────────────────────────────────────────────────────────────

type memSecurity struct {
	totp          map[int64]*MFAState
	recovery      map[int64]map[string]bool // hash → used
	passkeys      map[int64]*Passkey
	nextPasskey   int64
	devices       map[int64]map[string]bool
	audit         []AuditEvent
	notifications []Notification
	nextEvent     int64
}

func newMemSecurity() memSecurity {
	return memSecurity{totp: map[int64]*MFAState{}, recovery: map[int64]map[string]bool{}, passkeys: map[int64]*Passkey{}, devices: map[int64]map[string]bool{}, nextPasskey: 1, nextEvent: 1}
}

func (s *memStore) VerifyPassword(_ context.Context, email, password string) (*User, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	id, ok := s.byEmail[normalizeEmail(email)]
	if !ok {
		_ = bcrypt.CompareHashAndPassword([]byte(dummyHash), []byte(password))
		return nil, errBadCredentials
	}
	u := *s.users[id]
	if bcrypt.CompareHashAndPassword([]byte(s.hashes[id]), []byte(password)) != nil {
		return &u, errBadCredentials
	}
	if !u.Enabled {
		return &u, errDisabled
	}
	return &u, nil
}

func (s *memStore) CreateSession(_ context.Context, userID int64, meta SessionMeta) (string, error) {
	token, hash, err := newSessionToken()
	if err != nil {
		return "", err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	u, ok := s.users[userID]
	if !ok {
		return "", errNotFound
	}
	now := time.Now()
	method := meta.AuthMethod
	if method == "" {
		method = "password"
	}
	s.sessions[hash] = session{userID: userID, expiresAt: now.Add(sessionTTLFor(meta)), createdAt: now, lastSeen: now, ip: meta.IP, userAgent: meta.UserAgent, deviceKey: meta.DeviceKey, method: method}
	u.LastLoginAt = &now
	return token, nil
}

func (se session) info(hash string) SessionInfo {
	return SessionInfo{ID: hash[:16], UserID: se.userID, IP: se.ip, UserAgent: se.userAgent, AuthMethod: se.method, CreatedAt: se.createdAt, LastSeenAt: se.lastSeen, ExpiresAt: se.expiresAt}
}

func (s *memStore) SessionByToken(_ context.Context, token string) (*SessionInfo, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	h := hashToken(token)
	se, ok := s.sessions[h]
	if !ok || time.Now().After(se.expiresAt) {
		return nil, false
	}
	si := se.info(h)
	return &si, true
}

func (s *memStore) TouchSession(_ context.Context, token, ip string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	h := hashToken(token)
	if se, ok := s.sessions[h]; ok {
		se.lastSeen = time.Now()
		if ip != "" {
			se.ip = ip
		}
		s.sessions[h] = se
	}
	return nil
}

func (s *memStore) Sessions(_ context.Context, userID int64) ([]SessionInfo, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []SessionInfo
	now := time.Now()
	for h, se := range s.sessions {
		if se.userID == userID && now.Before(se.expiresAt) {
			out = append(out, se.info(h))
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].LastSeenAt.After(out[j].LastSeenAt) })
	return out, nil
}

func (s *memStore) RevokeSession(_ context.Context, userID int64, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for h, se := range s.sessions {
		if se.userID == userID && h[:16] == id {
			delete(s.sessions, h)
			return nil
		}
	}
	return errNotFound
}

func (s *memStore) RevokeOtherSessions(_ context.Context, userID int64, keepToken string) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	keep := hashToken(keepToken)
	n := 0
	for h, se := range s.sessions {
		if se.userID == userID && h != keep {
			delete(s.sessions, h)
			n++
		}
	}
	return n, nil
}

func (s *memStore) mfaRecord(userID int64) *MFAState {
	m, ok := s.sec.totp[userID]
	if !ok {
		m = &MFAState{}
		s.sec.totp[userID] = m
	}
	return m
}

func (s *memStore) MFA(_ context.Context, userID int64) (MFAState, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.users[userID]; !ok {
		return MFAState{}, errNotFound
	}
	m := *s.mfaRecord(userID)
	m.RecoveryLeft = 0
	for _, used := range s.sec.recovery[userID] {
		if !used {
			m.RecoveryLeft++
		}
	}
	return m, nil
}

func (s *memStore) SetPendingTOTP(_ context.Context, userID int64, sealed string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.mfaRecord(userID).TOTPPending = sealed
	return nil
}

func (s *memStore) ActivateTOTP(_ context.Context, userID int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	m := s.mfaRecord(userID)
	u, ok := s.users[userID]
	if !ok || m.TOTPPending == "" {
		return errNotFound
	}
	now := time.Now()
	m.TOTPSecret, m.TOTPPending, m.TOTPEnabledAt = m.TOTPPending, "", &now
	u.MFAEnabled, u.UpdatedAt = true, now
	return nil
}

func (s *memStore) DisableTOTP(_ context.Context, userID int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sec.totp[userID] = &MFAState{}
	if u, ok := s.users[userID]; ok {
		u.MFAEnabled, u.UpdatedAt = false, time.Now()
	}
	return nil
}

func (s *memStore) ReplaceRecoveryCodes(_ context.Context, userID int64, hashes []string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	set := make(map[string]bool, len(hashes))
	for _, h := range hashes {
		set[h] = false
	}
	s.sec.recovery[userID] = set
	return nil
}

func (s *memStore) ConsumeRecoveryCode(_ context.Context, userID int64, hash string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	used, ok := s.sec.recovery[userID][hash]
	if !ok || used {
		return false, nil
	}
	s.sec.recovery[userID][hash] = true
	return true, nil
}

func (s *memStore) AddPasskey(_ context.Context, p Passkey) (*Passkey, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, existing := range s.sec.passkeys {
		if string(existing.Credential.ID) == string(p.Credential.ID) {
			return nil, errEmailTaken
		}
	}
	p.ID, p.CreatedAt = s.sec.nextPasskey, time.Now()
	s.sec.nextPasskey++
	stored := p
	s.sec.passkeys[p.ID] = &stored
	return &p, nil
}

func (s *memStore) Passkeys(_ context.Context, userID int64) ([]Passkey, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []Passkey
	for _, p := range s.sec.passkeys {
		if p.UserID == userID {
			out = append(out, *p)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

func (s *memStore) PasskeyByCredentialID(_ context.Context, credentialID []byte) (*Passkey, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, p := range s.sec.passkeys {
		if string(p.Credential.ID) == string(credentialID) {
			c := *p
			return &c, true
		}
	}
	return nil, false
}

func (s *memStore) UpdatePasskeyCredential(_ context.Context, id int64, c webauthn.Credential) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, ok := s.sec.passkeys[id]
	if !ok {
		return errNotFound
	}
	now := time.Now()
	p.Credential, p.LastUsedAt = c, &now
	return nil
}

func (s *memStore) RenamePasskey(_ context.Context, userID, id int64, name string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, ok := s.sec.passkeys[id]
	if !ok || p.UserID != userID {
		return errNotFound
	}
	p.Name = name
	return nil
}

func (s *memStore) DeletePasskey(_ context.Context, userID, id int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, ok := s.sec.passkeys[id]
	if !ok || p.UserID != userID {
		return errNotFound
	}
	delete(s.sec.passkeys, id)
	return nil
}

func (s *memStore) HoldWithdrawals(_ context.Context, userID int64, until time.Time) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	u, ok := s.users[userID]
	if !ok {
		return errNotFound
	}
	if u.WithdrawalsHeldUntil == nil || until.After(*u.WithdrawalsHeldUntil) {
		u.WithdrawalsHeldUntil = &until
	}
	return nil
}

func (s *memStore) SeenDevice(_ context.Context, userID int64, key string) (bool, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	known := s.sec.devices[userID]
	if known == nil {
		known = map[string]bool{}
		s.sec.devices[userID] = known
	}
	hadOthers := len(known) > 0 && !(len(known) == 1 && known[key])
	isNew := !known[key]
	known[key] = true
	return isNew, hadOthers, nil
}

func (s *memStore) AppendAudit(_ context.Context, e AuditEvent) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	e.ID, e.CreatedAt = s.sec.nextEvent, time.Now()
	s.sec.nextEvent++
	s.sec.audit = append(s.sec.audit, e)
	return nil
}

func (s *memStore) AuditEvents(_ context.Context, userID int64, limit int) ([]AuditEvent, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []AuditEvent
	for i := len(s.sec.audit) - 1; i >= 0 && len(out) < limit; i-- {
		if s.sec.audit[i].UserID == userID {
			out = append(out, s.sec.audit[i])
		}
	}
	return out, nil
}

func (s *memStore) AddNotification(_ context.Context, n Notification) (*Notification, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	n.ID, n.CreatedAt = s.sec.nextEvent, time.Now()
	s.sec.nextEvent++
	s.sec.notifications = append(s.sec.notifications, n)
	return &n, nil
}

func (s *memStore) Notifications(_ context.Context, userID int64, limit int) ([]Notification, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []Notification
	for i := len(s.sec.notifications) - 1; i >= 0 && len(out) < limit; i-- {
		if s.sec.notifications[i].UserID == userID {
			out = append(out, s.sec.notifications[i])
		}
	}
	return out, nil
}

func (s *memStore) MarkNotificationsRead(_ context.Context, userID int64, ids []int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	want := map[int64]bool{}
	for _, id := range ids {
		want[id] = true
	}
	now := time.Now()
	for i := range s.sec.notifications {
		n := &s.sec.notifications[i]
		if n.UserID == userID && n.ReadAt == nil && (ids == nil || want[n.ID]) {
			n.ReadAt = &now
		}
	}
	return nil
}
