package main

// KYC: the documents behind each verification step, and the review that
// decides it.
//
//   - Uploads (ID front and back, selfie, proof of address) are at most
//     10 MB, recognised by their first bytes (JPEG, PNG or PDF; never by the
//     name or the type the browser claims), sealed with AES-256-GCM under
//     DOCUMENTS_KEY and kept in the database.
//   - A document is viewed only through a short-lived, HMAC-signed link
//     (an <img> cannot carry the bearer token); every view is audited.
//   - Each submission is a review: pending, then approved, rejected (with a
//     reason the client sees) or, for an identity document past its expiry
//     date, expired. Staff decide on /admin/kyc; the demo also approves by
//     itself after KYC_AUTO_APPROVE_SECONDS (0 = staff only). The due time
//     is stored, so a restart does not lose it.
//   - Levels: 0 unverified, 1 identity, 2 address, 3 full. The full level
//     adds the economic profile, the appropriateness questionnaire and the
//     CRS/FATCA tax self-certification.

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
)

const (
	maxDocumentBytes    = 10 << 20
	maxDocumentsPerUser = 80
	documentLinkTTL     = 2 * time.Minute
	kycSweepInterval    = 5 * time.Second
	defaultKYCAutoSecs  = 20
)

// documentKinds: what each upload is for, and whether a PDF will do.
var documentKinds = map[string]struct {
	label    string
	pdfOK    bool
	required bool
}{
	docIDFront:        {"Identity document (front)", true, true},
	docIDBack:         {"Identity document (back)", true, false},
	docSelfie:         {"Selfie holding the document", false, true},
	docProofOfAddress: {"Proof of address", true, true},
	docSupport:        {"Attachment", true, false},
}

type kycService struct {
	c         *clientArea
	users     UserStore
	write     func(w http.ResponseWriter, status int, v any)
	vault     cipher.AEAD
	urlKey    []byte
	tinKey    keyring
	autoAfter time.Duration
	now       func() time.Time
}

func newKYC(c *clientArea) (*kycService, error) {
	k := &kycService{c: c, users: c.users, write: c.write, now: time.Now, autoAfter: defaultKYCAutoSecs * time.Second}
	var master keyring
	if c.sec != nil {
		master = c.sec.keys
	} else {
		master = keyring{master: randomBytes(32)}
	}
	k.urlKey, k.tinKey = master.sub("kyc-file-url"), master

	key := master.sub("documents")
	if raw := strings.TrimSpace(os.Getenv("DOCUMENTS_KEY")); raw != "" {
		decoded, err := hex.DecodeString(raw)
		if err != nil || len(decoded) < 32 {
			return nil, errors.New("DOCUMENTS_KEY must be at least 64 hex characters")
		}
		key = decoded[:32]
	} else {
		log.Printf("kyc: DOCUMENTS_KEY not set; documents are sealed with a key derived from SECURITY_KEY")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	if k.vault, err = cipher.NewGCM(block); err != nil {
		return nil, err
	}

	if raw := strings.TrimSpace(os.Getenv("KYC_AUTO_APPROVE_SECONDS")); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 0 || n > 7*24*3600 {
			return nil, errors.New("KYC_AUTO_APPROVE_SECONDS must be 0 to 604800")
		}
		k.autoAfter = time.Duration(n) * time.Second
	}
	return k, nil
}

// ── Errors ──────────────────────────────────────────────────────────────────

func (k *kycService) fail(w http.ResponseWriter, err error, what string) {
	var ae *apiError
	switch {
	case errors.As(err, &ae):
		body := map[string]any{"error": ae.msg}
		if ae.code != "" {
			body["code"] = ae.code
		}
		for key, v := range ae.extra {
			body[key] = v
		}
		k.write(w, ae.status, body)
	case errors.Is(err, errInvalidInput):
		k.write(w, http.StatusBadRequest, map[string]string{"error": strings.TrimPrefix(err.Error(), "invalid input: "), "code": "invalid_input"})
	case errors.Is(err, errNotFound):
		k.write(w, http.StatusNotFound, map[string]string{"error": "not found", "code": "not_found"})
	default:
		log.Printf("kyc: %s: %v", what, err)
		k.write(w, http.StatusInternalServerError, map[string]string{"error": "verification is unavailable right now; please try again"})
	}
}

// ── Sealing and links ───────────────────────────────────────────────────────

// The user ID and kind are bound into each sealed document, so a row moved
// to another user or kind no longer opens.
func docAAD(userID int64, kind string) []byte {
	return []byte(fmt.Sprintf("kyc-doc|%d|%s", userID, kind))
}

func (k *kycService) seal(userID int64, kind string, plain []byte) []byte {
	nonce := randomBytes(k.vault.NonceSize())
	return k.vault.Seal(nonce, nonce, plain, docAAD(userID, kind))
}

func (k *kycService) open(d *KYCDocument) ([]byte, error) {
	n := k.vault.NonceSize()
	if len(d.Sealed) < n {
		return nil, errors.New("sealed document too short")
	}
	return k.vault.Open(nil, d.Sealed[:n], d.Sealed[n:], docAAD(d.UserID, d.Kind))
}

func (k *kycService) linkSig(id, userID, exp int64) string {
	m := hmac.New(sha256.New, k.urlKey)
	fmt.Fprintf(m, "%d|%d|%d", id, userID, exp)
	return hex.EncodeToString(m.Sum(nil))
}

func (k *kycService) link(d KYCDocument) (string, time.Time) {
	exp := k.now().Add(documentLinkTTL).Truncate(time.Second)
	return fmt.Sprintf("/client-api/kyc/files/%d?exp=%d&sig=%s", d.ID, exp.Unix(), k.linkSig(d.ID, d.UserID, exp.Unix())), exp
}

// sniff names a file by its first bytes; the name and the browser's claim
// count for nothing.
func sniff(b []byte) string {
	switch {
	case bytes.HasPrefix(b, []byte{0xFF, 0xD8, 0xFF}):
		return "image/jpeg"
	case bytes.HasPrefix(b, []byte{0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A}):
		return "image/png"
	case bytes.HasPrefix(b, []byte("%PDF-")):
		return "application/pdf"
	}
	return ""
}

var unsafeName = regexp.MustCompile(`[^\pL\pN ._()-]+`)

func cleanFileName(name, contentType string) string {
	name = filepath.Base(strings.ReplaceAll(name, "\\", "/"))
	name = strings.TrimSpace(unsafeName.ReplaceAllString(name, "_"))
	name = strings.TrimFunc(name, func(r rune) bool { return r == '.' || unicode.IsSpace(r) })
	if r := []rune(name); len(r) > 80 {
		name = string(r[len(r)-80:])
	}
	if name == "" || name == "_" {
		ext := map[string]string{"image/jpeg": ".jpg", "image/png": ".png", "application/pdf": ".pdf"}[contentType]
		name = "document" + ext
	}
	return name
}

// ── DTOs ────────────────────────────────────────────────────────────────────

func documentDTO(d KYCDocument) map[string]any {
	return map[string]any{
		"id": d.ID, "kind": d.Kind, "label": documentKinds[d.Kind].label, "contentType": d.ContentType,
		"size": d.Size, "fileName": d.FileName, "createdAt": d.Created,
	}
}

func reviewDTO(r *KYCReview, docs map[int64]KYCDocument) map[string]any {
	if r == nil {
		return nil
	}
	list := []map[string]any{}
	for _, id := range r.Documents {
		if d, ok := docs[id]; ok {
			list = append(list, documentDTO(d))
		}
	}
	out := map[string]any{
		"id": r.ID, "status": r.Status, "reason": r.Reason, "submittedAt": r.Created,
		"decidedAt": r.DecidedAt, "dueAt": r.DueAt, "expiresAt": r.ExpiresAt, "documents": list,
	}
	if r.Step == stepSuitability {
		out["appropriate"] = r.Data["appropriate"]
		out["taxResidence"] = r.Data["taxResidence"]
		if last4, _ := r.Data["tinLast4"].(string); last4 != "" {
			out["tin"] = "•••• " + last4
		}
	}
	return out
}

// latestReviews: the newest review of each step.
func latestReviews(reviews []KYCReview) map[string]*KYCReview {
	out := map[string]*KYCReview{}
	for i := range reviews {
		r := &reviews[i]
		if cur, ok := out[r.Step]; !ok || r.ID > cur.ID {
			out[r.Step] = r
		}
	}
	return out
}

// ── Client routes ───────────────────────────────────────────────────────────

func (k *kycService) mount(mux *http.ServeMux) {
	authed := func(h func(http.ResponseWriter, *http.Request, *User)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			u, ok := k.c.auth(w, r)
			if !ok {
				return
			}
			h(w, r, u)
		}
	}
	mux.HandleFunc("POST /client-api/kyc/documents", authed(k.upload))
	mux.HandleFunc("GET /client-api/kyc/documents", authed(k.documents))
	mux.HandleFunc("POST /client-api/kyc/documents/{id}/link", authed(k.documentLink))
	mux.HandleFunc("GET /client-api/kyc/files/{id}", k.file)
	mux.HandleFunc("POST /client-api/verification/identity", authed(k.submitIdentity))
	mux.HandleFunc("POST /client-api/verification/address", authed(k.submitAddress))
	mux.HandleFunc("POST /client-api/verification/suitability", authed(k.submitSuitability))
	k.mountAgreements(mux)
	k.mountStatements(mux)
}

func (k *kycService) upload(w http.ResponseWriter, r *http.Request, u *User) {
	if k.c.sec.lockedDemo(w, u) {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxDocumentBytes+256<<10)
	mr, err := r.MultipartReader()
	if err != nil {
		k.fail(w, refuse(http.StatusBadRequest, "invalid_upload", "Send the file as multipart/form-data."), "upload")
		return
	}
	var kind, name string
	var data []byte
	tooBig := false
	for {
		part, err := mr.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			var mbe *http.MaxBytesError
			if errors.As(err, &mbe) {
				tooBig = true
				break
			}
			k.fail(w, refuse(http.StatusBadRequest, "invalid_upload", "The upload could not be read."), "upload")
			return
		}
		switch part.FormName() {
		case "kind":
			b, _ := io.ReadAll(io.LimitReader(part, 64))
			kind = strings.TrimSpace(string(b))
		case "file":
			name = part.FileName()
			data, err = io.ReadAll(io.LimitReader(part, maxDocumentBytes+1))
			var mbe *http.MaxBytesError
			if errors.As(err, &mbe) || len(data) > maxDocumentBytes {
				tooBig = true
			} else if err != nil {
				k.fail(w, refuse(http.StatusBadRequest, "invalid_upload", "The upload could not be read."), "upload")
				return
			}
		}
		part.Close()
		if tooBig {
			break
		}
	}
	if tooBig {
		k.fail(w, refuse(http.StatusRequestEntityTooLarge, "file_too_large", "The file is larger than 10 MB."), "upload")
		return
	}
	spec, ok := documentKinds[kind]
	if !ok {
		k.fail(w, refuse(http.StatusBadRequest, "invalid_kind", "Say which document this is."), "upload")
		return
	}
	if len(data) == 0 {
		k.fail(w, refuse(http.StatusBadRequest, "empty_file", "Choose a file to upload."), "upload")
		return
	}
	ctype := sniff(data)
	if ctype == "" || (ctype == "application/pdf" && !spec.pdfOK) {
		msg := "Upload a JPEG, PNG or PDF file."
		if !spec.pdfOK {
			msg = "Upload a photo (JPEG or PNG)."
		}
		k.fail(w, refuse(http.StatusUnsupportedMediaType, "unsupported_file", msg), "upload")
		return
	}
	existing, err := k.users.KYCDocuments(r.Context(), u.ID)
	if err != nil {
		k.fail(w, err, "upload")
		return
	}
	if len(existing) >= maxDocumentsPerUser {
		k.fail(w, refuse(http.StatusConflict, "too_many_documents", "You have uploaded the most documents allowed. Contact support if you need to send more."), "upload")
		return
	}
	sum := sha256.Sum256(data)
	doc, err := k.users.AddKYCDocument(r.Context(), KYCDocument{
		UserID: u.ID, Kind: kind, ContentType: ctype, Size: len(data), SHA256: hex.EncodeToString(sum[:]),
		FileName: cleanFileName(name, ctype), Sealed: k.seal(u.ID, kind, data),
	})
	if err != nil {
		k.fail(w, err, "upload")
		return
	}
	k.c.audit(r, u.ID, "document_uploaded", map[string]any{"document": doc.ID, "kind": kind})
	k.write(w, http.StatusCreated, documentDTO(*doc))
}

func (k *kycService) documents(w http.ResponseWriter, r *http.Request, u *User) {
	docs, err := k.users.KYCDocuments(r.Context(), u.ID)
	if err != nil {
		k.fail(w, err, "documents")
		return
	}
	reviews, err := k.users.KYCReviews(r.Context(), u.ID)
	if err != nil {
		k.fail(w, err, "documents")
		return
	}
	// Each document with the state of the review it went into, if any.
	usedIn := map[int64]*KYCReview{}
	for i := range reviews {
		for _, id := range reviews[i].Documents {
			if _, seen := usedIn[id]; !seen {
				usedIn[id] = &reviews[i]
			}
		}
	}
	out := make([]map[string]any, 0, len(docs))
	for _, d := range docs {
		if d.Kind == docSupport {
			continue // shown with the support request it was sent with
		}
		row := documentDTO(d)
		if rv := usedIn[d.ID]; rv != nil {
			row["review"] = map[string]any{"id": rv.ID, "step": rv.Step, "status": rv.Status, "reason": rv.Reason}
		}
		out = append(out, row)
	}
	k.write(w, http.StatusOK, out)
}

func (k *kycService) ownDocument(r *http.Request, u *User, id int64) (*KYCDocument, error) {
	d, err := k.users.KYCDocumentByID(r.Context(), id)
	if err != nil {
		return nil, err
	}
	if d.UserID != u.ID {
		return nil, errNotFound
	}
	return d, nil
}

func (k *kycService) documentLink(w http.ResponseWriter, r *http.Request, u *User) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		k.fail(w, errNotFound, "link")
		return
	}
	d, err := k.ownDocument(r, u, id)
	if err != nil {
		k.fail(w, err, "link")
		return
	}
	url, exp := k.link(*d)
	k.write(w, http.StatusOK, map[string]any{"url": url, "expiresAt": exp, "contentType": d.ContentType, "fileName": d.FileName})
}

// file serves a document through its signed link. Anything wrong with the
// link is a plain 404: nothing says whether the document exists.
func (k *kycService) file(w http.ResponseWriter, r *http.Request) {
	notFound := func() { k.write(w, http.StatusNotFound, map[string]string{"error": "not found"}) }
	id, err1 := strconv.ParseInt(r.PathValue("id"), 10, 64)
	exp, err2 := strconv.ParseInt(r.URL.Query().Get("exp"), 10, 64)
	sig := r.URL.Query().Get("sig")
	if err1 != nil || err2 != nil || sig == "" || k.now().Unix() > exp || exp > k.now().Add(documentLinkTTL+time.Minute).Unix() {
		notFound()
		return
	}
	d, err := k.users.KYCDocumentByID(r.Context(), id)
	if err != nil || !hmac.Equal([]byte(sig), []byte(k.linkSig(d.ID, d.UserID, exp))) {
		notFound()
		return
	}
	k.serve(w, r, d, "client")
}

func (k *kycService) serve(w http.ResponseWriter, r *http.Request, d *KYCDocument, viewer string) {
	plain, err := k.open(d)
	if err != nil {
		log.Printf("kyc: document %d does not open: %v", d.ID, err)
		k.write(w, http.StatusInternalServerError, map[string]string{"error": "the document could not be opened"})
		return
	}
	k.c.audit(r, d.UserID, "document_viewed", map[string]any{"document": d.ID, "kind": d.Kind, "by": viewer})
	disposition := "inline"
	if d.ContentType == "application/pdf" {
		disposition = "attachment" // a PDF viewer is not run from this origin
	}
	h := w.Header()
	h.Set("Content-Type", d.ContentType)
	h.Set("Content-Length", strconv.Itoa(len(plain)))
	h.Set("Content-Disposition", mime.FormatMediaType(disposition, map[string]string{"filename": d.FileName}))
	h.Set("Cache-Control", "private, no-store")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", "default-src 'none'; img-src 'self'; sandbox")
	h.Set("Cross-Origin-Resource-Policy", "same-origin")
	h.Set("Referrer-Policy", "no-referrer")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(plain)
}

// attach checks the documents a submission names: each must be the
// client's own and of the kind its slot asks for.
func (k *kycService) attach(r *http.Request, u *User, slots map[string]int64) ([]int64, error) {
	var ids []int64
	for _, kind := range []string{docIDFront, docIDBack, docSelfie, docProofOfAddress} {
		id, named := slots[kind]
		if !named {
			continue
		}
		if id == 0 {
			if documentKinds[kind].required {
				return nil, refuse(http.StatusBadRequest, "document_missing", "Upload the "+strings.ToLower(documentKinds[kind].label)+".")
			}
			continue
		}
		d, err := k.ownDocument(r, u, id)
		if errors.Is(err, errNotFound) || (err == nil && d.Kind != kind) {
			return nil, refuse(http.StatusBadRequest, "document_invalid", "Upload the "+strings.ToLower(documentKinds[kind].label)+" again.")
		}
		if err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, nil
}

func (k *kycService) due() *time.Time {
	if k.autoAfter <= 0 {
		return nil
	}
	t := k.now().Add(k.autoAfter).UTC()
	return &t
}

func (k *kycService) submitted(w http.ResponseWriter, r *http.Request, u *User, rv KYCReview, event string, detail map[string]any) {
	if _, err := k.users.SubmitKYCReview(r.Context(), rv); err != nil {
		if errors.Is(err, errStateChanged) {
			err = refuse(http.StatusConflict, "review_pending", "This step is already being reviewed.")
		}
		k.fail(w, err, "submit")
		return
	}
	k.c.audit(r, u.ID, event, detail)
	fresh, ok := k.users.UserByID(r.Context(), u.ID)
	if !ok {
		k.fail(w, errNotFound, "submit")
		return
	}
	k.c.writeVerification(w, r, fresh)
}

var isoDate = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)

func (k *kycService) submitIdentity(w http.ResponseWriter, r *http.Request, u *User) {
	var req struct {
		DocumentType   string `json:"documentType"`
		DocumentNumber string `json:"documentNumber"`
		DateOfBirth    string `json:"dateOfBirth"`
		ExpiryDate     string `json:"expiryDate"`
		Documents      struct {
			Front  int64 `json:"front"`
			Back   int64 `json:"back"`
			Selfie int64 `json:"selfie"`
		} `json:"documents"`
	}
	if !decode(w, r, &req) {
		return
	}
	switch {
	case !profileComplete(u):
		k.fail(w, refuse(http.StatusConflict, "profile_incomplete", "Complete your profile first."), "identity")
		return
	case u.KYCStatus == kycVerified:
		k.fail(w, refuse(http.StatusConflict, "already_verified", "Your identity is already verified."), "identity")
		return
	}
	docType, docNumber, dob, err := normalizeIdentity(req.DocumentType, req.DocumentNumber, req.DateOfBirth)
	if err != nil {
		k.fail(w, err, "identity")
		return
	}
	expiry, err := time.Parse("2006-01-02", strings.TrimSpace(req.ExpiryDate))
	today := k.now().UTC().Truncate(24 * time.Hour)
	switch {
	case !isoDate.MatchString(strings.TrimSpace(req.ExpiryDate)) || err != nil:
		k.fail(w, fmt.Errorf("%w: expiry date must be YYYY-MM-DD", errInvalidInput), "identity")
		return
	case !expiry.After(today):
		k.fail(w, refuse(http.StatusBadRequest, "document_expired", "This document has expired. Use one that is still valid."), "identity")
		return
	case expiry.After(today.AddDate(20, 0, 0)):
		k.fail(w, fmt.Errorf("%w: expiry date", errInvalidInput), "identity")
		return
	}
	back := req.Documents.Back
	slots := map[string]int64{docIDFront: req.Documents.Front, docSelfie: req.Documents.Selfie, docIDBack: back}
	if docType != "passport" && back == 0 {
		k.fail(w, refuse(http.StatusBadRequest, "document_missing", "Upload the back of the document too."), "identity")
		return
	}
	ids, err := k.attach(r, u, slots)
	if err != nil {
		k.fail(w, err, "identity")
		return
	}
	k.submitted(w, r, u, KYCReview{
		UserID: u.ID, Step: stepIdentity, Status: reviewPending, Documents: ids, DueAt: k.due(),
		Data: map[string]any{"documentType": docType, "documentNumber": docNumber, "dateOfBirth": dob, "expiryDate": expiry.Format("2006-01-02")},
	}, "identity_submitted", map[string]any{"documentType": docType})
}

func (k *kycService) submitAddress(w http.ResponseWriter, r *http.Request, u *User) {
	var req struct {
		Address    string `json:"address"`
		City       string `json:"city"`
		PostalCode string `json:"postalCode"`
		Country    string `json:"country"`
		Documents  struct {
			Proof int64 `json:"proof"`
		} `json:"documents"`
	}
	if !decode(w, r, &req) {
		return
	}
	switch {
	case u.KYCStatus != kycVerified:
		k.fail(w, refuse(http.StatusConflict, "identity_first", "Verify your identity first."), "address")
		return
	case u.AddressStatus == kycVerified:
		k.fail(w, refuse(http.StatusConflict, "already_verified", "Your address is already verified."), "address")
		return
	}
	address, city, postal, country, err := normalizeAddress(req.Address, req.City, req.PostalCode, req.Country)
	if err != nil {
		k.fail(w, err, "address")
		return
	}
	ids, err := k.attach(r, u, map[string]int64{docProofOfAddress: req.Documents.Proof})
	if err != nil {
		k.fail(w, err, "address")
		return
	}
	k.submitted(w, r, u, KYCReview{
		UserID: u.ID, Step: stepAddress, Status: reviewPending, Documents: ids, DueAt: k.due(),
		Data: map[string]any{"address": address, "city": city, "postalCode": postal, "country": country},
	}, "address_submitted", nil)
}

// ── Staff and the demo's own review ─────────────────────────────────────────

// decide applies a decision and tells the client. An identity approval
// carries the document's expiry date, after which the sweep expires it.
func (k *kycService) decide(ctx context.Context, rv *KYCReview, status, reason, by string) (*KYCReview, error) {
	d := kycDecision{From: rv.Status, Status: status, Reason: reason, By: by}
	if status == reviewApproved && rv.Step == stepIdentity {
		if s, _ := rv.Data["expiryDate"].(string); s != "" {
			if t, err := time.Parse("2006-01-02", s); err == nil {
				end := t.Add(24 * time.Hour)
				d.ExpiresAt = &end
			}
		}
	}
	out, err := k.users.DecideKYCReview(ctx, rv.ID, d)
	if err != nil {
		return out, err
	}
	u, ok := k.users.UserByID(ctx, out.UserID)
	if !ok {
		return out, nil
	}
	if k.c.sec != nil {
		title, body := decisionText(out)
		k.c.sec.notifyPhrase(ctx, u, "account", title, body, "/verification")
		k.c.sec.audit(nil, u.ID, "kyc_"+status, map[string]any{"step": out.Step, "review": out.ID, "by": by})
	}
	return out, nil
}

func decisionText(rv *KYCReview) (phrase, phrase) {
	switch rv.Status {
	case reviewApproved:
		if rv.Step == stepIdentity {
			return say("Identity verified"), say("Your identity document was approved. Deposits up to 20,000 USD are unlocked.")
		}
		return say("Address verified"), say("Your proof of address was approved. Deposit limits are lifted.")
	case reviewRejected:
		title := map[string]phrase{
			stepIdentity: say("Your identity document was not accepted"),
			stepAddress:  say("Your proof of address was not accepted"),
		}[rv.Step]
		if title.Template == "" {
			title = say("Your {document} was not accepted", "document", "") // a step without a document
		}
		return title, say("{reason} Upload a new one on the Verification page.", "reason", rv.Reason)
	case reviewExpired:
		return say("Your identity document has expired"), say("Upload a document that is still valid to keep your verification.")
	}
	return say("Verification updated"), phrase{}
}

func (k *kycService) run(ctx context.Context) {
	t := time.NewTicker(kycSweepInterval)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			k.sweep(ctx)
		}
	}
}

// sweep approves reviews whose automatic approval is due and expires
// identity documents past their expiry date.
func (k *kycService) sweep(ctx context.Context) {
	now := k.now()
	if k.autoAfter > 0 {
		due, err := k.users.KYCReviewsDue(ctx, now, 50)
		if err != nil {
			log.Printf("kyc: sweep: %v", err)
		}
		for i := range due {
			if _, err := k.decide(ctx, &due[i], reviewApproved, "", "automatic"); err != nil && !errors.Is(err, errStateChanged) {
				log.Printf("kyc: auto-approve review %d: %v", due[i].ID, err)
			}
		}
	}
	expiring, err := k.users.KYCReviewsExpiring(ctx, now, 50)
	if err != nil {
		log.Printf("kyc: sweep: %v", err)
	}
	for i := range expiring {
		if _, err := k.decide(ctx, &expiring[i], reviewExpired, "The document's expiry date has passed.", "automatic"); err != nil && !errors.Is(err, errStateChanged) {
			log.Printf("kyc: expire review %d: %v", expiring[i].ID, err)
		}
	}
}

func (k *kycService) mountAdmin(mux *http.ServeMux, adminOnly func(http.HandlerFunc) http.HandlerFunc) {
	// GET /admin/kyc/reviews?status=pending — the queue, oldest first.
	mux.HandleFunc("GET /admin/kyc/reviews", adminOnly(func(w http.ResponseWriter, r *http.Request) {
		status := r.URL.Query().Get("status")
		if status == "" {
			status = reviewPending
		}
		reviews, err := k.users.KYCReviewsByStatus(r.Context(), status, 200)
		if err != nil {
			k.fail(w, err, "admin reviews")
			return
		}
		out := make([]map[string]any, 0, len(reviews))
		for i := range reviews {
			rv := &reviews[i]
			row := map[string]any{"id": rv.ID, "userId": rv.UserID, "step": rv.Step, "status": rv.Status, "submittedAt": rv.Created,
				"dueAt": rv.DueAt, "documents": rv.Documents, "data": rv.Data}
			delete(rv.Data, "tinSealed")
			if u, ok := k.users.UserByID(r.Context(), rv.UserID); ok {
				row["email"], row["name"] = u.Email, u.Name
			}
			out = append(out, row)
		}
		k.write(w, http.StatusOK, out)
	}))
	// POST /admin/kyc/reviews/{id}/approve | reject {"reason": "..."}
	mux.HandleFunc("POST /admin/kyc/reviews/{id}/{action}", adminOnly(func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
		if err != nil {
			k.fail(w, errNotFound, "admin decide")
			return
		}
		var req struct {
			Reason string `json:"reason"`
		}
		if r.ContentLength > 0 && !decode(w, r, &req) {
			return
		}
		rv, err := k.users.KYCReviewByID(r.Context(), id)
		if err != nil {
			k.fail(w, err, "admin decide")
			return
		}
		status := map[string]string{"approve": reviewApproved, "reject": reviewRejected}[r.PathValue("action")]
		reason := strings.TrimSpace(req.Reason)
		switch {
		case status == "":
			k.fail(w, errNotFound, "admin decide")
			return
		case rv.Status != reviewPending:
			k.fail(w, refuse(http.StatusConflict, "not_pending", "This review was already decided."), "admin decide")
			return
		case status == reviewRejected && (reason == "" || len(reason) > 300):
			k.fail(w, refuse(http.StatusBadRequest, "reason_required", "Say why, in up to 300 characters: the client sees it."), "admin decide")
			return
		}
		out, err := k.decide(r.Context(), rv, status, reason, "staff")
		if errors.Is(err, errStateChanged) {
			err = refuse(http.StatusConflict, "not_pending", "This review was already decided.")
		}
		if err != nil {
			k.fail(w, err, "admin decide")
			return
		}
		k.write(w, http.StatusOK, map[string]any{"id": out.ID, "status": out.Status, "reason": out.Reason, "expiresAt": out.ExpiresAt})
	}))
	// GET /admin/kyc/documents/{id} — the file itself, for the reviewer.
	mux.HandleFunc("GET /admin/kyc/documents/{id}", adminOnly(func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
		if err != nil {
			k.fail(w, errNotFound, "admin document")
			return
		}
		d, err := k.users.KYCDocumentByID(r.Context(), id)
		if err != nil {
			k.fail(w, err, "admin document")
			return
		}
		k.serve(w, r, d, "staff")
	}))
}
