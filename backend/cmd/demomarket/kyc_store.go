package main

// The store side of KYC (kyc.go): uploaded documents, the reviews that
// decide each verification step, and which version of each agreement a
// client accepted. Document bytes arrive sealed (AES-256-GCM under
// DOCUMENTS_KEY); the store never holds them in the clear.

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Document kinds a client may upload.
const (
	docIDFront        = "id_front"
	docIDBack         = "id_back"
	docSelfie         = "selfie"
	docProofOfAddress = "proof_of_address"
	docSupport        = "support_attachment"
)

// Verification steps decided by a review, and a review's states.
const (
	stepIdentity    = "identity"
	stepAddress     = "address"
	stepSuitability = "suitability"

	reviewPending  = "pending"
	reviewApproved = "approved"
	reviewRejected = "rejected"
	reviewExpired  = "expired"
)

type KYCDocument struct {
	ID          int64
	UserID      int64
	Kind        string
	ContentType string
	Size        int
	SHA256      string
	FileName    string
	Sealed      []byte // only from KYCDocumentByID
	Created     time.Time
}

// KYCReview is one submission of a step and what was decided about it.
// Data holds what the client submitted (document details, the address, the
// questionnaire); approving it copies the details onto the user.
type KYCReview struct {
	ID        int64
	UserID    int64
	Step      string
	Status    string
	Documents []int64
	Data      map[string]any
	Reason    string
	DueAt     *time.Time // when the demo's review approves it by itself
	ExpiresAt *time.Time // when an approved identity document runs out
	Created   time.Time
	DecidedAt *time.Time
	DecidedBy string
}

// kycDecision moves a review from one state to another; it fails with
// errStateChanged when the review is no longer in From.
type kycDecision struct {
	From      string
	Status    string
	Reason    string
	By        string
	ExpiresAt *time.Time
}

type AgreementAcceptance struct {
	UserID   int64
	Doc      string
	Version  string
	Accepted time.Time
	IP       string
}

type KYCStore interface {
	AddKYCDocument(ctx context.Context, d KYCDocument) (*KYCDocument, error)
	// KYCDocuments lists a user's documents, newest first, without their bytes.
	KYCDocuments(ctx context.Context, userID int64) ([]KYCDocument, error)
	KYCDocumentByID(ctx context.Context, id int64) (*KYCDocument, error)
	// SubmitKYCReview records a submission. A pending one moves the user's
	// step to pending and fails with errStateChanged while another of the
	// same step is pending; an approved one (the questionnaire) takes effect.
	SubmitKYCReview(ctx context.Context, r KYCReview) (*KYCReview, error)
	KYCReviews(ctx context.Context, userID int64) ([]KYCReview, error)
	KYCReviewByID(ctx context.Context, id int64) (*KYCReview, error)
	// KYCReviewsByStatus lists reviews in one state, oldest first.
	KYCReviewsByStatus(ctx context.Context, status string, limit int) ([]KYCReview, error)
	// KYCReviewsDue lists pending reviews whose automatic approval is due.
	KYCReviewsDue(ctx context.Context, now time.Time, limit int) ([]KYCReview, error)
	// KYCReviewsExpiring lists approved reviews whose document has run out.
	KYCReviewsExpiring(ctx context.Context, now time.Time, limit int) ([]KYCReview, error)
	// DecideKYCReview applies a decision and its effect on the user's
	// verification, in one step.
	DecideKYCReview(ctx context.Context, id int64, d kycDecision) (*KYCReview, error)
	// AcceptAgreement records an acceptance; false when that version was
	// already accepted.
	AcceptAgreement(ctx context.Context, a AgreementAcceptance) (bool, error)
	AgreementAcceptances(ctx context.Context, userID int64) ([]AgreementAcceptance, error)
}

const kycSchema = `
ALTER TABLE users ADD COLUMN IF NOT EXISTS suitability_status TEXT NOT NULL DEFAULT 'unverified';
CREATE TABLE IF NOT EXISTS kyc_documents (
  id           BIGSERIAL PRIMARY KEY,
  user_id      BIGINT NOT NULL REFERENCES users(id),
  kind         TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes   INTEGER NOT NULL,
  sha256       TEXT NOT NULL,
  file_name    TEXT NOT NULL DEFAULT '',
  sealed       BYTEA NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS kyc_documents_user ON kyc_documents(user_id, id DESC);
CREATE TABLE IF NOT EXISTS kyc_reviews (
  id           BIGSERIAL PRIMARY KEY,
  user_id      BIGINT NOT NULL REFERENCES users(id),
  step         TEXT NOT NULL,
  status       TEXT NOT NULL,
  document_ids BIGINT[] NOT NULL DEFAULT '{}',
  data         JSONB NOT NULL DEFAULT '{}',
  reason       TEXT NOT NULL DEFAULT '',
  due_at       TIMESTAMPTZ,
  expires_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at   TIMESTAMPTZ,
  decided_by   TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS kyc_reviews_user ON kyc_reviews(user_id, id DESC);
CREATE INDEX IF NOT EXISTS kyc_reviews_status ON kyc_reviews(status, id);
CREATE UNIQUE INDEX IF NOT EXISTS kyc_reviews_one_pending ON kyc_reviews(user_id, step) WHERE status = 'pending';
CREATE TABLE IF NOT EXISTS agreement_acceptances (
  user_id     BIGINT NOT NULL REFERENCES users(id),
  doc         TEXT NOT NULL,
  version     TEXT NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ip          TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, doc, version)
);
`

// ── PostgreSQL ──────────────────────────────────────────────────────────────

const kycReviewColumns = `id, user_id, step, status, document_ids, data, reason, due_at, expires_at, created_at, decided_at, decided_by`

func scanKYCReview(row pgx.Row) (*KYCReview, error) {
	var r KYCReview
	var data []byte
	if err := row.Scan(&r.ID, &r.UserID, &r.Step, &r.Status, &r.Documents, &data, &r.Reason, &r.DueAt, &r.ExpiresAt, &r.Created, &r.DecidedAt, &r.DecidedBy); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, errNotFound
		}
		return nil, err
	}
	if err := json.Unmarshal(data, &r.Data); err != nil {
		return nil, err
	}
	return &r, nil
}

func (s *pgStore) kycReviews(ctx context.Context, query string, args ...any) ([]KYCReview, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+kycReviewColumns+` FROM kyc_reviews `+query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []KYCReview{}
	for rows.Next() {
		r, err := scanKYCReview(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *r)
	}
	return out, rows.Err()
}

func (s *pgStore) AddKYCDocument(ctx context.Context, d KYCDocument) (*KYCDocument, error) {
	err := s.pool.QueryRow(ctx, `INSERT INTO kyc_documents (user_id, kind, content_type, size_bytes, sha256, file_name, sealed)
		VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, created_at`,
		d.UserID, d.Kind, d.ContentType, d.Size, d.SHA256, d.FileName, d.Sealed).Scan(&d.ID, &d.Created)
	if err != nil {
		return nil, err
	}
	d.Sealed = nil
	return &d, nil
}

func (s *pgStore) KYCDocuments(ctx context.Context, userID int64) ([]KYCDocument, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, user_id, kind, content_type, size_bytes, sha256, file_name, created_at
		FROM kyc_documents WHERE user_id = $1 ORDER BY id DESC LIMIT 200`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []KYCDocument{}
	for rows.Next() {
		var d KYCDocument
		if err := rows.Scan(&d.ID, &d.UserID, &d.Kind, &d.ContentType, &d.Size, &d.SHA256, &d.FileName, &d.Created); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (s *pgStore) KYCDocumentByID(ctx context.Context, id int64) (*KYCDocument, error) {
	var d KYCDocument
	err := s.pool.QueryRow(ctx, `SELECT id, user_id, kind, content_type, size_bytes, sha256, file_name, sealed, created_at
		FROM kyc_documents WHERE id = $1`, id).Scan(&d.ID, &d.UserID, &d.Kind, &d.ContentType, &d.Size, &d.SHA256, &d.FileName, &d.Sealed, &d.Created)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	return &d, nil
}

func (s *pgStore) SubmitKYCReview(ctx context.Context, r KYCReview) (*KYCReview, error) {
	data, err := json.Marshal(r.Data)
	if err != nil {
		return nil, err
	}
	if r.Documents == nil {
		r.Documents = []int64{}
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	out, err := scanKYCReview(tx.QueryRow(ctx, `INSERT INTO kyc_reviews (user_id, step, status, document_ids, data, reason, due_at, expires_at, decided_at, decided_by)
		VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10) RETURNING `+kycReviewColumns,
		r.UserID, r.Step, r.Status, r.Documents, string(data), r.Reason, r.DueAt, r.ExpiresAt, r.DecidedAt, r.DecidedBy))
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return nil, errStateChanged
		}
		return nil, err
	}
	if err := applyKYCStatusPG(ctx, tx, out); err != nil {
		return nil, err
	}
	return out, tx.Commit(ctx)
}

// applyKYCStatusPG mirrors a review's state onto the user's step status,
// which is what the verification level, the gateway and the admin read.
func applyKYCStatusPG(ctx context.Context, tx pgx.Tx, r *KYCReview) error {
	str := func(k string) string { v, _ := r.Data[k].(string); return v }
	var err error
	switch {
	case r.Step == stepIdentity && r.Status == reviewApproved:
		_, err = tx.Exec(ctx, `UPDATE users SET kyc_status = 'verified', identity_doc_type = $2, identity_doc_number = $3, date_of_birth = $4, updated_at = now() WHERE id = $1`,
			r.UserID, str("documentType"), str("documentNumber"), str("dateOfBirth"))
	case r.Step == stepIdentity:
		_, err = tx.Exec(ctx, `UPDATE users SET kyc_status = $2, updated_at = now() WHERE id = $1`, r.UserID, stepStatusFor(r.Status))
	case r.Step == stepAddress && r.Status == reviewApproved:
		_, err = tx.Exec(ctx, `UPDATE users SET address = $2, city = $3, postal_code = $4, country = $5, address_status = 'verified', updated_at = now() WHERE id = $1`,
			r.UserID, str("address"), str("city"), str("postalCode"), str("country"))
	case r.Step == stepAddress:
		_, err = tx.Exec(ctx, `UPDATE users SET address_status = $2, updated_at = now() WHERE id = $1`, r.UserID, stepStatusFor(r.Status))
	case r.Step == stepSuitability:
		_, err = tx.Exec(ctx, `UPDATE users SET suitability_status = $2, updated_at = now() WHERE id = $1`, r.UserID, stepStatusFor(r.Status))
	}
	return err
}

// stepStatusFor maps a review state to the user's step status.
func stepStatusFor(review string) string {
	switch review {
	case reviewApproved:
		return kycVerified
	case reviewPending:
		return kycPending
	}
	return kycUnverified
}

func (s *pgStore) KYCReviews(ctx context.Context, userID int64) ([]KYCReview, error) {
	return s.kycReviews(ctx, `WHERE user_id = $1 ORDER BY id DESC LIMIT 100`, userID)
}

func (s *pgStore) KYCReviewByID(ctx context.Context, id int64) (*KYCReview, error) {
	return scanKYCReview(s.pool.QueryRow(ctx, `SELECT `+kycReviewColumns+` FROM kyc_reviews WHERE id = $1`, id))
}

func (s *pgStore) KYCReviewsByStatus(ctx context.Context, status string, limit int) ([]KYCReview, error) {
	return s.kycReviews(ctx, `WHERE status = $1 ORDER BY id LIMIT $2`, status, limit)
}

func (s *pgStore) KYCReviewsDue(ctx context.Context, now time.Time, limit int) ([]KYCReview, error) {
	return s.kycReviews(ctx, `WHERE status = 'pending' AND due_at IS NOT NULL AND due_at <= $1 ORDER BY id LIMIT $2`, now, limit)
}

func (s *pgStore) KYCReviewsExpiring(ctx context.Context, now time.Time, limit int) ([]KYCReview, error) {
	return s.kycReviews(ctx, `WHERE status = 'approved' AND expires_at IS NOT NULL AND expires_at <= $1 ORDER BY id LIMIT $2`, now, limit)
}

func (s *pgStore) DecideKYCReview(ctx context.Context, id int64, d kycDecision) (*KYCReview, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	out, err := scanKYCReview(tx.QueryRow(ctx, `UPDATE kyc_reviews SET status = $3, reason = $4, decided_by = $5, decided_at = now(),
		expires_at = COALESCE($6, expires_at), due_at = NULL WHERE id = $1 AND status = $2 RETURNING `+kycReviewColumns,
		id, d.From, d.Status, d.Reason, d.By, d.ExpiresAt))
	if errors.Is(err, errNotFound) {
		current, cerr := s.KYCReviewByID(ctx, id)
		if cerr != nil {
			return nil, cerr
		}
		return current, errStateChanged
	}
	if err != nil {
		return nil, err
	}
	if err := applyKYCStatusPG(ctx, tx, out); err != nil {
		return nil, err
	}
	return out, tx.Commit(ctx)
}

func (s *pgStore) AcceptAgreement(ctx context.Context, a AgreementAcceptance) (bool, error) {
	tag, err := s.pool.Exec(ctx, `INSERT INTO agreement_acceptances (user_id, doc, version, ip) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
		a.UserID, a.Doc, a.Version, a.IP)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() == 1, nil
}

func (s *pgStore) AgreementAcceptances(ctx context.Context, userID int64) ([]AgreementAcceptance, error) {
	rows, err := s.pool.Query(ctx, `SELECT user_id, doc, version, accepted_at, ip FROM agreement_acceptances WHERE user_id = $1 ORDER BY accepted_at`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AgreementAcceptance{}
	for rows.Next() {
		var a AgreementAcceptance
		if err := rows.Scan(&a.UserID, &a.Doc, &a.Version, &a.Accepted, &a.IP); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

// ── In memory ───────────────────────────────────────────────────────────────

// memKYC is guarded by the memStore's own lock, since decisions change the
// user records it also guards.
type memKYC struct {
	docs    []KYCDocument
	reviews []KYCReview
	accepts []AgreementAcceptance
}

func cloneReview(r KYCReview) KYCReview {
	r.Documents = append([]int64(nil), r.Documents...)
	data := make(map[string]any, len(r.Data))
	for k, v := range r.Data {
		data[k] = v
	}
	r.Data = data
	return r
}

func (s *memStore) AddKYCDocument(_ context.Context, d KYCDocument) (*KYCDocument, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	d.ID, d.Created = int64(len(s.kyc.docs)+1), time.Now()
	d.Sealed = append([]byte(nil), d.Sealed...)
	s.kyc.docs = append(s.kyc.docs, d)
	d.Sealed = nil
	return &d, nil
}

func (s *memStore) KYCDocuments(_ context.Context, userID int64) ([]KYCDocument, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []KYCDocument{}
	for i := len(s.kyc.docs) - 1; i >= 0; i-- {
		if d := s.kyc.docs[i]; d.UserID == userID {
			d.Sealed = nil
			out = append(out, d)
		}
	}
	return out, nil
}

func (s *memStore) KYCDocumentByID(_ context.Context, id int64) (*KYCDocument, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if id < 1 || int(id) > len(s.kyc.docs) {
		return nil, errNotFound
	}
	d := s.kyc.docs[id-1]
	d.Sealed = append([]byte(nil), d.Sealed...)
	return &d, nil
}

func (s *memStore) SubmitKYCReview(_ context.Context, r KYCReview) (*KYCReview, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.users[r.UserID]; !ok {
		return nil, errNotFound
	}
	if r.Status == reviewPending {
		for _, o := range s.kyc.reviews {
			if o.UserID == r.UserID && o.Step == r.Step && o.Status == reviewPending {
				return nil, errStateChanged
			}
		}
	}
	r = cloneReview(r)
	r.ID, r.Created = int64(len(s.kyc.reviews)+1), time.Now()
	s.kyc.reviews = append(s.kyc.reviews, r)
	s.applyKYCStatus(r)
	out := cloneReview(r)
	return &out, nil
}

func (s *memStore) applyKYCStatus(r KYCReview) {
	u := s.users[r.UserID]
	str := func(k string) string { v, _ := r.Data[k].(string); return v }
	switch {
	case r.Step == stepIdentity && r.Status == reviewApproved:
		u.KYCStatus, u.IdentityDocType, u.IdentityDocNumber, u.DateOfBirth = kycVerified, str("documentType"), str("documentNumber"), str("dateOfBirth")
	case r.Step == stepIdentity:
		u.KYCStatus = stepStatusFor(r.Status)
	case r.Step == stepAddress && r.Status == reviewApproved:
		u.Address, u.City, u.PostalCode, u.Country, u.AddressStatus = str("address"), str("city"), str("postalCode"), str("country"), kycVerified
	case r.Step == stepAddress:
		u.AddressStatus = stepStatusFor(r.Status)
	case r.Step == stepSuitability:
		u.SuitabilityStatus = stepStatusFor(r.Status)
	}
	u.UpdatedAt = time.Now()
}

func (s *memStore) memReviews(keep func(KYCReview) bool, newestFirst bool, limit int) []KYCReview {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []KYCReview{}
	for _, r := range s.kyc.reviews {
		if keep(r) {
			out = append(out, cloneReview(r))
		}
	}
	if newestFirst {
		sort.Slice(out, func(i, j int) bool { return out[i].ID > out[j].ID })
	}
	if len(out) > limit {
		out = out[:limit]
	}
	return out
}

func (s *memStore) KYCReviews(_ context.Context, userID int64) ([]KYCReview, error) {
	return s.memReviews(func(r KYCReview) bool { return r.UserID == userID }, true, 100), nil
}

func (s *memStore) KYCReviewByID(_ context.Context, id int64) (*KYCReview, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if id < 1 || int(id) > len(s.kyc.reviews) {
		return nil, errNotFound
	}
	r := cloneReview(s.kyc.reviews[id-1])
	return &r, nil
}

func (s *memStore) KYCReviewsByStatus(_ context.Context, status string, limit int) ([]KYCReview, error) {
	return s.memReviews(func(r KYCReview) bool { return r.Status == status }, false, limit), nil
}

func (s *memStore) KYCReviewsDue(_ context.Context, now time.Time, limit int) ([]KYCReview, error) {
	return s.memReviews(func(r KYCReview) bool {
		return r.Status == reviewPending && r.DueAt != nil && !r.DueAt.After(now)
	}, false, limit), nil
}

func (s *memStore) KYCReviewsExpiring(_ context.Context, now time.Time, limit int) ([]KYCReview, error) {
	return s.memReviews(func(r KYCReview) bool {
		return r.Status == reviewApproved && r.ExpiresAt != nil && !r.ExpiresAt.After(now)
	}, false, limit), nil
}

func (s *memStore) DecideKYCReview(_ context.Context, id int64, d kycDecision) (*KYCReview, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if id < 1 || int(id) > len(s.kyc.reviews) {
		return nil, errNotFound
	}
	r := &s.kyc.reviews[id-1]
	if r.Status != d.From {
		out := cloneReview(*r)
		return &out, errStateChanged
	}
	now := time.Now()
	r.Status, r.Reason, r.DecidedBy, r.DecidedAt, r.DueAt = d.Status, d.Reason, d.By, &now, nil
	if d.ExpiresAt != nil {
		r.ExpiresAt = d.ExpiresAt
	}
	s.applyKYCStatus(*r)
	out := cloneReview(*r)
	return &out, nil
}

func (s *memStore) AcceptAgreement(_ context.Context, a AgreementAcceptance) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, o := range s.kyc.accepts {
		if o.UserID == a.UserID && o.Doc == a.Doc && o.Version == a.Version {
			return false, nil
		}
	}
	a.Accepted = time.Now()
	s.kyc.accepts = append(s.kyc.accepts, a)
	return true, nil
}

func (s *memStore) AgreementAcceptances(_ context.Context, userID int64) ([]AgreementAcceptance, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []AgreementAcceptance{}
	for _, a := range s.kyc.accepts {
		if a.UserID == userID {
			out = append(out, a)
		}
	}
	return out, nil
}
