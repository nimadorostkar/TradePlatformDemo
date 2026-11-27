package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/nimadorostkar/TradePlatformDemo/backend/internal/auth"
	"github.com/nimadorostkar/TradePlatformDemo/backend/internal/domain"
)

func loginAPI(t *testing.T, crmURL string) *API {
	t.Helper()
	j, err := auth.NewJWT(auth.JWTConfig{Secret: "s", Expiry: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	crm := auth.NewCRMClient(crmURL)
	return New(Deps{Login: domain.NewLoginService(j, crm)})
}

func postLogin(a *API, body string) *httptest.ResponseRecorder {
	return postLoginOver(a, body, "https")
}

// postLoginOver signs in as the edge proxy would present the request: with
// the trader's original scheme in X-Forwarded-Proto.
func postLoginOver(a *API, body, scheme string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(http.MethodPost, "/api/Authentication/login", strings.NewReader(body))
	if scheme != "" {
		r.Header.Set("X-Forwarded-Proto", scheme)
	}
	w := httptest.NewRecorder()
	a.Login(w, r)
	return w
}

// The username/password path never issues a token: without a CRMToken the
// request is rejected outright, whatever the credentials.
func TestLogin_RequiresCRMToken(t *testing.T) {
	a := loginAPI(t, "http://crm.invalid")
	for _, body := range []string{
		`{"Username":"admin","Password":""}`,
		`{"Username":"admin","Password":"anything"}`,
		`{"Username":"alice","Password":"x","CRMToken":""}`,
	} {
		w := postLogin(a, body)
		if w.Code != http.StatusUnauthorized {
			t.Errorf("body %s: status = %d, want 401", body, w.Code)
		}
	}
}

// A CRMToken that the CRM rejects yields 401, not a fallback token.
func TestLogin_CRMRejectionIsUnauthorized(t *testing.T) {
	crm := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
	}))
	defer crm.Close()
	w := postLogin(loginAPI(t, crm.URL), `{"Username":"alice","CRMToken":"bad"}`)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", w.Code)
	}
}

// A valid CRMToken issues a JWT, returned under the lowercase "token" key
// (ASP.NET Core camel-cased the .NET Ok(new { Token }) response).
func TestLogin_CRMTokenIssuesLowercaseToken(t *testing.T) {
	crm := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"login":"1001","typeId":11},{"login":"1002","typeId":26}]`))
	}))
	defer crm.Close()
	w := postLogin(loginAPI(t, crm.URL), `{"Username":"alice","CRMToken":"good"}`)
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body: %s)", w.Code, w.Body.String())
	}
	if !strings.Contains(w.Body.String(), `"token":`) {
		t.Errorf(`expected lowercase "token" key in response: %s`, w.Body.String())
	}
	if strings.Contains(w.Body.String(), `"Token":`) {
		t.Errorf(`response must not use the old "Token" key: %s`, w.Body.String())
	}
}

// The trader's "keep me signed in" choice has to survive the whole chain, not
// only the cookie MaxAge that /login sets: /crmlogin is the request that mints
// the CRM token every later restore re-presents, and a short-session CRM token
// inside a 30-day cookie ends the session early with a password prompt.
func TestCRMLogin_ForwardsRememberToCRM(t *testing.T) {
	for _, tc := range []struct {
		body string
		want bool
	}{
		{`{"email":"a@b.c","password":"pw","Remember":true}`, true},
		{`{"email":"a@b.c","password":"pw","Remember":false}`, false},
		{`{"email":"a@b.c","password":"pw"}`, false},
	} {
		var seen struct {
			RememberMe *bool `json:"rememberMe"`
		}
		crm := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			_ = json.NewDecoder(r.Body).Decode(&seen)
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"accessToken":"crm-token"}`))
		}))

		a := loginAPI(t, crm.URL)
		r := httptest.NewRequest(http.MethodPost, "/api/Authentication/crmlogin", strings.NewReader(tc.body))
		w := httptest.NewRecorder()
		a.CRMLogin(w, r)
		crm.Close()

		if w.Code != http.StatusOK {
			t.Fatalf("%s: status %d", tc.body, w.Code)
		}
		if seen.RememberMe == nil {
			t.Fatalf("%s: rememberMe never reached the CRM", tc.body)
		}
		if *seen.RememberMe != tc.want {
			t.Errorf("%s: CRM received rememberMe=%v, want %v", tc.body, *seen.RememberMe, tc.want)
		}
	}
}

// A right password for an account with two-step verification gets no CRM
// token: this password-only route says to sign in at the client area, where
// the second factor can be given, rather than a bare "Unauthorized".
func TestCRMLogin_SecondFactorAccountIsSentToTheClientArea(t *testing.T) {
	crm := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"mfaRequired":true,"mfaToken":"challenge","methods":["totp"]}`))
	}))
	defer crm.Close()

	a := loginAPI(t, crm.URL)
	r := httptest.NewRequest(http.MethodPost, "/api/Authentication/crmlogin", strings.NewReader(`{"email":"a@b.c","password":"pw"}`))
	w := httptest.NewRecorder()
	a.CRMLogin(w, r)

	if w.Code != http.StatusUnauthorized {
		t.Fatalf("status %d, want 401", w.Code)
	}
	if !strings.Contains(w.Body.String(), "two-step verification") {
		t.Fatalf("body does not say why: %s", w.Body.String())
	}
	if strings.Contains(w.Body.String(), "challenge") {
		t.Fatalf("the CRM's challenge token leaked: %s", w.Body.String())
	}
}

// The CRM records each session's address and browser for the client's
// devices list and keys its sign-in limits by address. A sign-in the gateway
// makes for a browser must therefore name that browser, not the gateway.
func TestCRMLogin_ForwardsTheBrowsersAddressAndUserAgent(t *testing.T) {
	const ua = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"
	cases := []struct {
		name, peer, xff, wantIP string
	}{
		// Through the edge: Caddy wrote the browser's address, the edge
		// appended its own hop.
		{"from the edge", "172.30.0.5:41000", "203.0.113.9, 172.18.0.1", "203.0.113.9"},
		{"from a local proxy", "127.0.0.1:52000", "198.51.100.7", "198.51.100.7"},
		// Inside the platform with no forwarded address: the socket's.
		{"from the edge without a header", "172.30.0.5:41000", "", "172.30.0.5"},
		{"unparseable header", "172.30.0.5:41000", "not-an-ip", "172.30.0.5"},
		// From outside the platform the header is whatever the sender wrote.
		{"straight from the internet", "198.51.100.20:5000", "203.0.113.9", "198.51.100.20"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var gotIP, gotUA string
			crm := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				gotIP, gotUA = r.Header.Get("X-Forwarded-For"), r.Header.Get("User-Agent")
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"accessToken":"crm-token"}`))
			}))
			defer crm.Close()

			r := httptest.NewRequest(http.MethodPost, "/api/Authentication/crmlogin",
				strings.NewReader(`{"email":"a@b.c","password":"pw"}`))
			r.RemoteAddr = tc.peer
			if tc.xff != "" {
				r.Header.Set("X-Forwarded-For", tc.xff)
			}
			r.Header.Set("User-Agent", ua)
			w := httptest.NewRecorder()
			loginAPI(t, crm.URL).CRMLogin(w, r)
			if w.Code != http.StatusOK {
				t.Fatalf("status = %d (%s)", w.Code, w.Body.String())
			}
			if gotIP != tc.wantIP {
				t.Errorf("CRM got X-Forwarded-For %q, want %q", gotIP, tc.wantIP)
			}
			if gotUA != ua {
				t.Errorf("CRM got User-Agent %q, want the browser's", gotUA)
			}
		})
	}
}
