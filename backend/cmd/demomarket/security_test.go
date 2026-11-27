package main

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// secEnv is the client-area HTTP surface on an in-memory store: the
// security endpoints plus the money routes they gate.
type secEnv struct {
	t        *testing.T
	mux      *http.ServeMux
	users    UserStore
	sec      *securityService
	pay      *payments
	kyc      *kycService
	support  *supportService
	partners *partnerService
	rewards  *rewardsService
	copy     *copyService
	broker   *demoBroker
	ticks    *fixedProvider
}

var t0 = context.Background()

const testUA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

// newSecEnv runs on the in-memory store; with DEMOMARKET_TEST_DSN set,
// eachStore runs the same test again on PostgreSQL in a scratch schema.
func newSecEnv(t *testing.T) *secEnv {
	t.Helper()
	return newSecEnvOn(t, nil)
}

func newSecEnvOn(t *testing.T, pg *pgStore) *secEnv {
	t.Helper()
	t.Setenv("SECURITY_KEY", strings.Repeat("ab", 32))
	t.Setenv("WEBAUTHN_RP_ID", "localhost")
	t.Setenv("WEBAUTHN_ORIGINS", "http://localhost:3100")
	t.Setenv("WITHDRAWAL_HOLD_HOURS", "24")
	broker, p, mem := newTestBroker(t)
	var users UserStore = mem
	if pg != nil {
		users = pg
		broker = newDemoBroker(p, pg, nil)
	}
	write := func(w http.ResponseWriter, status int, v any) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(v)
	}
	bearer := func(r *http.Request) string { return strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ") }
	sec, err := newSecurityService(users, pg != nil, write, bearer)
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	sec.mount(mux)
	area := &clientArea{users: users, broker: broker, sec: sec, write: write, bearer: bearer}
	pay, err := newPayments(area)
	if err != nil {
		t.Fatal(err)
	}
	area.pay = pay
	kyc, err := newKYC(area)
	if err != nil {
		t.Fatal(err)
	}
	area.kyc = kyc
	support := newSupport(area)
	area.support = support
	partners, err := newPartners(area)
	if err != nil {
		t.Fatal(err)
	}
	area.partners = partners
	rewards, err := newRewards(area, partners)
	if err != nil {
		t.Fatal(err)
	}
	area.rewards = rewards
	copying := newCopyTrading(area)
	area.copy = copying
	area.mount(mux)
	return &secEnv{t: t, mux: mux, users: users, sec: sec, pay: pay, kyc: kyc, support: support, partners: partners, rewards: rewards, copy: copying, broker: broker, ticks: p}
}

// eachStore runs a test on the in-memory store and, when
// DEMOMARKET_TEST_DSN names a database, on PostgreSQL too.
func eachStore(t *testing.T, test func(t *testing.T, e *secEnv)) {
	t.Run("memory", func(t *testing.T) { test(t, newSecEnv(t)) })
	dsn := os.Getenv("DEMOMARKET_TEST_DSN")
	if dsn == "" {
		return
	}
	t.Run("postgres", func(t *testing.T) {
		schema := "sec_" + strings.ToLower(strings.NewReplacer("/", "_", "-", "_").Replace(t.Name()))
		ctx := context.Background()
		admin, err := pgxpool.New(ctx, dsn)
		if err != nil {
			t.Fatal(err)
		}
		defer admin.Close()
		if _, err := admin.Exec(ctx, `DROP SCHEMA IF EXISTS `+schema+` CASCADE; CREATE SCHEMA `+schema); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			if a, err := pgxpool.New(context.Background(), dsn); err == nil {
				_, _ = a.Exec(context.Background(), `DROP SCHEMA IF EXISTS `+schema+` CASCADE`)
				a.Close()
			}
		})
		sep := "?"
		if strings.Contains(dsn, "?") {
			sep = "&"
		}
		store, err := openPGStore(ctx, dsn+sep+"search_path="+schema)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(store.pool.Close)
		test(t, newSecEnvOn(t, store))
	})
}

type call struct {
	token, device, ip, stepUp, key string
}

func (e *secEnv) do(method, path string, c call, body any) (int, map[string]any) {
	e.t.Helper()
	var buf bytes.Buffer
	if body != nil {
		_ = json.NewEncoder(&buf).Encode(body)
	}
	r := httptest.NewRequest(method, path, &buf)
	r.Header.Set("User-Agent", testUA)
	if c.token != "" {
		r.Header.Set("Authorization", "Bearer "+c.token)
	}
	if c.device != "" {
		r.Header.Set("X-Device-Id", c.device)
	}
	if c.ip != "" {
		r.Header.Set("X-Forwarded-For", c.ip)
	}
	if c.stepUp != "" {
		r.Header.Set("X-Step-Up", c.stepUp)
	}
	if c.key != "" {
		r.Header.Set("Idempotency-Key", c.key)
	}
	w := httptest.NewRecorder()
	e.mux.ServeHTTP(w, r)
	var out map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &out)
	return w.Code, out
}

func (e *secEnv) list(method, path string, c call) []map[string]any {
	e.t.Helper()
	r := httptest.NewRequest(method, path, nil)
	r.Header.Set("Authorization", "Bearer "+c.token)
	w := httptest.NewRecorder()
	e.mux.ServeHTTP(w, r)
	if w.Code != http.StatusOK {
		e.t.Fatalf("%s %s = %d %s", method, path, w.Code, w.Body.String())
	}
	var out []map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &out)
	return out
}

func (e *secEnv) login(email, password, device string) string {
	e.t.Helper()
	code, body := e.do("POST", "/client-api/login", call{device: device}, map[string]any{"email": email, "password": password, "rememberMe": true})
	if code != http.StatusOK || body["accessToken"] == nil {
		e.t.Fatalf("login %s = %d %v", email, code, body)
	}
	return body["accessToken"].(string)
}

func (e *secEnv) stepUpWith(c call, action string, proof map[string]any) string {
	e.t.Helper()
	req := map[string]any{"action": action}
	for k, v := range proof {
		req[k] = v
	}
	code, body := e.do("POST", "/client-api/step-up", c, req)
	if code != http.StatusOK {
		e.t.Fatalf("step-up %s = %d %v", action, code, body)
	}
	return body["token"].(string)
}

// userID looks the seed trader up by password, which the tests that ask
// for it never change.
func (e *secEnv) userID(email string) int64 {
	e.t.Helper()
	u, err := e.users.VerifyPassword(t0, email, seedPassword)
	if err != nil {
		e.t.Fatalf("look up %s: %v", email, err)
	}
	return u.ID
}

func TestLoginAnswersAlikeAndLocksOut(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		_, unknown := e.do("POST", "/client-api/login", call{}, map[string]any{"email": "nobody@example.com", "password": "whatever-123"})
		_, wrong := e.do("POST", "/client-api/login", call{}, map[string]any{"email": seedEmail, "password": "whatever-123"})
		if unknown["error"] != wrong["error"] || unknown["code"] != "invalid_credentials" {
			t.Fatalf("unknown email and wrong password must answer alike: %v vs %v", unknown, wrong)
		}
		for i := 0; i < 5; i++ {
			e.do("POST", "/client-api/login", call{ip: "198.51.100.7"}, map[string]any{"email": seedEmail, "password": "nope-nope-nope"})
		}
		code, body := e.do("POST", "/client-api/login", call{ip: "198.51.100.8"}, map[string]any{"email": seedEmail, "password": seedPassword})
		if code != http.StatusTooManyRequests || body["code"] != "rate_limited" {
			t.Fatalf("after repeated failures the email is locked even with the right password: %d %v", code, body)
		}
		// An unregistered email locks the same way, so a lock reveals nothing.
		for i := 0; i < 6; i++ {
			e.do("POST", "/client-api/login", call{}, map[string]any{"email": "ghost@example.com", "password": "nope-nope-nope"})
		}
		if code, _ := e.do("POST", "/client-api/login", call{}, map[string]any{"email": "ghost@example.com", "password": "x"}); code != http.StatusTooManyRequests {
			t.Fatalf("unregistered email = %d, want 429", code)
		}
		if events, _ := e.users.AuditEvents(t0, e.userID(seedEmail), 50); len(events) == 0 || events[0].Kind != "sign_in_failed" {
			t.Fatalf("failed sign-ins are on the account's activity: %+v", events)
		}
	})
}

func TestSessionsDevicesAndNewDeviceAlert(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		a := e.login(seedEmail, seedPassword, "device-aaaaaaaa")
		b := e.login(seedEmail, seedPassword, "device-aaaaaaaa")
		if n, _ := e.users.Notifications(t0, e.userID(seedEmail), 10); len(n) != 0 {
			t.Fatalf("the same device signing in twice is not an alert: %+v", n)
		}
		c := e.login(seedEmail, seedPassword, "device-bbbbbbbb")
		notes, _ := e.users.Notifications(t0, e.userID(seedEmail), 10)
		if len(notes) != 1 || notes[0].Category != "security" || !strings.Contains(notes[0].Body, "Chrome on macOS") {
			t.Fatalf("a new device raises one security alert: %+v", notes)
		}
		list := e.list("GET", "/client-api/security/sessions", call{token: a})
		if len(list) != 3 {
			t.Fatalf("three sessions, got %d", len(list))
		}
		var current int
		for _, s := range list {
			if s["current"] == true {
				current++
			}
			if s["device"] != "Chrome on macOS" {
				t.Fatalf("device label = %v", s["device"])
			}
		}
		if current != 1 {
			t.Fatal("exactly one session is the caller's")
		}
		// Sign out one other session by its id.
		bID := sessionPublicID(b)
		if code, _ := e.do("DELETE", "/client-api/security/sessions/"+bID, call{token: a}, nil); code != http.StatusOK {
			t.Fatalf("revoke = %d", code)
		}
		if _, ok := e.users.UserBySession(t0, b); ok {
			t.Fatal("the revoked session still works")
		}
		// Signing out every other device needs a step-up.
		code, body := e.do("POST", "/client-api/security/sessions/revoke-others", call{token: a}, nil)
		if code != http.StatusForbidden || body["code"] != "step_up_required" || body["action"] != "sessions_revoke" {
			t.Fatalf("revoke-others without step-up = %d %v", code, body)
		}
		tok := e.stepUpWith(call{token: a}, "sessions_revoke", map[string]any{"method": "password", "password": seedPassword})
		if code, body := e.do("POST", "/client-api/security/sessions/revoke-others", call{token: a, stepUp: tok}, nil); code != http.StatusOK || body["revoked"] != 1.0 {
			t.Fatalf("revoke-others = %d %v", code, body)
		}
		if _, ok := e.users.UserBySession(t0, c); ok {
			t.Fatal("the other device is still signed in")
		}
		if _, ok := e.users.UserBySession(t0, a); !ok {
			t.Fatal("the caller must stay signed in")
		}
		// Another user cannot touch this user's sessions.
		other, _ := e.users.Register(t0, "other@example.com", "long-enough-password", Profile{})
		ot := e.login(other.Email, "long-enough-password", "device-cccccccc")
		if code, _ := e.do("DELETE", "/client-api/security/sessions/"+sessionPublicID(a), call{token: ot}, nil); code != http.StatusNotFound {
			t.Fatalf("cross-user revoke = %d, want 404", code)
		}
	})
}

func TestAuthenticatorAppSignInAndStepUp(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		tok := e.login(seedEmail, seedPassword, "device-aaaaaaaa")
		me := call{token: tok}

		// Setting up the app needs a step-up; with no second factor yet that is the password.
		code, body := e.do("POST", "/client-api/security/totp/setup", me, nil)
		if code != http.StatusForbidden || body["code"] != "step_up_required" {
			t.Fatalf("setup without step-up = %d %v", code, body)
		}
		if methods := body["methods"].([]any); len(methods) != 1 || methods[0] != "password" {
			t.Fatalf("step-up methods = %v", methods)
		}
		if code, body := e.do("POST", "/client-api/step-up", me, map[string]any{"action": "mfa_change", "method": "password", "password": "wrong-password"}); code != http.StatusForbidden || body["code"] != "step_up_invalid" {
			t.Fatalf("a wrong password step-up = %d %v (403, not 401: the session is fine)", code, body)
		}
		up := e.stepUpWith(me, "mfa_change", map[string]any{"method": "password", "password": seedPassword})
		me.stepUp = up
		code, body = e.do("POST", "/client-api/security/totp/setup", me, nil)
		if code != http.StatusOK || body["secret"] == nil || !strings.HasPrefix(body["uri"].(string), "otpauth://totp/") {
			t.Fatalf("setup = %d %v", code, body)
		}
		if code, _ := e.do("POST", "/client-api/security/totp/setup", me, nil); code != http.StatusForbidden {
			t.Fatal("a step-up token is single-use")
		}
		me.stepUp = ""
		secret, _ := b32.DecodeString(body["secret"].(string))
		now := time.Now()
		if code, _ := e.do("POST", "/client-api/security/totp/enable", me, map[string]any{"code": "000000"}); code != http.StatusBadRequest {
			t.Fatal("a wrong code must not enable the app")
		}
		code, body = e.do("POST", "/client-api/security/totp/enable", me, map[string]any{"code": hotp(secret, uint64(totpStep(now)))})
		if code != http.StatusOK || len(body["recoveryCodes"].([]any)) != recoveryCodeCount || body["withdrawalsHeldUntil"] == nil {
			t.Fatalf("enable = %d %v", code, body)
		}
		recovery := body["recoveryCodes"].([]any)[0].(string)
		u, _ := e.users.UserByID(t0, e.userID(seedEmail))
		if !u.MFAEnabled || u.WithdrawalsHeldUntil == nil {
			t.Fatal("enabling the app must mark the user and hold withdrawals")
		}

		// Signing in now asks for the second factor and hands out no token.
		code, body = e.do("POST", "/client-api/login", call{}, map[string]any{"email": seedEmail, "password": seedPassword})
		if code != http.StatusOK || body["mfaRequired"] != true || body["accessToken"] != nil {
			t.Fatalf("login with the app on = %d %v", code, body)
		}
		mfaToken := body["mfaToken"].(string)
		if code, body := e.do("POST", "/client-api/login/mfa", call{}, map[string]any{"mfaToken": mfaToken, "method": "totp", "code": "123456"}); code != http.StatusUnauthorized || body["code"] != "mfa_invalid" {
			t.Fatalf("wrong code = %d %v", code, body)
		}
		// The code used to enable the app cannot be replayed; the next one works.
		if code, _ := e.do("POST", "/client-api/login/mfa", call{}, map[string]any{"mfaToken": mfaToken, "method": "totp", "code": hotp(secret, uint64(totpStep(now)))}); code != http.StatusUnauthorized {
			t.Fatal("a TOTP code must not be accepted twice")
		}
		code, body = e.do("POST", "/client-api/login/mfa", call{}, map[string]any{"mfaToken": mfaToken, "method": "totp", "code": hotp(secret, uint64(totpStep(now)+1))})
		if code != http.StatusOK || body["accessToken"] == nil {
			t.Fatalf("right code = %d %v", code, body)
		}
		if code, _ := e.do("POST", "/client-api/login/mfa", call{}, map[string]any{"mfaToken": mfaToken, "method": "totp", "code": "000000"}); code != http.StatusUnauthorized {
			t.Fatal("a used challenge must be gone")
		}

		// A recovery code works once.
		_, body = e.do("POST", "/client-api/login", call{}, map[string]any{"email": seedEmail, "password": seedPassword})
		if code, body := e.do("POST", "/client-api/login/mfa", call{}, map[string]any{"mfaToken": body["mfaToken"], "method": "recovery", "code": strings.ToUpper(recovery)}); code != http.StatusOK {
			t.Fatalf("recovery code = %d %v", code, body)
		}
		_, body = e.do("POST", "/client-api/login", call{}, map[string]any{"email": seedEmail, "password": seedPassword})
		if code, _ := e.do("POST", "/client-api/login/mfa", call{}, map[string]any{"mfaToken": body["mfaToken"], "method": "recovery", "code": recovery}); code != http.StatusUnauthorized {
			t.Fatal("a recovery code must work only once")
		}

		// Step-up is now the app's code, not the password.
		if code, body := e.do("POST", "/client-api/step-up", call{token: tok}, map[string]any{"action": "mfa_change", "method": "password", "password": seedPassword}); code != http.StatusBadRequest || body["code"] != "method_unavailable" {
			t.Fatalf("password step-up with the app on = %d %v", code, body)
		}
		// Codes run in 30-second steps and each step is accepted once; forget the
		// last one so the test need not wait for the next step.
		e.sec.totpUsed.take(strconv.FormatInt(e.userID(seedEmail), 10))
		up = e.stepUpWith(call{token: tok}, "mfa_change", map[string]any{"method": "totp", "code": hotp(secret, uint64(totpStep(now)))})
		if code, body := e.do("POST", "/client-api/security/totp/disable", call{token: tok, stepUp: up}, nil); code != http.StatusOK || body["enabled"] != false {
			t.Fatalf("disable = %d %v", code, body)
		}
		if m, _ := e.users.MFA(t0, e.userID(seedEmail)); m.TOTPSecret != "" || m.RecoveryLeft != 0 {
			t.Fatalf("disabling the only factor clears the secret and the codes: %+v", m)
		}
		kinds := map[string]bool{}
		events, _ := e.users.AuditEvents(t0, e.userID(seedEmail), 200)
		for _, ev := range events {
			kinds[ev.Kind] = true
		}
		for _, k := range []string{"sign_in", "step_up", "step_up_failed", "mfa_enabled", "recovery_code_used", "mfa_disabled", "withdrawal_hold"} {
			if !kinds[k] {
				t.Errorf("activity is missing %s", k)
			}
		}
	})
}

func TestWithdrawalNeedsStepUpAndRespectsHold(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		tok := e.login(seedEmail, seedPassword, "device-aaaaaaaa")
		e.verifiedBank(seedEmail)
		withdraw := map[string]any{"login": "1010", "amount": 100, "method": "Bank card"}

		code, body := e.do("POST", "/client-api/withdraw", call{token: tok}, withdraw)
		if code != http.StatusForbidden || body["code"] != "step_up_required" || body["action"] != "withdrawal" {
			t.Fatalf("withdrawal without step-up = %d %v", code, body)
		}
		// A token for another action, or another session, does not count.
		wrongAction := e.stepUpWith(call{token: tok}, "mfa_change", map[string]any{"method": "password", "password": seedPassword})
		if code, _ := e.do("POST", "/client-api/withdraw", call{token: tok, stepUp: wrongAction}, withdraw); code != http.StatusForbidden {
			t.Fatal("a step-up for another action must not authorise a withdrawal")
		}
		other := e.login(seedEmail, seedPassword, "device-aaaaaaaa")
		otherSession := e.stepUpWith(call{token: other}, "withdrawal", map[string]any{"method": "password", "password": seedPassword})
		if code, _ := e.do("POST", "/client-api/withdraw", call{token: tok, stepUp: otherSession}, withdraw); code != http.StatusForbidden {
			t.Fatal("a step-up from another session must not count")
		}
		up := e.stepUpWith(call{token: tok}, "withdrawal", map[string]any{"method": "password", "password": seedPassword})
		if code, body := e.do("POST", "/client-api/withdraw", call{token: tok, stepUp: up}, withdraw); code != http.StatusCreated {
			t.Fatalf("withdrawal with step-up = %d %v", code, body)
		}
		if code, _ := e.do("POST", "/client-api/withdraw", call{token: tok, stepUp: up}, withdraw); code != http.StatusForbidden {
			t.Fatal("one step-up, one withdrawal")
		}

		// Changing the password pauses withdrawals, step-up or not.
		if code, body := e.do("POST", "/client-api/password", call{token: tok}, map[string]any{"currentPassword": seedPassword, "newPassword": "password123"}); code != http.StatusBadRequest {
			t.Fatalf("a common new password = %d %v", code, body)
		}
		code, body = e.do("POST", "/client-api/password", call{token: tok}, map[string]any{"currentPassword": seedPassword, "newPassword": "violet hammock orbit"})
		if code != http.StatusOK || body["withdrawalsHeldUntil"] == nil {
			t.Fatalf("password change = %d %v", code, body)
		}
		if _, ok := e.users.UserBySession(t0, other); ok {
			t.Fatal("other sessions are signed out by a password change")
		}
		up = e.stepUpWith(call{token: tok}, "withdrawal", map[string]any{"method": "password", "password": "violet hammock orbit"})
		code, body = e.do("POST", "/client-api/withdraw", call{token: tok, stepUp: up}, withdraw)
		if code != http.StatusForbidden || body["code"] != "withdrawal_hold" || body["heldUntil"] == nil {
			t.Fatalf("withdrawal during a hold = %d %v", code, body)
		}
		if code, _ := e.do("POST", "/client-api/withdraw", call{token: tok}, withdraw); code != http.StatusForbidden {
			t.Fatal("the hold answers before any step-up is asked for")
		}
	})
}

func TestPhoneChangeNeedsStepUp(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		tok := e.login(seedEmail, seedPassword, "device-aaaaaaaa")
		profile := map[string]any{"name": "Demo Trader", "phone": "+44 20 7946 0000", "country": "GB", "city": "London", "language": "en", "timezone": "Europe/London"}
		code, body := e.do("PUT", "/client-api/me", call{token: tok}, profile)
		if code != http.StatusForbidden || body["action"] != "contact_change" {
			t.Fatalf("phone change without step-up = %d %v", code, body)
		}
		profile["city"] = "Manchester"
		profile["phone"] = seedProfile.Phone
		if code, body := e.do("PUT", "/client-api/me", call{token: tok}, profile); code != http.StatusOK || body["city"] != "Manchester" {
			t.Fatalf("other fields change freely = %d %v", code, body)
		}
		profile["phone"] = "+44 20 7946 0000"
		up := e.stepUpWith(call{token: tok}, "contact_change", map[string]any{"method": "password", "password": seedPassword})
		code, body = e.do("PUT", "/client-api/me", call{token: tok, stepUp: up}, profile)
		if code != http.StatusOK || body["phone"] != "+44 20 7946 0000" || body["withdrawalsHeldUntil"] == nil {
			t.Fatalf("phone change with step-up = %d %v", code, body)
		}
		// A first phone number on a profile without one is not a change.
		fresh, _ := e.users.Register(t0, "fresh@example.com", "long-enough-password", Profile{Name: "F"})
		ft := e.login(fresh.Email, "long-enough-password", "device-dddddddd")
		if code, body := e.do("PUT", "/client-api/me", call{token: ft}, map[string]any{"name": "F", "phone": "+1 555 0100"}); code != http.StatusOK {
			t.Fatalf("adding a first phone = %d %v", code, body)
		}
	})
}

func TestPasskeyRegistrationOptionsNeedStepUp(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		tok := e.login(seedEmail, seedPassword, "device-aaaaaaaa")
		if code, body := e.do("POST", "/client-api/security/passkeys/options", call{token: tok}, nil); code != http.StatusForbidden || body["action"] != "passkey_change" {
			t.Fatalf("passkey options without step-up = %d %v", code, body)
		}
		up := e.stepUpWith(call{token: tok}, "passkey_change", map[string]any{"method": "password", "password": seedPassword})
		code, body := e.do("POST", "/client-api/security/passkeys/options", call{token: tok, stepUp: up}, nil)
		if code != http.StatusOK || body["challengeId"] == nil {
			t.Fatalf("passkey options = %d %v", code, body)
		}
		pk := body["publicKey"].(map[string]any)
		if rp := pk["rp"].(map[string]any); rp["id"] != "localhost" {
			t.Fatalf("rp = %v", rp)
		}
		sel := pk["authenticatorSelection"].(map[string]any)
		if sel["residentKey"] != "required" || sel["userVerification"] != "required" {
			t.Fatalf("a passkey must be discoverable and user-verified: %v", sel)
		}
		// A registration finished by someone else's session is refused.
		other, _ := e.users.Register(t0, "other@example.com", "long-enough-password", Profile{})
		ot := e.login(other.Email, "long-enough-password", "device-cccccccc")
		if code, _ := e.do("POST", "/client-api/security/passkeys", call{token: ot}, map[string]any{"challengeId": body["challengeId"], "credential": map[string]any{}}); code != http.StatusBadRequest {
			t.Fatal("another user's ceremony must not complete")
		}
		if code, _ := e.do("PATCH", "/client-api/security/passkeys/1", call{token: ot}, map[string]any{"name": "x"}); code != http.StatusNotFound {
			t.Fatal("renaming a passkey that is not yours is 404")
		}
		// Passwordless sign-in options are public and carry no user.
		code, body = e.do("POST", "/client-api/login/passkey/options", call{}, nil)
		if code != http.StatusOK || body["challengeId"] == nil {
			t.Fatalf("passkey sign-in options = %d %v", code, body)
		}
		if allow, ok := body["publicKey"].(map[string]any)["allowCredentials"]; ok && allow != nil {
			t.Fatalf("discoverable sign-in lists no credentials: %v", allow)
		}
	})
}

func TestNotificationsAreScopedAndMarkable(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		tok := e.login(seedEmail, seedPassword, "device-aaaaaaaa")
		e.login(seedEmail, seedPassword, "device-bbbbbbbb") // raises an alert
		_, body := e.do("GET", "/client-api/notifications", call{token: tok}, nil)
		if body["unread"] != 1.0 {
			t.Fatalf("notifications = %v", body)
		}
		id := body["items"].([]any)[0].(map[string]any)["id"].(float64)
		other, _ := e.users.Register(t0, "other@example.com", "long-enough-password", Profile{})
		ot := e.login(other.Email, "long-enough-password", "device-cccccccc")
		e.do("POST", "/client-api/notifications/read", call{token: ot}, map[string]any{"ids": []int64{int64(id)}})
		if _, body := e.do("GET", "/client-api/notifications", call{token: tok}, nil); body["unread"] != 1.0 {
			t.Fatal("another user cannot mark my notifications read")
		}
		e.do("POST", "/client-api/notifications/read", call{token: tok}, map[string]any{})
		if _, body := e.do("GET", "/client-api/notifications", call{token: tok}, nil); body["unread"] != 0.0 {
			t.Fatalf("mark all read = %v", body)
		}
		if _, body := e.do("GET", "/client-api/notifications", call{token: ot}, nil); len(body["items"].([]any)) != 0 {
			t.Fatal("notifications leaked across users")
		}
	})
}

func TestSecurityKeyRequiredWithDatabase(t *testing.T) {
	t.Setenv("SECURITY_KEY", "")
	if _, err := loadSecurityKey(true); err == nil {
		t.Fatal("a database deployment must refuse to start without SECURITY_KEY")
	}
	if k, err := loadSecurityKey(false); err != nil || len(k) != 32 {
		t.Fatal("in-memory runs get a key for the run")
	}
	t.Setenv("SECURITY_KEY", "short")
	if _, err := loadSecurityKey(true); err == nil {
		t.Fatal("a short key is refused")
	}
	t.Setenv("SECURITY_KEY", strings.Repeat("0", 64))
	if k, err := loadSecurityKey(true); err != nil || len(k) != 32 {
		t.Fatalf("64 hex characters = %v", err)
	}
}

// A session records the client's own address, never the platform's: a
// gateway signing in for a browser without naming it, the edge, a loopback
// caller. Those would show in the devices list as the person's location.
func TestSessionKeepsOnlyAClientsAddress(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		want := map[string]string{}
		for i, ip := range []string{"203.0.113.9", "172.18.0.5", "10.0.0.3", "127.0.0.1", "169.254.1.1", "::1"} {
			code, body := e.do("POST", "/client-api/login", call{ip: ip, device: "device-" + strconv.Itoa(10000000+i)},
				map[string]any{"email": seedEmail, "password": seedPassword, "rememberMe": true})
			token, _ := body["accessToken"].(string)
			if code != http.StatusOK || token == "" {
				t.Fatalf("login from %s = %d %v", ip, code, body)
			}
			if ip == "203.0.113.9" {
				want[sessionPublicID(token)] = ip
			} else {
				want[sessionPublicID(token)] = ""
			}
		}
		lister := e.login(seedEmail, seedPassword, "device-lister00")
		seen := 0
		for _, s := range e.list("GET", "/client-api/security/sessions", call{token: lister}) {
			id, _ := s["id"].(string)
			expected, ok := want[id]
			if !ok {
				continue
			}
			seen++
			if got, _ := s["ip"].(string); got != expected {
				t.Errorf("session %s: ip %q, want %q", id, got, expected)
			}
		}
		if seen != len(want) {
			t.Fatalf("listed %d of %d sessions", seen, len(want))
		}
	})
}
