package handlers

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/nimadorostkar/TradePlatformDemo/backend/internal/auth"
	"github.com/nimadorostkar/TradePlatformDemo/backend/internal/domain"
)

// Session restoration (AUTH-001): /login leaves the credentials in HttpOnly
// cookies, GET /session hands them back while the JWT is valid, /logout clears
// them. Reload-survives-without-relogin depends on exactly these three.

func sessionAPI(t *testing.T, crmURL string) *API {
	t.Helper()
	j, err := auth.NewJWT(auth.JWTConfig{Secret: "s", Expiry: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	crm := auth.NewCRMClient(crmURL)
	return New(Deps{Login: domain.NewLoginService(j, crm), JWT: j, SessionTTL: time.Hour})
}

func crmStub(t *testing.T) *httptest.Server {
	t.Helper()
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"login":"1001","typeId":11}]`))
	}))
}

func cookieByName(res *http.Response, name string) *http.Cookie {
	for _, c := range res.Cookies() {
		if c.Name == name {
			return c
		}
	}
	return nil
}

// A deployment still served over plain HTTP (an IP and a port, before TLS
// is in front) must not set Secure cookies: the browser discards them and
// every reload demands the password again. The other attributes stay.
func TestLogin_OverPlainHTTPSetsRestorableCookies(t *testing.T) {
	crm := crmStub(t)
	defer crm.Close()
	a := sessionAPI(t, crm.URL)

	w := postLoginOver(a, `{"Username":"alice@example.com","CRMToken":"crm-token-value","Remember":true}`, "http")
	if w.Code != http.StatusOK {
		t.Fatalf("login status = %d", w.Code)
	}
	session := cookieByName(w.Result(), "tradeplatform_session")
	if session == nil || session.Value == "" {
		t.Fatal("no tradeplatform_session cookie set at login")
	}
	if session.Secure {
		t.Error("Secure cookie over plain HTTP would be dropped by the browser")
	}
	if !session.HttpOnly || session.SameSite != http.SameSiteLaxMode || session.Path != "/" {
		t.Errorf("session cookie lost its other hardening: %+v", session)
	}

	// Logout must clear with the same attributes, or the cookie survives.
	r := httptest.NewRequest(http.MethodPost, "/api/Authentication/logout", nil)
	r.Header.Set("X-Forwarded-Proto", "http")
	lw := httptest.NewRecorder()
	a.Logout(lw, r)
	if cleared := cookieByName(lw.Result(), "tradeplatform_session"); cleared == nil || cleared.MaxAge != -1 || cleared.Secure {
		t.Errorf("logout did not clear the plain-HTTP cookie in kind: %+v", cleared)
	}
}

// With a shared cookie domain configured, cookies set on a subdomain of it
// carry Domain so the sibling subdomain (terminal ↔ client area) shares the
// sign-in; a request on any other host — the bare IP — keeps host-only
// cookies rather than a Domain the browser would refuse.
func TestLogin_SharedCookieDomainOnlyOnItsHosts(t *testing.T) {
	crm := crmStub(t)
	defer crm.Close()
	a := sessionAPI(t, crm.URL)
	a.d.SessionCookieDomain = ".example.com"

	login := func(host string) *http.Cookie {
		r := httptest.NewRequest(http.MethodPost, "/api/Authentication/login",
			strings.NewReader(`{"Username":"alice@example.com","CRMToken":"crm-token-value","Remember":true}`))
		r.Host = host
		r.Header.Set("X-Forwarded-Proto", "https")
		w := httptest.NewRecorder()
		a.Login(w, r)
		if w.Code != http.StatusOK {
			t.Fatalf("login on %s: status %d", host, w.Code)
		}
		return cookieByName(w.Result(), "tradeplatform_session")
	}
	if c := login("my.example.com"); c.Domain != "example.com" {
		t.Errorf("subdomain login: Domain = %q, want example.com", c.Domain)
	}
	if c := login("trade.example.com:8443"); c.Domain != "example.com" {
		t.Errorf("subdomain with port: Domain = %q, want example.com", c.Domain)
	}
	if c := login("203.0.113.10:8080"); c.Domain != "" {
		t.Errorf("bare IP: Domain = %q, want host-only", c.Domain)
	}
	if c := login("notexample.com"); c.Domain != "" {
		t.Errorf("look-alike host: Domain = %q, want host-only", c.Domain)
	}
}

func TestLogin_SetsHardenedSessionCookies(t *testing.T) {
	crm := crmStub(t)
	defer crm.Close()
	a := sessionAPI(t, crm.URL)

	// Remember=true keeps the long restore window; the un-remembered variant
	// is covered by TestLogin_WithoutRememberIsSessionOnly below (MED-02).
	w := postLogin(a, `{"Username":"alice@example.com","CRMToken":"crm-token-value","Remember":true}`)
	if w.Code != http.StatusOK {
		t.Fatalf("login status = %d", w.Code)
	}
	res := w.Result()
	session := cookieByName(res, "tradeplatform_session")
	if session == nil || session.Value == "" {
		t.Fatal("no tradeplatform_session cookie set at login")
	}
	if !session.HttpOnly || !session.Secure || session.SameSite != http.SameSiteLaxMode || session.Path != "/" {
		t.Errorf("session cookie not hardened: %+v", session)
	}
	// SessionTTL is the RESTORE window, not the JWT lifetime: /session
	// re-mints an expired JWT from the CRM cookie, so the cookies must
	// outlive the bearer token.
	if session.MaxAge != int(time.Hour/time.Second) {
		t.Errorf("cookie MaxAge %d does not match the configured restore window", session.MaxAge)
	}
	if crm := cookieByName(res, "tradeplatform_crm"); crm == nil || crm.Value == "" || !crm.HttpOnly {
		t.Error("CRM token cookie missing or script-readable")
	}
	if persist := cookieByName(res, "tradeplatform_persist"); persist == nil || persist.Value != "1" {
		t.Error("remembered login must set the persist marker for the /session re-mint")
	}
}

func TestLogin_WithoutRememberIsSessionOnly(t *testing.T) {
	// A 30-day session nobody asked for is how the previous trader's account
	// greets the next person at a shared computer (MED-02). Without the
	// checkbox the cookies must die with the browser: no Max-Age, no Expires.
	crm := crmStub(t)
	defer crm.Close()
	a := sessionAPI(t, crm.URL)

	w := postLogin(a, `{"Username":"alice@example.com","CRMToken":"crm-token-value"}`)
	if w.Code != http.StatusOK {
		t.Fatalf("login status = %d", w.Code)
	}
	res := w.Result()
	session := cookieByName(res, "tradeplatform_session")
	if session == nil || session.Value == "" {
		t.Fatal("no tradeplatform_session cookie set at login")
	}
	if session.MaxAge != 0 || !session.Expires.IsZero() {
		t.Errorf("un-remembered session cookie must be browser-session-only, got MaxAge=%d Expires=%v",
			session.MaxAge, session.Expires)
	}
	if persist := cookieByName(res, "tradeplatform_persist"); persist != nil {
		t.Error("persist marker must not be set without Remember")
	}
}

func TestSession_RestoresWhatLoginStored(t *testing.T) {
	crm := crmStub(t)
	defer crm.Close()
	a := sessionAPI(t, crm.URL)

	login := postLogin(a, `{"Username":"alice@example.com","CRMToken":"crm-token-value"}`)
	res := login.Result()

	r := httptest.NewRequest(http.MethodGet, "/api/Authentication/session", nil)
	for _, c := range res.Cookies() {
		r.AddCookie(c)
	}
	w := httptest.NewRecorder()
	a.Session(w, r)

	if w.Code != http.StatusOK {
		t.Fatalf("session status = %d (%s)", w.Code, w.Body.String())
	}
	body := w.Body.String()
	if !strings.Contains(body, `"token":`) {
		t.Errorf("restored session missing token: %s", body)
	}
	if !strings.Contains(body, `"crmToken":"crm-token-value"`) {
		t.Errorf("restored session missing CRM token: %s", body)
	}
	if !strings.Contains(body, `"username":"alice@example.com"`) {
		t.Errorf("restored session missing username: %s", body)
	}
}

func TestSession_NoCookieIs204(t *testing.T) {
	// "This browser has no session" is a normal pre-login answer, not an
	// error: a 401 here logged a red console line on every clean page load
	// (MED-10). Failed RESTORATIONS still 401 — see the tests below.
	a := sessionAPI(t, "http://crm.invalid")
	r := httptest.NewRequest(http.MethodGet, "/api/Authentication/session", nil)
	w := httptest.NewRecorder()
	a.Session(w, r)
	if w.Code != http.StatusNoContent {
		t.Fatalf("status = %d, want 204", w.Code)
	}
}

func TestSession_GarbageCookieIs401AndCleared(t *testing.T) {
	a := sessionAPI(t, "http://crm.invalid")
	r := httptest.NewRequest(http.MethodGet, "/api/Authentication/session", nil)
	r.AddCookie(&http.Cookie{Name: "tradeplatform_session", Value: "not-a-jwt"})
	w := httptest.NewRecorder()
	a.Session(w, r)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", w.Code)
	}
	cleared := cookieByName(w.Result(), "tradeplatform_session")
	if cleared == nil || cleared.MaxAge != -1 {
		t.Error("an invalid session cookie must be cleared, not re-presented forever")
	}
}

// With short bearer lifetimes, every return visit outlives the stored JWT.
// The session is not dead: the CRM cookie is the durable credential, and
// /session re-mints a fresh JWT from it — CRM-validated, carrying the current
// account claims.
func TestSession_ExpiredJWTIsRemintedFromCRMCookie(t *testing.T) {
	crm := crmStub(t)
	defer crm.Close()
	a := sessionAPI(t, crm.URL)

	r := httptest.NewRequest(http.MethodGet, "/api/Authentication/session", nil)
	r.AddCookie(&http.Cookie{Name: "tradeplatform_session", Value: "expired-or-rotated-jwt"})
	r.AddCookie(&http.Cookie{Name: "tradeplatform_crm", Value: cookieEncode("crm-token-value")})
	r.AddCookie(&http.Cookie{Name: "tradeplatform_user", Value: cookieEncode("alice@example.com")})
	w := httptest.NewRecorder()
	a.Session(w, r)

	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 via re-mint (%s)", w.Code, w.Body.String())
	}
	body := w.Body.String()
	if !strings.Contains(body, `"token":`) || strings.Contains(body, "expired-or-rotated-jwt") {
		t.Errorf("re-mint must return a FRESH token: %s", body)
	}
	// The fresh token must also replace the stored cookie, or every later
	// restore repeats the slow CRM exchange.
	set := cookieByName(w.Result(), "tradeplatform_session")
	if set == nil || set.Value == "" || set.Value == "expired-or-rotated-jwt" {
		t.Error("re-mint did not refresh the session cookie")
	}
}

// A dead JWT with a DEFINITIVELY rejected CRM token is the end of the session:
// the cookies go and the answer is "no session" (204), not an error.
func TestSession_ExpiredJWTWithDeadCRMIs204(t *testing.T) {
	crm := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
	}))
	defer crm.Close()
	a := sessionAPI(t, crm.URL)

	r := httptest.NewRequest(http.MethodGet, "/api/Authentication/session", nil)
	r.AddCookie(&http.Cookie{Name: "tradeplatform_session", Value: "expired-jwt"})
	r.AddCookie(&http.Cookie{Name: "tradeplatform_crm", Value: cookieEncode("revoked-crm-token")})
	w := httptest.NewRecorder()
	a.Session(w, r)

	if w.Code != http.StatusNoContent {
		t.Fatalf("status = %d, want 204", w.Code)
	}
	if c := cookieByName(w.Result(), "tradeplatform_session"); c == nil || c.MaxAge != -1 {
		t.Error("a dead session must clear its cookies")
	}
}

// A TRANSIENT CRM failure during a re-mint proves nothing about the
// credential. Clearing the cookies on it would let one CRM hiccup permanently
// sign a trader out of a 30-day session — the cookies must survive so the
// next restore attempt can succeed.
func TestSession_TransientCRMFailureKeepsTheCookies(t *testing.T) {
	crm := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "bad gateway", http.StatusBadGateway)
	}))
	defer crm.Close()
	a := sessionAPI(t, crm.URL)

	r := httptest.NewRequest(http.MethodGet, "/api/Authentication/session", nil)
	r.AddCookie(&http.Cookie{Name: "tradeplatform_session", Value: "expired-jwt"})
	r.AddCookie(&http.Cookie{Name: "tradeplatform_crm", Value: cookieEncode("still-good-crm-token")})
	w := httptest.NewRecorder()
	a.Session(w, r)

	if w.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401 (restore fails NOW, retryable later)", w.Code)
	}
	if strings.Contains(w.Body.String(), "Session expired") {
		t.Error("a transient failure must not be reported as an expired session")
	}
	for _, c := range w.Result().Cookies() {
		if c.MaxAge == -1 {
			t.Errorf("cookie %s was cleared on a transient CRM failure", c.Name)
		}
	}
}

// An unreachable CRM (network refusal, not an HTTP status) is transient too.
func TestSession_UnreachableCRMKeepsTheCookies(t *testing.T) {
	a := sessionAPI(t, "http://127.0.0.1:1") // connection refused

	r := httptest.NewRequest(http.MethodGet, "/api/Authentication/session", nil)
	r.AddCookie(&http.Cookie{Name: "tradeplatform_session", Value: "expired-jwt"})
	r.AddCookie(&http.Cookie{Name: "tradeplatform_crm", Value: cookieEncode("still-good-crm-token")})
	w := httptest.NewRecorder()
	a.Session(w, r)

	if w.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", w.Code)
	}
	for _, c := range w.Result().Cookies() {
		if c.MaxAge == -1 {
			t.Errorf("cookie %s was cleared while the CRM was unreachable", c.Name)
		}
	}
}

func TestLogout_ClearsEverySessionCookie(t *testing.T) {
	a := sessionAPI(t, "http://crm.invalid")
	r := httptest.NewRequest(http.MethodPost, "/api/Authentication/logout", nil)
	w := httptest.NewRecorder()
	a.Logout(w, r)
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d", w.Code)
	}
	res := w.Result()
	for _, name := range []string{"tradeplatform_session", "tradeplatform_crm", "tradeplatform_user"} {
		c := cookieByName(res, name)
		if c == nil || c.MaxAge != -1 {
			t.Errorf("cookie %s not cleared on logout", name)
		}
	}
}

// crmWithSession answers the accounts list for any token and GET
// /client-api/me with whatever alive() says, counting the /me calls.
func crmWithSession(t *testing.T, alive func() int) (*httptest.Server, *atomic.Int64) {
	t.Helper()
	var checks atomic.Int64
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/client-api/me" {
			checks.Add(1)
			if r.Header.Get("Authorization") != "Bearer crm-token-value" {
				t.Errorf("liveness check sent %q", r.Header.Get("Authorization"))
			}
			w.WriteHeader(alive())
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"login":"1001","typeId":11}]`))
	}))
	t.Cleanup(srv.Close)
	return srv, &checks
}

// sessionCookies signs in through /login and returns the cookies it set.
func sessionCookies(t *testing.T, a *API) []*http.Cookie {
	t.Helper()
	w := postLogin(a, `{"Username":"alice@example.com","CRMToken":"crm-token-value"}`)
	if w.Code != http.StatusOK {
		t.Fatalf("login status = %d", w.Code)
	}
	return w.Result().Cookies()
}

func restore(a *API, cookies []*http.Cookie) *httptest.ResponseRecorder {
	r := httptest.NewRequest(http.MethodGet, "/api/Authentication/session", nil)
	for _, c := range cookies {
		r.AddCookie(c)
	}
	w := httptest.NewRecorder()
	a.Session(w, r)
	return w
}

// A sign-out in the client area or in XFIV Trade ends the CRM session; the
// still-valid JWT in the cookie must not bring it back. The cookies go and
// the answer is the plain "no session".
func TestSession_EndedCRMSessionIsNotRestored(t *testing.T) {
	status := http.StatusOK
	crm, _ := crmWithSession(t, func() int { return status })
	a := sessionAPI(t, crm.URL)
	cookies := sessionCookies(t, a)

	status = http.StatusUnauthorized
	w := restore(a, cookies)
	if w.Code != http.StatusNoContent {
		t.Fatalf("status = %d, want 204 (%s)", w.Code, w.Body.String())
	}
	if strings.Contains(w.Body.String(), "token") {
		t.Errorf("an ended session handed out a token: %s", w.Body.String())
	}
	for _, name := range []string{"tradeplatform_session", "tradeplatform_crm", "tradeplatform_user"} {
		if c := cookieByName(w.Result(), name); c == nil || c.MaxAge != -1 {
			t.Errorf("cookie %s not cleared for an ended session", name)
		}
	}
}

// The check costs a CRM round trip, so it is cached per token — but for at
// most 30 s, and a sign-out through this gateway forgets it at once.
func TestSession_LivenessIsCachedPerTokenUntilLogout(t *testing.T) {
	status := http.StatusOK
	crm, checks := crmWithSession(t, func() int { return status })
	a := sessionAPI(t, crm.URL)
	cookies := sessionCookies(t, a)

	for i := 0; i < 3; i++ {
		if w := restore(a, cookies); w.Code != http.StatusOK {
			t.Fatalf("restore %d: status = %d", i, w.Code)
		}
	}
	if checks.Load() != 1 {
		t.Fatalf("liveness asked the CRM %d times within the cache window, want 1", checks.Load())
	}

	r := httptest.NewRequest(http.MethodPost, "/api/Authentication/logout", nil)
	for _, c := range cookies {
		r.AddCookie(c)
	}
	a.Logout(httptest.NewRecorder(), r)

	status = http.StatusUnauthorized
	if w := restore(a, cookies); w.Code != http.StatusNoContent {
		t.Fatalf("after logout the cached answer was reused: status = %d", w.Code)
	}
	if checks.Load() != 2 {
		t.Fatalf("liveness checks = %d, want 2", checks.Load())
	}
}

// Only a failure to REACH the CRM lets the restore skip the check: the
// trader keeps working through a CRM outage.
func TestSession_UnreachableCRMFailsOpenForAValidJWT(t *testing.T) {
	crm, _ := crmWithSession(t, func() int { return http.StatusOK })
	a := sessionAPI(t, crm.URL)
	cookies := sessionCookies(t, a)

	down := sessionAPI(t, "http://127.0.0.1:1") // connection refused
	down.d.JWT = a.d.JWT
	w := restore(down, cookies)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"token":`) {
		t.Fatalf("status = %d, want 200 with the session (%s)", w.Code, w.Body.String())
	}
}

// A CRM that answers with an error of its own (5xx) proves nothing about the
// token: no restore now, but the cookies stay for the next attempt.
func TestSession_CRMErrorOnTheCheckKeepsTheCookies(t *testing.T) {
	status := http.StatusOK
	crm, _ := crmWithSession(t, func() int { return status })
	a := sessionAPI(t, crm.URL)
	cookies := sessionCookies(t, a)

	status = http.StatusBadGateway
	w := restore(a, cookies)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401 (retryable)", w.Code)
	}
	for _, c := range w.Result().Cookies() {
		if c.MaxAge == -1 {
			t.Errorf("cookie %s cleared on a CRM error", c.Name)
		}
	}
}

// Logout clears every tradeplatform_* cookie on the shared domain (the one
// XFIV Trade signs in with) and host-only: a cookie is only replaced by one
// with the same Domain.
func TestLogout_ClearsSharedDomainAndHostOnlyCookies(t *testing.T) {
	a := sessionAPI(t, "http://crm.invalid")
	a.d.SessionCookieDomain = "xfiv.com"

	r := httptest.NewRequest(http.MethodPost, "/api/Authentication/logout", nil)
	r.Host = "client.xfiv.com"
	r.Header.Set("X-Forwarded-Proto", "https")
	r.AddCookie(&http.Cookie{Name: "tradeplatform_session", Value: "jwt"})
	r.AddCookie(&http.Cookie{Name: "tradeplatform_other", Value: "x"})
	r.AddCookie(&http.Cookie{Name: "unrelated", Value: "keep"})
	w := httptest.NewRecorder()
	a.Logout(w, r)

	cleared := map[string]bool{}
	for _, c := range w.Result().Cookies() {
		if c.MaxAge != -1 || c.Path != "/" || !c.Secure {
			t.Errorf("clearing cookie %s does not match the one set: %+v", c.Name, c)
		}
		cleared[c.Name+"@"+c.Domain] = true
	}
	for _, name := range []string{"tradeplatform_session", "tradeplatform_crm", "tradeplatform_user", "tradeplatform_persist", "tradeplatform_other"} {
		if !cleared[name+"@xfiv.com"] {
			t.Errorf("%s not cleared on Domain=xfiv.com", name)
		}
		if !cleared[name+"@"] {
			t.Errorf("%s not cleared host-only", name)
		}
	}
	if cleared["unrelated@"] || cleared["unrelated@xfiv.com"] {
		t.Error("logout cleared a cookie that is not the session's")
	}
}
