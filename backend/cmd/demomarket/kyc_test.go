package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

var (
	jpegFile = append([]byte{0xFF, 0xD8, 0xFF, 0xE0}, bytes.Repeat([]byte("j"), 2000)...)
	pngFile  = append([]byte{0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A}, bytes.Repeat([]byte("p"), 500)...)
	pdfFile  = []byte("%PDF-1.7\n" + strings.Repeat("x", 300))
)

// upload sends one file the way the browser does.
func (e *secEnv) upload(tok, kind, name string, data []byte) (int, map[string]any) {
	e.t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	_ = mw.WriteField("kind", kind)
	fw, _ := mw.CreateFormFile("file", name)
	_, _ = fw.Write(data)
	_ = mw.Close()
	r := httptest.NewRequest(http.MethodPost, "/client-api/kyc/documents", &buf)
	r.Header.Set("Content-Type", mw.FormDataContentType())
	r.Header.Set("Authorization", "Bearer "+tok)
	w := httptest.NewRecorder()
	e.mux.ServeHTTP(w, r)
	var out map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &out)
	return w.Code, out
}

func (e *secEnv) uploaded(tok, kind string, data []byte) float64 {
	e.t.Helper()
	code, doc := e.upload(tok, kind, kind+".bin", data)
	if code != http.StatusCreated {
		e.t.Fatalf("upload %s = %d %v", kind, code, doc)
	}
	return doc["id"].(float64)
}

// newClient registers someone with a complete profile and signs them in.
func (e *secEnv) newClient(email string) (int64, string) {
	e.t.Helper()
	u, err := e.users.Register(t0, email, "a-long-test-password", Profile{Name: "Kim Tester", Phone: "+44 20 7946 0958", Country: "GB", City: "London"})
	if err != nil {
		e.t.Fatal(err)
	}
	return u.ID, e.login(email, "a-long-test-password", "dev-"+email)
}

func (e *secEnv) get(path string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(http.MethodGet, path, nil)
	w := httptest.NewRecorder()
	e.mux.ServeHTTP(w, r)
	return w
}

func step(v map[string]any, id string) map[string]any {
	ver, _ := v["verification"].(map[string]any)
	steps, _ := ver["steps"].([]any)
	for _, s := range steps {
		if m := s.(map[string]any); m["id"] == id {
			return m
		}
	}
	return nil
}

func validExpiry() string { return time.Now().AddDate(3, 0, 0).Format("2006-01-02") }

// verifyToAddress takes a client through identity and address, with
// staff approving each.
func (e *secEnv) verifyToAddress(tok string) {
	e.t.Helper()
	front, selfie, proof := e.uploaded(tok, docIDFront, jpegFile), e.uploaded(tok, docSelfie, pngFile), e.uploaded(tok, docProofOfAddress, pdfFile)
	for _, sub := range []struct {
		path string
		body map[string]any
	}{
		{"/client-api/verification/identity", map[string]any{"documentType": "passport", "documentNumber": "P1234567", "dateOfBirth": "1990-04-02",
			"expiryDate": validExpiry(), "documents": map[string]any{"front": front, "selfie": selfie}}},
		{"/client-api/verification/address", map[string]any{"address": "1 Test Street", "city": "London", "postalCode": "SW1A 1AA", "country": "GB",
			"documents": map[string]any{"proof": proof}}},
	} {
		code, v := e.do("POST", sub.path, call{token: tok}, sub.body)
		if code != http.StatusOK {
			e.t.Fatalf("%s = %d %v", sub.path, code, v)
		}
		id := step(v, map[string]string{"/client-api/verification/identity": "identity", "/client-api/verification/address": "address"}[sub.path])["review"].(map[string]any)["id"]
		if code, out := e.do("POST", fmt.Sprintf("/admin/kyc/reviews/%v/approve", id), call{token: adminTestToken}, nil); code != http.StatusOK {
			e.t.Fatalf("approve = %d %v", code, out)
		}
	}
}

func TestKYCUploadsAreCheckedSealedAndPrivate(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		id, tok := e.newClient("kyc-up@example.com")
		_, otherTok := e.newClient("kyc-other@example.com")

		for _, bad := range []struct {
			kind string
			data []byte
			code int
			want string
		}{
			{docIDFront, []byte("just some text, not a photo"), http.StatusUnsupportedMediaType, "unsupported_file"},
			{docSelfie, pdfFile, http.StatusUnsupportedMediaType, "unsupported_file"},
			{"tax_return", jpegFile, http.StatusBadRequest, "invalid_kind"},
			{docIDFront, append(append([]byte{}, jpegFile[:4]...), make([]byte, maxDocumentBytes)...), http.StatusRequestEntityTooLarge, "file_too_large"},
		} {
			if code, out := e.upload(tok, bad.kind, "x.jpg", bad.data); code != bad.code || out["code"] != bad.want {
				t.Fatalf("upload %s = %d %v, want %d %s", bad.kind, code, out, bad.code, bad.want)
			}
		}

		code, doc := e.upload(tok, docIDFront, "../../etc/My Passport.JPG", jpegFile)
		if code != http.StatusCreated || doc["contentType"] != "image/jpeg" || doc["fileName"] != "My Passport.JPG" {
			t.Fatalf("upload = %d %v", code, doc)
		}
		docID := int64(doc["id"].(float64))

		// Sealed at rest, bound to its owner.
		stored, err := e.users.KYCDocumentByID(t0, docID)
		if err != nil || bytes.Contains(stored.Sealed, jpegFile[4:200]) {
			t.Fatal("the document is stored in the clear")
		}
		if plain, err := e.kyc.open(stored); err != nil || !bytes.Equal(plain, jpegFile) {
			t.Fatalf("does not open: %v", err)
		}
		moved := *stored
		moved.UserID = id + 1
		if _, err := e.kyc.open(&moved); err == nil {
			t.Fatal("a document moved to another user must not open")
		}

		// Seen only through a signed, short-lived link; each view audited.
		if code, _ := e.do("POST", fmt.Sprintf("/client-api/kyc/documents/%d/link", docID), call{token: otherTok}, nil); code != http.StatusNotFound {
			t.Fatal("another client cannot link to it")
		}
		code, link := e.do("POST", fmt.Sprintf("/client-api/kyc/documents/%d/link", docID), call{token: tok}, nil)
		if code != http.StatusOK {
			t.Fatalf("link = %d %v", code, link)
		}
		url := link["url"].(string)
		w := e.get(url)
		if w.Code != http.StatusOK || !bytes.Equal(w.Body.Bytes(), jpegFile) || w.Header().Get("Content-Type") != "image/jpeg" ||
			w.Header().Get("X-Content-Type-Options") != "nosniff" || !strings.Contains(w.Header().Get("Cache-Control"), "no-store") {
			t.Fatalf("view = %d %v", w.Code, w.Header())
		}
		if w := e.get(strings.Replace(url, "sig=", "sig=0", 1)); w.Code != http.StatusNotFound {
			t.Fatal("a tampered link must fail")
		}
		if w := e.get(strings.Replace(url, fmt.Sprintf("/files/%d?", docID), fmt.Sprintf("/files/%d?", docID+1), 1)); w.Code != http.StatusNotFound {
			t.Fatal("a link opens only its own document")
		}
		e.kyc.now = func() time.Time { return time.Now().Add(3 * time.Minute) }
		if w := e.get(url); w.Code != http.StatusNotFound {
			t.Fatal("an expired link must fail")
		}
		e.kyc.now = time.Now
		events, _ := e.users.AuditEvents(t0, id, 50)
		viewed := 0
		for _, ev := range events {
			if ev.Kind == "document_viewed" {
				viewed++
			}
		}
		if viewed != 1 {
			t.Fatalf("views audited = %d", viewed)
		}

		if docs := e.list("GET", "/client-api/kyc/documents", call{token: otherTok}); len(docs) != 0 {
			t.Fatal("documents leaked across clients")
		}
		if docs := e.list("GET", "/client-api/kyc/documents", call{token: tok}); len(docs) != 1 || docs[0]["kind"] != docIDFront {
			t.Fatalf("own documents = %v", docs)
		}
	})
}

func TestVerificationReviewsAreDecidedAndExpire(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		e.admin()
		id, tok := e.newClient("kyc-review@example.com")
		_, otherTok := e.newClient("kyc-review-other@example.com")
		front, selfie := e.uploaded(tok, docIDFront, jpegFile), e.uploaded(tok, docSelfie, pngFile)
		strangers := e.uploaded(otherTok, docSelfie, pngFile)
		identity := func(over map[string]any) (int, map[string]any) {
			body := map[string]any{"documentType": "passport", "documentNumber": "P1234567", "dateOfBirth": "1990-04-02",
				"expiryDate": validExpiry(), "documents": map[string]any{"front": front, "selfie": selfie}}
			for k, v := range over {
				body[k] = v
			}
			return e.do("POST", "/client-api/verification/identity", call{token: tok}, body)
		}

		for _, bad := range []struct {
			over map[string]any
			code string
		}{
			{map[string]any{"documents": map[string]any{"front": front}}, "document_missing"},
			{map[string]any{"documentType": "id_card"}, "document_missing"},
			{map[string]any{"documents": map[string]any{"front": front, "selfie": strangers}}, "document_invalid"},
			{map[string]any{"documents": map[string]any{"front": selfie, "selfie": selfie}}, "document_invalid"},
			{map[string]any{"expiryDate": time.Now().AddDate(0, 0, -1).Format("2006-01-02")}, "document_expired"},
		} {
			if code, out := identity(bad.over); code != http.StatusBadRequest || out["code"] != bad.code {
				t.Fatalf("identity %v = %d %v, want %s", bad.over, code, out, bad.code)
			}
		}

		code, v := identity(nil)
		review := step(v, "identity")["review"].(map[string]any)
		if code != http.StatusOK || step(v, "identity")["status"] != kycPending || review["status"] != reviewPending || review["dueAt"] == nil || len(review["documents"].([]any)) != 2 {
			t.Fatalf("submitted = %d %v", code, step(v, "identity"))
		}
		// While it is checked, the step shows what was sent, masked.
		if sent := step(v, "identity")["submitted"].(map[string]any); sent["documentType"] != "passport" ||
			sent["dateOfBirth"] != "1990-04-02" || sent["documentNumber"] == "P1234567" || sent["documentNumber"] == "" {
			t.Fatalf("pending identity shows %v", sent)
		}
		if code, out := identity(nil); code != http.StatusConflict || out["code"] != "review_pending" {
			t.Fatalf("again = %d %v", code, out)
		}

		// The demo's review is stored with its due time: not before it.
		e.kyc.sweep(t0)
		if u, _ := e.users.UserByID(t0, id); u.KYCStatus != kycPending {
			t.Fatal("approved before it was due")
		}
		e.kyc.now = func() time.Time { return time.Now().Add(time.Minute) }
		e.kyc.sweep(t0)
		e.kyc.now = time.Now
		u, _ := e.users.UserByID(t0, id)
		if u.KYCStatus != kycVerified || u.IdentityDocNumber != "P1234567" || verificationLevel(u) != kycLevelIdentity {
			t.Fatalf("after review: %+v", u)
		}
		notes, _ := e.users.Notifications(t0, id, 10)
		if len(notes) == 0 || notes[0].Title != "Identity verified" {
			t.Fatalf("notifications = %+v", notes)
		}

		// Address: staff reject with a reason the client sees, then approve.
		proof := e.uploaded(tok, docProofOfAddress, pdfFile)
		addr := map[string]any{"address": "1 Test Street", "city": "London", "postalCode": "SW1A 1AA", "country": "GB", "documents": map[string]any{"proof": proof}}
		if code, out := e.do("POST", "/client-api/verification/address", call{token: tok}, map[string]any{"address": "1 Test Street", "city": "London", "postalCode": "SW1A 1AA", "country": "GB"}); code != http.StatusBadRequest || out["code"] != "document_missing" {
			t.Fatalf("no proof = %d %v", code, out)
		}
		_, v = e.do("POST", "/client-api/verification/address", call{token: tok}, addr)
		rid := step(v, "address")["review"].(map[string]any)["id"]
		if sent := step(v, "address")["submitted"].(map[string]any); sent["postalCode"] != "SW1A 1AA" || sent["address"] != "1 Test Street" {
			t.Fatalf("pending address shows %v", sent)
		}
		if code, _ := e.do("POST", fmt.Sprintf("/admin/kyc/reviews/%v/reject", rid), call{token: adminTestToken}, map[string]any{}); code != http.StatusBadRequest {
			t.Fatal("a rejection needs a reason")
		}
		if code, _ := e.do("POST", fmt.Sprintf("/admin/kyc/reviews/%v/reject", rid), call{token: tok}, map[string]any{"reason": "x"}); code != http.StatusNotFound {
			t.Fatal("a client cannot decide reviews")
		}
		if code, out := e.do("POST", fmt.Sprintf("/admin/kyc/reviews/%v/reject", rid), call{token: adminTestToken}, map[string]any{"reason": "The document is older than three months."}); code != http.StatusOK || out["status"] != reviewRejected {
			t.Fatalf("reject = %d %v", code, out)
		}
		_, v = e.do("GET", "/client-api/verification", call{token: tok}, nil)
		if r := step(v, "address")["review"].(map[string]any); step(v, "address")["status"] != kycUnverified || r["reason"] != "The document is older than three months." {
			t.Fatalf("after rejection: %v", step(v, "address"))
		}
		_, v = e.do("POST", "/client-api/verification/address", call{token: tok}, addr)
		rid = step(v, "address")["review"].(map[string]any)["id"]
		if code, _ := e.do("POST", fmt.Sprintf("/admin/kyc/reviews/%v/approve", rid), call{token: adminTestToken}, nil); code != http.StatusOK {
			t.Fatal("approve")
		}
		if code, _ := e.do("POST", fmt.Sprintf("/admin/kyc/reviews/%v/approve", rid), call{token: adminTestToken}, nil); code != http.StatusConflict {
			t.Fatal("a review is decided once")
		}
		u, _ = e.users.UserByID(t0, id)
		if u.AddressStatus != kycVerified || u.PostalCode != "SW1A 1AA" || verificationLevel(u) != kycLevelAddress {
			t.Fatalf("after address: %+v", u)
		}

		// The identity document runs out: the level drops until a new one.
		e.kyc.now = func() time.Time { return time.Now().AddDate(3, 0, 2) }
		e.kyc.sweep(t0)
		e.kyc.now = time.Now
		u, _ = e.users.UserByID(t0, id)
		if u.KYCStatus != kycUnverified || verificationLevel(u) != kycLevelNone {
			t.Fatalf("after expiry: %+v", u)
		}
		_, v = e.do("GET", "/client-api/verification", call{token: tok}, nil)
		if step(v, "identity")["review"].(map[string]any)["status"] != reviewExpired {
			t.Fatalf("expired review = %v", step(v, "identity"))
		}
	})
}

func TestSuitabilityQuestionnaire(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		e.admin()
		id, tok := e.newClient("kyc-suit@example.com")
		profile := map[string]any{"employment": "employed", "annualIncome": "25k_100k", "netWorth": "under_25k", "sourceOfFunds": "salary",
			"expectedDeposit": "under_5k", "experience": "none", "tradeCount": "none"}
		wrong := map[string]any{"leverage": "1", "stopOut": "nothing", "loss": "no"}
		body := func(over map[string]any) map[string]any {
			b := map[string]any{"profile": profile, "answers": wrong, "taxResidence": "US", "tin": "123-45-6789", "usPerson": true, "declaration": true}
			for k, v := range over {
				b[k] = v
			}
			return b
		}
		submit := func(over map[string]any) (int, map[string]any) {
			return e.do("POST", "/client-api/verification/suitability", call{token: tok}, body(over))
		}
		if code, out := submit(nil); code != http.StatusConflict || out["code"] != "address_first" {
			t.Fatalf("before address = %d %v", code, out)
		}
		e.verifyToAddress(tok)

		for _, bad := range []map[string]any{
			{"profile": map[string]any{"employment": "astronaut"}},
			{"tin": "", "usPerson": false},
			{"tin": "12345", "usPerson": true},
			{"declaration": false},
			{"taxResidence": "Narnia"},
		} {
			if code, out := submit(bad); code != http.StatusBadRequest {
				t.Fatalf("%v = %d %v", bad, code, out)
			}
		}
		code, out := submit(nil)
		if code != http.StatusConflict || out["code"] != "risk_ack_required" || out["score"] != 0.0 {
			t.Fatalf("not appropriate = %d %v", code, out)
		}
		code, v := submit(map[string]any{"acceptRisk": true})
		if code != http.StatusOK {
			t.Fatalf("with acknowledgement = %d %v", code, v)
		}
		review := step(v, "suitability")["review"].(map[string]any)
		if step(v, "suitability")["status"] != kycVerified || review["appropriate"] != false || review["tin"] != "•••• 6789" {
			t.Fatalf("suitability = %v", step(v, "suitability"))
		}
		if ver := v["verification"].(map[string]any); ver["level"] != 3.0 || ver["fullyVerified"] != true {
			t.Fatalf("level = %v", ver["level"])
		}
		reviews, _ := e.users.KYCReviews(t0, id)
		raw, _ := json.Marshal(reviews[0].Data)
		if strings.Contains(string(raw), "123-45-6789") || strings.Contains(string(raw), "123456789") {
			t.Fatal("the tax number is stored in the clear")
		}

		// The right answers need no acknowledgement.
		right := map[string]any{"leverage": "100", "stopOut": "closed", "loss": "yes"}
		if code, v := submit(map[string]any{"answers": right, "tin": "", "usPerson": false, "taxResidence": "GB", "noTinReason": "pending"}); code != http.StatusOK ||
			step(v, "suitability")["review"].(map[string]any)["appropriate"] != true {
			t.Fatalf("appropriate = %d %v", code, step(v, "suitability"))
		}
	})
}

func TestAgreementsAreVersioned(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		id, tok := e.newClient("kyc-terms@example.com")
		list := e.list("GET", "/client-api/agreements", call{token: tok})
		if len(list) != len(agreements) || list[0]["accepted"] != nil || list[0]["upToDate"] != false {
			t.Fatalf("agreements = %v", list)
		}
		_, text := e.do("GET", "/client-api/agreements/client_agreement", call{token: tok}, nil)
		if s, _ := text["text"].(string); !strings.HasPrefix(s, "TEMPLATE") || strings.Contains(s, "{{brand}}") {
			t.Fatalf("text = %.80q", s)
		}
		if code, out := e.do("POST", "/client-api/agreements/client_agreement/accept", call{token: tok}, map[string]any{"version": "0.9"}); code != http.StatusConflict || out["code"] != "version_changed" {
			t.Fatalf("old version = %d %v", code, out)
		}
		for i := 0; i < 2; i++ {
			if code, _ := e.do("POST", "/client-api/agreements/client_agreement/accept", call{token: tok}, map[string]any{"version": "1.0"}); code != http.StatusOK {
				t.Fatal("accept")
			}
		}
		list = e.list("GET", "/client-api/agreements", call{token: tok})
		if list[0]["upToDate"] != true || list[0]["accepted"].(map[string]any)["version"] != "1.0" || list[1]["accepted"] != nil {
			t.Fatalf("after accepting = %v", list)
		}
		if acc, _ := e.users.AgreementAcceptances(t0, id); len(acc) != 1 {
			t.Fatalf("acceptances = %d", len(acc))
		}
		if code, _ := e.do("GET", "/client-api/agreements/nope", call{token: tok}, nil); code != http.StatusNotFound {
			t.Fatal("unknown agreement")
		}
	})
}

func TestMonthlyStatement(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		tok := e.login(seedEmail, seedPassword, "dev-statement")
		e.cardDeposit(tok, "wallet", 250, true)
		if code, op := e.do("POST", "/client-api/transfers", call{token: tok, key: "statement-transfer"}, map[string]any{"source": "wallet", "target": "1010", "amount": 100}); code != http.StatusCreated {
			t.Fatalf("transfer = %d %v", code, op)
		}
		period := time.Now().UTC().Format("2006-01")
		_, periods := e.do("GET", "/client-api/statements", call{token: tok}, nil)
		if first := periods["periods"].([]any)[0].(map[string]any); first["period"] != period {
			t.Fatalf("periods = %v", periods)
		}
		code, st := e.do("GET", "/client-api/statements/"+period, call{token: tok}, nil)
		if code != http.StatusOK {
			t.Fatalf("statement = %d %v", code, st)
		}
		sections := st["sections"].([]any)
		wallet := sections[0].(map[string]any)
		if wallet["opening"] != 0.0 || wallet["closing"] != 150.0 || len(wallet["lines"].([]any)) != 2 || wallet["credits"] != 250.0 || wallet["debits"] != 100.0 {
			t.Fatalf("wallet section = %v", wallet)
		}
		var acct map[string]any
		for _, s := range sections[1:] {
			if m := s.(map[string]any); m["login"] == "1010" {
				acct = m
			}
		}
		a, _ := e.users.AccountByLogin(t0, 1010)
		if acct == nil || acct["closing"] != a.Balance || acct["closing"].(float64)-acct["opening"].(float64) != 100 {
			t.Fatalf("account section = %v (balance %v)", acct, a.Balance)
		}

		r := httptest.NewRequest(http.MethodGet, "/client-api/statements/"+period+"?format=csv", nil)
		r.Header.Set("Authorization", "Bearer "+tok)
		w := httptest.NewRecorder()
		e.mux.ServeHTTP(w, r)
		if body := w.Body.String(); w.Code != http.StatusOK || !strings.Contains(body, "Opening balance") || !strings.Contains(body, "Deposit to wallet") || !strings.Contains(w.Header().Get("Content-Disposition"), "statement-"+period+".csv") {
			t.Fatalf("csv = %d %s", w.Code, body)
		}
		r = httptest.NewRequest(http.MethodGet, "/client-api/statements/"+period+"?format=html", nil)
		r.Header.Set("Authorization", "Bearer "+tok)
		w = httptest.NewRecorder()
		e.mux.ServeHTTP(w, r)
		if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "Account statement") || !strings.Contains(w.Header().Get("Content-Security-Policy"), "default-src 'none'") {
			t.Fatalf("html = %d", w.Code)
		}
		for _, bad := range []string{"2026-13", time.Now().AddDate(0, 2, 0).Format("2006-01"), "2026-1x"} {
			if code, _ := e.do("GET", "/client-api/statements/"+bad, call{token: tok}, nil); code != http.StatusNotFound {
				t.Fatalf("%s = %d", bad, code)
			}
		}
		if cell("=HYPERLINK()") != "'=HYPERLINK()" || formatAmount(-1234.5) != "−1,234.50" {
			t.Fatal("csv cell or amount format")
		}
	})
}
