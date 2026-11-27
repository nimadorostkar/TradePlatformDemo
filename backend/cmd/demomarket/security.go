package main

// Identity and account security for the client portal (BrokerOS blueprint,
// Client Area → Profile & Security):
//
//   - sign-in with a generic answer for every failure and a progressive lock
//     per email and per address; a second factor when the user has one
//     (authenticator app, passkey, or a recovery code), or a passkey alone
//   - step-up: a fresh confirmation, bound to one action on one session for
//     a few minutes, before a withdrawal or a change to how the account signs
//     in or is contacted
//   - a withdrawal hold after such a change, and an alert for each one and
//     for a sign-in from a new device
//   - sessions and devices the user can see and sign out, and an append-only
//     activity log of security and money actions
//
// Ephemeral state (second-factor waits, passkey challenges, spent step-up
// tokens, throttles) lives in this process: one demomarket serves the CRM,
// and a restart only means starting that step again.

import (
	"bytes"
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math"
	"net"
	"net/http"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/webauthn"
)

// stepUpActions are what a step-up can be for, with how the confirmation
// dialog names them.
var stepUpActions = map[string]string{
	"withdrawal":          "Withdraw funds",
	"mfa_change":          "Change two-step verification",
	"passkey_change":      "Add or remove a passkey",
	"sessions_revoke":     "Sign out your other devices",
	"contact_change":      "Change your phone number",
	"bank_account_change": "Add or remove a bank account",
	"partner_payout":      "Change where your partner rebates are paid",
}

const (
	mfaChallengeTTL = 5 * time.Minute
	ceremonyTTL     = 5 * time.Minute
	maxMFAAttempts  = 5
	webauthnBody    = 64 << 10 // attestation objects can be a few KB
)

type securityService struct {
	users     UserStore
	keys      keyring
	wa        *webauthn.WebAuthn // nil when passkeys cannot work here (no domain)
	rpID      string
	brand     string
	holdFor   time.Duration
	mail      *mailer
	portalURL string
	write     func(w http.ResponseWriter, status int, v any)
	bearer    func(r *http.Request) string

	loginEmail *throttle // per email, registered or not
	loginIP    *throttle // per public address
	codes      *throttle // per user: second-factor, step-up and password guesses

	challenges *ephemeral[mfaChallenge]
	ceremonies *ephemeral[ceremony]
	spent      *ephemeral[bool]  // step-up nonces already used
	totpUsed   *ephemeral[int64] // last accepted TOTP step per user (no replays)
	touched    *ephemeral[bool]  // sessions whose last-seen was written recently

	sharedDemo string // the shared demo account's email (shared_demo.go), or ""
}

// mfaChallenge is a sign-in whose password was right, waiting for its
// second factor.
type mfaChallenge struct {
	userID   int64
	meta     SessionMeta
	attempts int
	passkey  *webauthn.SessionData
}

// ceremony is a passkey registration or assertion in flight.
type ceremony struct {
	userID  int64  // 0 for a passkey sign-in, where the user is not known yet
	purpose string // register | login | step-up
	action  string // the step-up action
	session webauthn.SessionData
}

func newSecurityService(users UserStore, persistent bool, write func(http.ResponseWriter, int, any), bearer func(*http.Request) string) (*securityService, error) {
	master, err := loadSecurityKey(persistent)
	if err != nil {
		return nil, err
	}
	hours := 24.0
	if v := strings.TrimSpace(os.Getenv("WITHDRAWAL_HOLD_HOURS")); v != "" {
		if hours, err = strconv.ParseFloat(v, 64); err != nil || hours < 0 || hours > 24*30 {
			return nil, fmt.Errorf("WITHDRAWAL_HOLD_HOURS must be 0–720, got %q", v)
		}
	}
	brand := strings.TrimSpace(os.Getenv("BRAND_NAME"))
	if brand == "" {
		brand = "XFIV"
	}
	s := &securityService{
		users: users, keys: keyring{master: master}, brand: brand,
		holdFor: time.Duration(hours * float64(time.Hour)), mail: loadMailer(),
		write: write, bearer: bearer,
		loginEmail: newThrottle(5, time.Minute, 30*time.Minute),
		loginIP:    newThrottle(30, time.Minute, 30*time.Minute),
		codes:      newThrottle(5, time.Minute, 30*time.Minute),
		challenges: newEphemeral[mfaChallenge](), ceremonies: newEphemeral[ceremony](),
		spent: newEphemeral[bool](), totpUsed: newEphemeral[int64](), touched: newEphemeral[bool](),
	}
	s.rpID = strings.TrimSpace(os.Getenv("WEBAUTHN_RP_ID"))
	if s.rpID == "" {
		s.rpID = "client.xfiv.com"
	}
	origins := splitList(os.Getenv("WEBAUTHN_ORIGINS"))
	if len(origins) == 0 {
		origins = []string{"https://" + s.rpID}
	}
	s.portalURL = strings.TrimSpace(os.Getenv("PORTAL_URL"))
	if s.portalURL == "" {
		s.portalURL = origins[0]
	}
	// WebAuthn needs a domain name; an address-only deployment goes without.
	if net.ParseIP(s.rpID) == nil {
		s.wa, err = webauthn.New(&webauthn.Config{RPID: s.rpID, RPDisplayName: brand, RPOrigins: origins})
		if err != nil {
			return nil, fmt.Errorf("passkeys: %w", err)
		}
	}
	return s, nil
}

// loadSecurityKey reads SECURITY_KEY (64+ hex characters). A deployment with
// a database must have one — the authenticator secrets it seals have to
// survive a restart; a laptop without one gets a key for this run only.
func loadSecurityKey(persistent bool) ([]byte, error) {
	raw := strings.TrimSpace(os.Getenv("SECURITY_KEY"))
	if raw == "" {
		if persistent {
			return nil, errors.New("SECURITY_KEY is not set (64 hex characters; deploy/deploy.sh creates one)")
		}
		log.Printf("security: SECURITY_KEY not set — using a key for this run only (in-memory users)")
		return randomBytes(32), nil
	}
	key, err := hex.DecodeString(raw)
	if err != nil || len(key) < 32 {
		return nil, errors.New("SECURITY_KEY must be at least 64 hex characters")
	}
	return key, nil
}

func splitList(s string) []string {
	var out []string
	for _, part := range strings.Split(s, ",") {
		if p := strings.TrimSpace(part); p != "" {
			out = append(out, p)
		}
	}
	return out
}

// ── Plumbing ────────────────────────────────────────────────────────────────

func (s *securityService) mount(mux *http.ServeMux) {
	// Sign-in
	mux.HandleFunc("POST /client-api/login", s.login)
	mux.HandleFunc("POST /client-api/login/mfa", s.loginMFA)
	mux.HandleFunc("POST /client-api/login/mfa/passkey", s.loginMFAPasskeyOptions)
	mux.HandleFunc("POST /client-api/login/passkey/options", s.passkeyLoginOptions)
	mux.HandleFunc("POST /client-api/login/passkey", s.passkeyLogin)
	mux.HandleFunc("POST /client-api/logout", s.logout)
	// Profile and password
	mux.HandleFunc("GET /client-api/me", s.me)
	mux.HandleFunc("PUT /client-api/me", s.updateMe)
	mux.HandleFunc("PATCH /client-api/me", s.updateMe)
	mux.HandleFunc("POST /client-api/password", s.changePassword)
	// Step-up
	mux.HandleFunc("POST /client-api/step-up", s.stepUp)
	mux.HandleFunc("POST /client-api/step-up/passkey", s.stepUpPasskeyOptions)
	// Security page
	mux.HandleFunc("GET /client-api/security", s.overview)
	mux.HandleFunc("GET /client-api/security/sessions", s.sessions)
	mux.HandleFunc("DELETE /client-api/security/sessions/{id}", s.revokeSession)
	mux.HandleFunc("POST /client-api/security/sessions/revoke-others", s.revokeOthers)
	mux.HandleFunc("GET /client-api/security/activity", s.activity)
	mux.HandleFunc("POST /client-api/security/totp/setup", s.totpSetup)
	mux.HandleFunc("POST /client-api/security/totp/enable", s.totpEnable)
	mux.HandleFunc("POST /client-api/security/totp/disable", s.totpDisable)
	mux.HandleFunc("POST /client-api/security/recovery-codes", s.regenerateRecoveryCodes)
	mux.HandleFunc("GET /client-api/security/passkeys", s.listPasskeys)
	mux.HandleFunc("POST /client-api/security/passkeys/options", s.passkeyRegisterOptions)
	mux.HandleFunc("POST /client-api/security/passkeys", s.passkeyRegister)
	mux.HandleFunc("PATCH /client-api/security/passkeys/{id}", s.renamePasskey)
	mux.HandleFunc("DELETE /client-api/security/passkeys/{id}", s.deletePasskey)
	// Notifications
	mux.HandleFunc("GET /client-api/notifications", s.notifications)
	mux.HandleFunc("POST /client-api/notifications/read", s.markRead)
	mux.HandleFunc("GET /client-api/notifications/preferences", func(w http.ResponseWriter, r *http.Request) {
		if u, _, ok := s.auth(w, r); ok {
			s.writePrefs(w, r, u)
		}
	})
	mux.HandleFunc("PUT /client-api/notifications/preferences", s.setPrefs)
}

func (s *securityService) err(w http.ResponseWriter, status int, code, msg string) {
	s.write(w, status, map[string]any{"error": msg, "code": code})
}

func (s *securityService) storeFailed(w http.ResponseWriter, what string, err error) {
	log.Printf("security: %s: %v", what, err)
	s.err(w, http.StatusInternalServerError, "store_unavailable", "user store unavailable")
}

func decodeLimit(w http.ResponseWriter, r *http.Request, v any, limit int64) bool {
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, limit)).Decode(v); err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(`{"error":"invalid JSON"}`))
		return false
	}
	return true
}

// auth resolves the bearer to its user and records that the session is in
// use (at most once a minute per session).
func (s *securityService) auth(w http.ResponseWriter, r *http.Request) (*User, string, bool) {
	token := s.bearer(r)
	u, ok := s.users.UserBySession(r.Context(), token)
	if !ok {
		w.WriteHeader(http.StatusUnauthorized)
		return nil, "", false
	}
	s.touch(r, token)
	return u, token, true
}

func (s *securityService) touch(r *http.Request, token string) {
	h := hashToken(token)
	if _, recent := s.touched.get(h); recent {
		return
	}
	s.touched.put(h, true, time.Minute)
	ip := clientIP(r)
	if !publicIP(ip) {
		ip = ""
	}
	if err := s.users.TouchSession(r.Context(), token, ip); err != nil {
		log.Printf("security: touch session: %v", err)
	}
}

// meta describes the session a sign-in creates. Like touch(), it keeps only a
// client's own address: the platform's (a gateway signing in without naming
// its browser, the edge, a loopback health check) says nothing about where
// the person is, and the devices list would show it as theirs.
func (s *securityService) meta(r *http.Request, method string, remember bool) SessionMeta {
	ip := clientIP(r)
	if !publicIP(ip) {
		ip = ""
	}
	return SessionMeta{IP: ip, UserAgent: requestUserAgent(r), DeviceKey: deviceKey(r), AuthMethod: method, Remember: remember}
}

// audit appends to the user's activity log. A failure is logged, never
// surfaced: the action it records has already happened.
func (s *securityService) audit(r *http.Request, userID int64, kind string, detail map[string]any) {
	e := AuditEvent{UserID: userID, Kind: kind, Detail: detail}
	if r != nil {
		e.IP, e.UserAgent = clientIP(r), requestUserAgent(r)
	}
	ctx := context.Background()
	if r != nil {
		ctx = r.Context()
	}
	if err := s.users.AppendAudit(ctx, e); err != nil {
		log.Printf("security: audit %s for user %d: %v", kind, userID, err)
	}
}

func (s *securityService) alert(r *http.Request, u *User, title, body phrase) {
	s.notifyPhrase(r.Context(), u, "security", title, body, "/security")
}

// hold pauses withdrawals after a change to how the account signs in or is
// contacted, so a takeover cannot change the password and empty the account
// in the same minute.
func (s *securityService) hold(r *http.Request, u *User, reason string) *time.Time {
	if s.holdFor <= 0 {
		return nil
	}
	until := time.Now().Add(s.holdFor).UTC().Truncate(time.Second)
	if err := s.users.HoldWithdrawals(r.Context(), u.ID, until); err != nil {
		log.Printf("security: hold withdrawals for user %d: %v", u.ID, err)
		return nil
	}
	s.audit(r, u.ID, "withdrawal_hold", map[string]any{"until": until, "reason": reason})
	return &until
}

func (s *securityService) tooMany(w http.ResponseWriter, wait time.Duration, what string) {
	secs := int(math.Ceil(wait.Seconds()))
	w.Header().Set("Retry-After", strconv.Itoa(secs))
	mins := int(math.Ceil(wait.Minutes()))
	unit := "minutes"
	if mins == 1 {
		unit = "minute"
	}
	s.write(w, http.StatusTooManyRequests, map[string]any{
		"error": fmt.Sprintf("Too many %s. Try again in %d %s.", what, mins, unit), "code": "rate_limited", "retryAfter": secs,
	})
}

// ── Passkey users ───────────────────────────────────────────────────────────

type waUser struct {
	handle  []byte
	name    string
	display string
	creds   []webauthn.Credential
}

func (u *waUser) WebAuthnID() []byte                         { return u.handle }
func (u *waUser) WebAuthnName() string                       { return u.name }
func (u *waUser) WebAuthnDisplayName() string                { return u.display }
func (u *waUser) WebAuthnCredentials() []webauthn.Credential { return u.creds }

// userHandle is the opaque id passkeys carry for a user: keyed, so it says
// nothing about the account number, and stable without being stored.
func (s *securityService) userHandle(userID int64) []byte {
	return s.keys.mac("webauthn-user", strconv.FormatInt(userID, 10))[:32]
}

func (s *securityService) waUser(ctx context.Context, u *User) (*waUser, []Passkey, error) {
	pks, err := s.users.Passkeys(ctx, u.ID)
	if err != nil {
		return nil, nil, err
	}
	creds := make([]webauthn.Credential, len(pks))
	for i, p := range pks {
		creds[i] = p.Credential
	}
	display := u.Name
	if display == "" {
		display = u.Email
	}
	return &waUser{handle: s.userHandle(u.ID), name: u.Email, display: display, creds: creds}, pks, nil
}

// savePasskeyUse stores the counter and flags a successful assertion updated.
func (s *securityService) savePasskeyUse(r *http.Request, u *User, pks []Passkey, cred *webauthn.Credential) {
	for _, p := range pks {
		if bytes.Equal(p.Credential.ID, cred.ID) {
			if err := s.users.UpdatePasskeyCredential(r.Context(), p.ID, *cred); err != nil {
				log.Printf("security: passkey use for user %d: %v", u.ID, err)
			}
			if cred.Authenticator.CloneWarning {
				s.audit(r, u.ID, "passkey_clone_warning", map[string]any{"passkey": p.Name})
			}
			return
		}
	}
}

// ── Second factors ──────────────────────────────────────────────────────────

// secondFactors lists what the user can give after their password; empty
// when they have set none up.
func (s *securityService) secondFactors(ctx context.Context, u *User) ([]string, error) {
	var methods []string
	m, err := s.users.MFA(ctx, u.ID)
	if err != nil {
		return nil, err
	}
	if m.TOTPSecret != "" {
		methods = append(methods, "totp")
	}
	if s.wa != nil {
		pks, err := s.users.Passkeys(ctx, u.ID)
		if err != nil {
			return nil, err
		}
		if len(pks) > 0 {
			methods = append(methods, "passkey")
		}
	}
	if len(methods) > 0 && m.RecoveryLeft > 0 {
		methods = append(methods, "recovery")
	}
	return methods, nil
}

// stepUpMethods: the strongest the user has, or their password when they have
// no second factor yet.
func (s *securityService) stepUpMethods(ctx context.Context, u *User) ([]string, error) {
	factors, err := s.secondFactors(ctx, u)
	if err != nil {
		return nil, err
	}
	var out []string
	for _, f := range factors {
		if f != "recovery" {
			out = append(out, f)
		}
	}
	if len(out) == 0 {
		out = []string{"password"}
	}
	return out, nil
}

func (s *securityService) checkTOTP(ctx context.Context, u *User, code string) (bool, error) {
	m, err := s.users.MFA(ctx, u.ID)
	if err != nil || m.TOTPSecret == "" {
		return false, err
	}
	secret, err := s.keys.open("totp", m.TOTPSecret)
	if err != nil {
		return false, err
	}
	step := verifyTOTP(secret, code, time.Now())
	if step < 0 {
		return false, nil
	}
	key := strconv.FormatInt(u.ID, 10)
	if last, ok := s.totpUsed.get(key); ok && step <= last {
		return false, nil // the same code twice: a replay
	}
	s.totpUsed.put(key, step, 3*totpPeriod*time.Second)
	return true, nil
}

// checkPasskeyAssertion verifies a passkey answer for a known user against a
// ceremony's session data.
func (s *securityService) checkPasskeyAssertion(r *http.Request, u *User, session webauthn.SessionData, credential json.RawMessage) bool {
	if s.wa == nil || len(credential) == 0 {
		return false
	}
	parsed, err := protocol.ParseCredentialRequestResponseBytes(credential)
	if err != nil {
		return false
	}
	wu, pks, err := s.waUser(r.Context(), u)
	if err != nil {
		return false
	}
	cred, err := s.wa.ValidateLogin(wu, session, parsed)
	if err != nil {
		return false
	}
	s.savePasskeyUse(r, u, pks, cred)
	return true
}

// ── Sign-in ─────────────────────────────────────────────────────────────────

func (s *securityService) badCredentials(w http.ResponseWriter) {
	s.err(w, http.StatusUnauthorized, "invalid_credentials", "Incorrect email or password.")
}

func (s *securityService) login(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email      string `json:"email"`
		Password   string `json:"password"`
		RememberMe *bool  `json:"rememberMe"`
	}
	if !decode(w, r, &req) {
		return
	}
	// The gateway's /crmlogin always says; a caller that does not gets the
	// long session the CRM has always issued.
	remember := req.RememberMe == nil || *req.RememberMe
	now := time.Now()
	emailKey := "e:" + normalizeEmail(req.Email)
	ipKey := ""
	if ip := clientIP(r); publicIP(ip) {
		ipKey = "i:" + ip
	}
	wait := s.loginEmail.wait(emailKey, now)
	if ipKey != "" {
		wait = max(wait, s.loginIP.wait(ipKey, now))
	}
	if wait > 0 {
		s.tooMany(w, wait, "sign-in attempts")
		return
	}
	u, err := s.users.VerifyPassword(r.Context(), req.Email, req.Password)
	if err != nil {
		if errors.Is(err, errBadCredentials) || errors.Is(err, errDisabled) {
			s.loginEmail.fail(emailKey, now)
			if ipKey != "" {
				s.loginIP.fail(ipKey, now)
			}
			if u != nil {
				s.audit(r, u.ID, "sign_in_failed", map[string]any{"reason": "password", "device": deviceLabel(requestUserAgent(r))})
			}
			s.badCredentials(w)
			return
		}
		s.storeFailed(w, "login", err)
		return
	}
	s.loginEmail.reset(emailKey)
	factors, err := s.secondFactors(r.Context(), u)
	if err != nil {
		s.storeFailed(w, "login", err)
		return
	}
	if len(factors) > 0 {
		// No accessToken in this answer: a caller that cannot ask for the
		// second factor (the gateway's /crmlogin) fails closed.
		token := randomToken()
		s.challenges.put(token, mfaChallenge{userID: u.ID, meta: s.meta(r, "password", remember)}, mfaChallengeTTL)
		s.write(w, http.StatusOK, map[string]any{"mfaRequired": true, "mfaToken": token, "methods": factors})
		return
	}
	s.finishSignIn(w, r, u, s.meta(r, "password", remember))
}

func (s *securityService) finishSignIn(w http.ResponseWriter, r *http.Request, u *User, meta SessionMeta) {
	token, err := s.users.CreateSession(r.Context(), u.ID, meta)
	if err != nil {
		s.storeFailed(w, "create session", err)
		return
	}
	device := deviceLabel(meta.UserAgent)
	s.audit(r, u.ID, "sign_in", map[string]any{"method": meta.AuthMethod, "device": device})
	isNew, hadOthers, err := s.users.SeenDevice(r.Context(), u.ID, meta.DeviceKey)
	if err != nil {
		log.Printf("security: seen device for user %d: %v", u.ID, err)
	} else if isNew && hadOthers {
		s.audit(r, u.ID, "new_device", map[string]any{"device": device})
		var where any = meta.IP
		if meta.IP == "" || !publicIP(meta.IP) {
			where = say("an unrecognised address")
		}
		s.alert(r, u, say("New sign-in to your account"),
			say("Someone signed in to your {brand} account from a new device ({device}, {where}) at {time} UTC. If it was you, there is nothing to do. If not, change your password now and sign out your other devices under Security.",
				"brand", s.brand, "device", device, "where", where, "time", time.Now().UTC().Format("2 Jan 2006 15:04")))
	}
	s.write(w, http.StatusOK, map[string]string{"accessToken": token})
}

func (s *securityService) loginMFA(w http.ResponseWriter, r *http.Request) {
	var req struct {
		MFAToken   string          `json:"mfaToken"`
		Method     string          `json:"method"`
		Code       string          `json:"code"`
		Credential json.RawMessage `json:"credential"`
	}
	if !decodeLimit(w, r, &req, webauthnBody) {
		return
	}
	ch, ok := s.challenges.get(req.MFAToken)
	if !ok {
		s.err(w, http.StatusUnauthorized, "mfa_expired", "This sign-in has expired. Enter your email and password again.")
		return
	}
	u, ok := s.users.UserByID(r.Context(), ch.userID)
	if !ok || !u.Enabled {
		s.challenges.take(req.MFAToken)
		s.err(w, http.StatusUnauthorized, "mfa_expired", "This sign-in has expired. Enter your email and password again.")
		return
	}
	key := "u:" + strconv.FormatInt(u.ID, 10)
	now := time.Now()
	if wait := s.codes.wait(key, now); wait > 0 {
		s.tooMany(w, wait, "attempts")
		return
	}
	var passed bool
	var err error
	switch req.Method {
	case "totp":
		passed, err = s.checkTOTP(r.Context(), u, req.Code)
	case "recovery":
		passed, err = s.users.ConsumeRecoveryCode(r.Context(), u.ID, s.keys.recoveryHash(u.ID, req.Code))
		if passed {
			m, _ := s.users.MFA(r.Context(), u.ID)
			s.audit(r, u.ID, "recovery_code_used", map[string]any{"remaining": m.RecoveryLeft})
			s.alert(r, u, say("A recovery code was used"),
				say("A recovery code was used to sign in to your {brand} account. You have {n} left; create new ones under Security if you are running low.", "brand", s.brand, "n", m.RecoveryLeft))
		}
	case "passkey":
		passed = ch.passkey != nil && s.checkPasskeyAssertion(r, u, *ch.passkey, req.Credential)
	default:
		s.err(w, http.StatusBadRequest, "invalid_method", "Choose how to confirm it is you.")
		return
	}
	if err != nil {
		s.storeFailed(w, "second factor", err)
		return
	}
	if !passed {
		s.codes.fail(key, now)
		s.audit(r, u.ID, "sign_in_failed", map[string]any{"reason": req.Method})
		s.challenges.update(req.MFAToken, func(c *mfaChallenge) { c.attempts++; c.passkey = nil })
		if c, ok := s.challenges.get(req.MFAToken); ok && c.attempts >= maxMFAAttempts {
			s.challenges.take(req.MFAToken)
		}
		msg := "That code is not right. Check it and try again."
		if req.Method == "passkey" {
			msg = "That passkey could not be verified. Try again or use another method."
		}
		s.err(w, http.StatusUnauthorized, "mfa_invalid", msg)
		return
	}
	s.challenges.take(req.MFAToken)
	s.codes.reset(key)
	meta := ch.meta
	meta.AuthMethod = "password+" + req.Method
	s.finishSignIn(w, r, u, meta)
}

// loginMFAPasskeyOptions starts a passkey assertion as the second factor.
func (s *securityService) loginMFAPasskeyOptions(w http.ResponseWriter, r *http.Request) {
	var req struct {
		MFAToken string `json:"mfaToken"`
	}
	if !decode(w, r, &req) {
		return
	}
	ch, ok := s.challenges.get(req.MFAToken)
	u, found := s.users.UserByID(r.Context(), ch.userID)
	if !ok || !found || s.wa == nil {
		s.err(w, http.StatusUnauthorized, "mfa_expired", "This sign-in has expired. Enter your email and password again.")
		return
	}
	wu, _, err := s.waUser(r.Context(), u)
	if err != nil {
		s.storeFailed(w, "passkey options", err)
		return
	}
	if len(wu.creds) == 0 {
		s.err(w, http.StatusBadRequest, "no_passkeys", "There is no passkey on this account.")
		return
	}
	assertion, session, err := s.wa.BeginLogin(wu, webauthn.WithUserVerification(protocol.VerificationPreferred))
	if err != nil {
		s.storeFailed(w, "passkey options", err)
		return
	}
	s.challenges.update(req.MFAToken, func(c *mfaChallenge) { c.passkey = session })
	s.write(w, http.StatusOK, map[string]any{"publicKey": assertion.Response})
}

// passkeyLoginOptions starts a passkey sign-in with no email: the browser
// offers the passkeys it holds for this site.
func (s *securityService) passkeyLoginOptions(w http.ResponseWriter, r *http.Request) {
	if s.wa == nil {
		s.err(w, http.StatusNotFound, "passkeys_unavailable", "Passkeys are not available here.")
		return
	}
	assertion, session, err := s.wa.BeginDiscoverableLogin(webauthn.WithUserVerification(protocol.VerificationRequired))
	if err != nil {
		s.storeFailed(w, "passkey sign-in options", err)
		return
	}
	id := randomToken()
	s.ceremonies.put(id, ceremony{purpose: "login", session: *session}, ceremonyTTL)
	s.write(w, http.StatusOK, map[string]any{"challengeId": id, "publicKey": assertion.Response})
}

func (s *securityService) passkeyLogin(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ChallengeID string          `json:"challengeId"`
		Credential  json.RawMessage `json:"credential"`
		RememberMe  bool            `json:"rememberMe"`
	}
	if !decodeLimit(w, r, &req, webauthnBody) {
		return
	}
	now := time.Now()
	ipKey := ""
	if ip := clientIP(r); publicIP(ip) {
		ipKey = "i:" + ip
	}
	if wait := s.loginIP.wait(ipKey, now); ipKey != "" && wait > 0 {
		s.tooMany(w, wait, "sign-in attempts")
		return
	}
	c, ok := s.ceremonies.take(req.ChallengeID)
	if !ok || c.purpose != "login" || s.wa == nil {
		s.err(w, http.StatusUnauthorized, "passkey_expired", "The passkey request expired. Try again.")
		return
	}
	failed := func() {
		if ipKey != "" {
			s.loginIP.fail(ipKey, now)
		}
		s.err(w, http.StatusUnauthorized, "passkey_invalid", "That passkey could not be verified. Try again, or sign in with your email and password.")
	}
	parsed, err := protocol.ParseCredentialRequestResponseBytes(req.Credential)
	if err != nil {
		failed()
		return
	}
	var user *User
	var pks []Passkey
	handler := func(rawID, userHandle []byte) (webauthn.User, error) {
		pk, ok := s.users.PasskeyByCredentialID(r.Context(), rawID)
		if !ok {
			return nil, errors.New("unknown passkey")
		}
		u, ok := s.users.UserByID(r.Context(), pk.UserID)
		if !ok || !u.Enabled {
			return nil, errors.New("account unavailable")
		}
		wu, list, err := s.waUser(r.Context(), u)
		if err != nil {
			return nil, err
		}
		if !bytes.Equal(userHandle, wu.handle) {
			return nil, errors.New("passkey does not belong to this account")
		}
		user, pks = u, list
		return wu, nil
	}
	_, cred, err := s.wa.ValidatePasskeyLogin(handler, c.session, parsed)
	if err != nil || user == nil {
		failed()
		return
	}
	s.savePasskeyUse(r, user, pks, cred)
	s.finishSignIn(w, r, user, s.meta(r, "passkey", req.RememberMe))
}

func (s *securityService) logout(w http.ResponseWriter, r *http.Request) {
	u, token, ok := s.auth(w, r)
	if !ok {
		return
	}
	if err := s.users.RevokeSession(r.Context(), u.ID, sessionPublicID(token)); err != nil && !errors.Is(err, errNotFound) {
		s.storeFailed(w, "logout", err)
		return
	}
	s.audit(r, u.ID, "sign_out", nil)
	w.WriteHeader(http.StatusNoContent)
}

// ── Step-up ─────────────────────────────────────────────────────────────────

// requireStepUp lets the request through when it carries a valid, unspent
// step-up token (X-Step-Up) for this action, user and session. Otherwise it
// answers 403 step_up_required and the client asks the person to confirm.
func (s *securityService) requireStepUp(w http.ResponseWriter, r *http.Request, u *User, token, action string) bool {
	if raw := r.Header.Get("X-Step-Up"); raw != "" {
		c, ok := s.keys.parseStepUp(raw, time.Now())
		if ok && c.UserID == u.ID && c.Action == action && c.Session == sessionPublicID(token) {
			if _, used := s.spent.get(c.Nonce); !used {
				s.spent.put(c.Nonce, true, stepUpTTL+time.Minute)
				return true
			}
		}
	}
	methods, err := s.stepUpMethods(r.Context(), u)
	if err != nil {
		s.storeFailed(w, "step-up", err)
		return false
	}
	s.write(w, http.StatusForbidden, map[string]any{
		"error": "Confirm it is you to continue.", "code": "step_up_required",
		"action": action, "actionLabel": stepUpActions[action], "methods": methods,
	})
	return false
}

func (s *securityService) stepUp(w http.ResponseWriter, r *http.Request) {
	u, token, ok := s.auth(w, r)
	if !ok {
		return
	}
	var req struct {
		Action      string          `json:"action"`
		Method      string          `json:"method"`
		Code        string          `json:"code"`
		Password    string          `json:"password"`
		ChallengeID string          `json:"challengeId"`
		Credential  json.RawMessage `json:"credential"`
	}
	if !decodeLimit(w, r, &req, webauthnBody) {
		return
	}
	if _, known := stepUpActions[req.Action]; !known {
		s.err(w, http.StatusBadRequest, "invalid_action", "Unknown action.")
		return
	}
	key := "u:" + strconv.FormatInt(u.ID, 10)
	now := time.Now()
	if wait := s.codes.wait(key, now); wait > 0 {
		s.tooMany(w, wait, "attempts")
		return
	}
	methods, err := s.stepUpMethods(r.Context(), u)
	if err != nil {
		s.storeFailed(w, "step-up", err)
		return
	}
	if !slices.Contains(methods, req.Method) {
		s.err(w, http.StatusBadRequest, "method_unavailable", "That way of confirming is not set up on your account.")
		return
	}
	var passed bool
	switch req.Method {
	case "password":
		_, verr := s.users.VerifyPassword(r.Context(), u.Email, req.Password)
		passed = verr == nil
	case "totp":
		passed, err = s.checkTOTP(r.Context(), u, req.Code)
	case "passkey":
		c, ok := s.ceremonies.take(req.ChallengeID)
		passed = ok && c.purpose == "step-up" && c.userID == u.ID && c.action == req.Action &&
			s.checkPasskeyAssertion(r, u, c.session, req.Credential)
	}
	if err != nil {
		s.storeFailed(w, "step-up", err)
		return
	}
	if !passed {
		s.codes.fail(key, now)
		s.audit(r, u.ID, "step_up_failed", map[string]any{"action": req.Action, "method": req.Method})
		// 403, not 401: the session is fine, the confirmation was not.
		s.err(w, http.StatusForbidden, "step_up_invalid", "That did not match. Check it and try again.")
		return
	}
	s.codes.reset(key)
	expires := now.Add(stepUpTTL)
	tok := s.keys.issueStepUp(stepUpClaims{UserID: u.ID, Session: sessionPublicID(token), Action: req.Action, Expires: expires.Unix(), Nonce: randomToken()})
	s.audit(r, u.ID, "step_up", map[string]any{"action": req.Action, "method": req.Method})
	s.write(w, http.StatusOK, map[string]any{"token": tok, "expiresAt": expires.UTC()})
}

func (s *securityService) stepUpPasskeyOptions(w http.ResponseWriter, r *http.Request) {
	u, _, ok := s.auth(w, r)
	if !ok {
		return
	}
	var req struct {
		Action string `json:"action"`
	}
	if !decode(w, r, &req) {
		return
	}
	if _, known := stepUpActions[req.Action]; !known || s.wa == nil {
		s.err(w, http.StatusBadRequest, "invalid_action", "Unknown action.")
		return
	}
	wu, _, err := s.waUser(r.Context(), u)
	if err != nil {
		s.storeFailed(w, "step-up options", err)
		return
	}
	if len(wu.creds) == 0 {
		s.err(w, http.StatusBadRequest, "no_passkeys", "There is no passkey on this account.")
		return
	}
	assertion, session, err := s.wa.BeginLogin(wu, webauthn.WithUserVerification(protocol.VerificationRequired))
	if err != nil {
		s.storeFailed(w, "step-up options", err)
		return
	}
	id := randomToken()
	s.ceremonies.put(id, ceremony{userID: u.ID, purpose: "step-up", action: req.Action, session: *session}, ceremonyTTL)
	s.write(w, http.StatusOK, map[string]any{"challengeId": id, "publicKey": assertion.Response})
}

// ── Profile and password ────────────────────────────────────────────────────

func (s *securityService) me(w http.ResponseWriter, r *http.Request) {
	u, _, ok := s.auth(w, r)
	if !ok {
		return
	}
	s.write(w, http.StatusOK, s.meDTO(u))
}

func (s *securityService) updateMe(w http.ResponseWriter, r *http.Request) {
	u, token, ok := s.auth(w, r)
	if !ok {
		return
	}
	var p Profile
	if !decode(w, r, &p) {
		return
	}
	next, err := normalizeProfile(p)
	if err != nil {
		s.write(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if demoDetailsChanged(s, u, next) && s.lockedDemo(w, u) {
		return
	}
	// Changing a phone number already on file is a contact change: it needs
	// a fresh confirmation and pauses withdrawals. Adding the first one is not.
	phoneChanged := u.Phone != "" && next.Phone != u.Phone
	if phoneChanged && !s.requireStepUp(w, r, u, token, "contact_change") {
		return
	}
	updated, err := s.users.UpdateProfile(r.Context(), u.ID, p)
	switch {
	case err == nil:
	case errors.Is(err, errInvalidInput):
		s.write(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	default:
		s.storeFailed(w, "update profile", err)
		return
	}
	if phoneChanged {
		s.audit(r, u.ID, "phone_changed", map[string]any{"to": maskDocument(next.Phone)})
		if until := s.hold(r, u, "phone_changed"); until != nil {
			updated.WithdrawalsHeldUntil = until
		}
		s.alert(r, u, say("Your phone number was changed"),
			say("The phone number on your {brand} account was changed to one ending {last4}. Withdrawals are paused for {hold} as a precaution. If you did not do this, contact support at once.", "brand", s.brand, "last4", lastDigits(next.Phone, 4), "hold", holdPhrase(s.holdFor)))
	} else {
		s.audit(r, u.ID, "profile_updated", nil)
	}
	s.write(w, http.StatusOK, s.meDTO(updated))
}

func (s *securityService) changePassword(w http.ResponseWriter, r *http.Request) {
	u, token, ok := s.auth(w, r)
	if !ok || s.lockedDemo(w, u) {
		return
	}
	var req struct{ CurrentPassword, NewPassword string }
	if !decode(w, r, &req) {
		return
	}
	key := "u:" + strconv.FormatInt(u.ID, 10)
	now := time.Now()
	if wait := s.codes.wait(key, now); wait > 0 {
		s.tooMany(w, wait, "attempts")
		return
	}
	if err := checkNewPassword(req.NewPassword, u.Email); err != nil {
		s.write(w, http.StatusBadRequest, map[string]string{"error": strings.TrimPrefix(err.Error(), "invalid input: ")})
		return
	}
	switch err := s.users.ChangePassword(r.Context(), u.ID, req.CurrentPassword, req.NewPassword, token); {
	case err == nil:
	case errors.Is(err, errBadCredentials):
		s.codes.fail(key, now)
		s.audit(r, u.ID, "password_change_failed", nil)
		s.err(w, http.StatusForbidden, "wrong_password", "Your current password is not right.")
		return
	case errors.Is(err, errInvalidInput):
		s.write(w, http.StatusBadRequest, map[string]string{"error": strings.TrimPrefix(err.Error(), "invalid input: ")})
		return
	default:
		s.storeFailed(w, "change password", err)
		return
	}
	s.codes.reset(key)
	s.audit(r, u.ID, "password_changed", nil)
	until := s.hold(r, u, "password_changed")
	s.alert(r, u, say("Your password was changed"),
		say("The password for your {brand} account was changed and every other device was signed out. Withdrawals are paused for {hold} as a precaution. If you did not do this, contact support at once.", "brand", s.brand, "hold", holdPhrase(s.holdFor)))
	s.write(w, http.StatusOK, map[string]any{"changed": true, "withdrawalsHeldUntil": until})
}

// holdPhrase says how long withdrawals stay paused: "24 hours".
func holdPhrase(d time.Duration) phrase {
	if d <= 0 {
		return say("a short time")
	}
	if h := d.Hours(); h >= 1 {
		if h == 1 {
			return say("1 hour")
		}
		return say("{n} hours", "n", fmt.Sprintf("%g", math.Round(h*10)/10))
	}
	return say("{n} minutes", "n", int(d.Minutes()))
}

func lastDigits(s string, n int) string {
	var digits []rune
	for _, r := range s {
		if r >= '0' && r <= '9' {
			digits = append(digits, r)
		}
	}
	if len(digits) > n {
		digits = digits[len(digits)-n:]
	}
	return string(digits)
}

// ── Withdrawals ─────────────────────────────────────────────────────────────

// allowWithdrawal is the security gate in front of every withdrawal: no hold
// in force, and a step-up for this withdrawal.
func (s *securityService) allowWithdrawal(w http.ResponseWriter, r *http.Request, u *User) bool {
	if u.WithdrawalsHeldUntil != nil && time.Now().Before(*u.WithdrawalsHeldUntil) {
		s.write(w, http.StatusForbidden, map[string]any{
			"error": fmt.Sprintf("Withdrawals are paused until %s UTC after a recent change to how your account signs in or is contacted. This protects you if someone else made the change.",
				u.WithdrawalsHeldUntil.UTC().Format("2 Jan 2006 15:04")),
			"code": "withdrawal_hold", "heldUntil": u.WithdrawalsHeldUntil.UTC(),
		})
		return false
	}
	return s.requireStepUp(w, r, u, s.bearer(r), "withdrawal")
}

// ── Security page ───────────────────────────────────────────────────────────

func (s *securityService) overview(w http.ResponseWriter, r *http.Request) {
	u, _, ok := s.auth(w, r)
	if !ok {
		return
	}
	m, err := s.users.MFA(r.Context(), u.ID)
	if err != nil {
		s.storeFailed(w, "security overview", err)
		return
	}
	pks, err := s.users.Passkeys(r.Context(), u.ID)
	if err != nil {
		s.storeFailed(w, "security overview", err)
		return
	}
	methods, _ := s.stepUpMethods(r.Context(), u)
	var held any
	if u.WithdrawalsHeldUntil != nil && time.Now().Before(*u.WithdrawalsHeldUntil) {
		held = u.WithdrawalsHeldUntil.UTC()
	}
	s.write(w, http.StatusOK, map[string]any{
		"totpEnabled": m.TOTPSecret != "", "recoveryCodesLeft": m.RecoveryLeft,
		"passkeys": len(pks), "passkeysAvailable": s.wa != nil,
		"stepUpMethods": methods, "withdrawalsHeldUntil": held, "holdHours": s.holdFor.Hours(),
	})
}

func (s *securityService) sessions(w http.ResponseWriter, r *http.Request) {
	u, token, ok := s.auth(w, r)
	if !ok {
		return
	}
	list, err := s.users.Sessions(r.Context(), u.ID)
	if err != nil {
		s.storeFailed(w, "sessions", err)
		return
	}
	current := sessionPublicID(token)
	out := make([]map[string]any, 0, len(list))
	for _, si := range list {
		out = append(out, map[string]any{
			"id": si.ID, "device": deviceLabel(si.UserAgent), "ip": si.IP, "method": si.AuthMethod,
			"createdAt": si.CreatedAt, "lastSeenAt": si.LastSeenAt, "expiresAt": si.ExpiresAt, "current": si.ID == current,
		})
	}
	s.write(w, http.StatusOK, out)
}

func (s *securityService) revokeSession(w http.ResponseWriter, r *http.Request) {
	u, _, ok := s.auth(w, r)
	if !ok || s.lockedDemo(w, u) {
		return
	}
	id := r.PathValue("id")
	switch err := s.users.RevokeSession(r.Context(), u.ID, id); {
	case err == nil:
		s.audit(r, u.ID, "session_revoked", map[string]any{"session": id})
		s.write(w, http.StatusOK, map[string]bool{"revoked": true})
	case errors.Is(err, errNotFound):
		s.err(w, http.StatusNotFound, "not_found", "not found")
	default:
		s.storeFailed(w, "revoke session", err)
	}
}

func (s *securityService) revokeOthers(w http.ResponseWriter, r *http.Request) {
	u, token, ok := s.auth(w, r)
	if !ok || s.lockedDemo(w, u) || !s.requireStepUp(w, r, u, token, "sessions_revoke") {
		return
	}
	n, err := s.users.RevokeOtherSessions(r.Context(), u.ID, token)
	if err != nil {
		s.storeFailed(w, "revoke sessions", err)
		return
	}
	s.audit(r, u.ID, "sessions_revoked", map[string]any{"count": n})
	s.write(w, http.StatusOK, map[string]int{"revoked": n})
}

func (s *securityService) activity(w http.ResponseWriter, r *http.Request) {
	u, _, ok := s.auth(w, r)
	if !ok {
		return
	}
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 || limit > 500 {
		limit = 200
	}
	events, err := s.users.AuditEvents(r.Context(), u.ID, limit)
	if err != nil {
		s.storeFailed(w, "activity", err)
		return
	}
	out := make([]map[string]any, 0, len(events))
	for _, e := range events {
		detail := e.Detail
		if detail == nil {
			detail = map[string]any{}
		}
		out = append(out, map[string]any{"id": e.ID, "kind": e.Kind, "ip": e.IP, "device": deviceLabel(e.UserAgent), "detail": detail, "createdAt": e.CreatedAt})
	}
	s.write(w, http.StatusOK, out)
}

// ── Authenticator app ───────────────────────────────────────────────────────

func (s *securityService) totpSetup(w http.ResponseWriter, r *http.Request) {
	u, token, ok := s.auth(w, r)
	if !ok || s.lockedDemo(w, u) {
		return
	}
	if u.MFAEnabled {
		s.err(w, http.StatusConflict, "already_enabled", "An authenticator app is already set up. Turn it off first to move to a new one.")
		return
	}
	if !s.requireStepUp(w, r, u, token, "mfa_change") {
		return
	}
	secret := newTOTPSecret()
	sealed, err := s.keys.seal("totp", secret)
	if err != nil {
		s.storeFailed(w, "totp setup", err)
		return
	}
	if err := s.users.SetPendingTOTP(r.Context(), u.ID, sealed); err != nil {
		s.storeFailed(w, "totp setup", err)
		return
	}
	s.write(w, http.StatusOK, map[string]string{"secret": totpSecretText(secret), "uri": totpURI(s.brand, u.Email, secret)})
}

// ensureRecoveryCodes issues a set when the user has none left: the moment
// they first depend on a second factor, or after using the last code.
func (s *securityService) ensureRecoveryCodes(ctx context.Context, u *User) ([]string, error) {
	m, err := s.users.MFA(ctx, u.ID)
	if err != nil || m.RecoveryLeft > 0 {
		return nil, err
	}
	return s.issueRecoveryCodes(ctx, u)
}

func (s *securityService) issueRecoveryCodes(ctx context.Context, u *User) ([]string, error) {
	codes := newRecoveryCodes()
	hashes := make([]string, len(codes))
	for i, c := range codes {
		hashes[i] = s.keys.recoveryHash(u.ID, c)
	}
	if err := s.users.ReplaceRecoveryCodes(ctx, u.ID, hashes); err != nil {
		return nil, err
	}
	return codes, nil
}

// dropRecoveryCodesIfUnused clears the codes once no second factor is left.
func (s *securityService) dropRecoveryCodesIfUnused(ctx context.Context, u *User) {
	if factors, err := s.secondFactors(ctx, u); err == nil && len(factors) == 0 {
		_ = s.users.ReplaceRecoveryCodes(ctx, u.ID, nil)
	}
}

func (s *securityService) totpEnable(w http.ResponseWriter, r *http.Request) {
	u, _, ok := s.auth(w, r)
	if !ok || s.lockedDemo(w, u) {
		return
	}
	var req struct {
		Code string `json:"code"`
	}
	if !decode(w, r, &req) {
		return
	}
	key := "u:" + strconv.FormatInt(u.ID, 10)
	now := time.Now()
	if wait := s.codes.wait(key, now); wait > 0 {
		s.tooMany(w, wait, "attempts")
		return
	}
	m, err := s.users.MFA(r.Context(), u.ID)
	if err != nil {
		s.storeFailed(w, "totp enable", err)
		return
	}
	if m.TOTPPending == "" {
		s.err(w, http.StatusConflict, "no_setup", "Start the set-up again.")
		return
	}
	secret, err := s.keys.open("totp", m.TOTPPending)
	if err != nil {
		s.err(w, http.StatusConflict, "no_setup", "Start the set-up again.")
		return
	}
	step := verifyTOTP(secret, req.Code, now)
	if step < 0 {
		s.codes.fail(key, now)
		s.err(w, http.StatusBadRequest, "totp_invalid", "That code is not right. Check the time on your phone is set automatically, and enter the code your app shows now.")
		return
	}
	if err := s.users.ActivateTOTP(r.Context(), u.ID); err != nil {
		s.storeFailed(w, "totp enable", err)
		return
	}
	s.codes.reset(key)
	s.totpUsed.put(strconv.FormatInt(u.ID, 10), step, 3*totpPeriod*time.Second)
	codes, err := s.ensureRecoveryCodes(r.Context(), u)
	if err != nil {
		s.storeFailed(w, "recovery codes", err)
		return
	}
	s.audit(r, u.ID, "mfa_enabled", map[string]any{"method": "totp"})
	until := s.hold(r, u, "mfa_enabled")
	s.alert(r, u, say("Two-step verification is on"),
		say("An authenticator app now protects your {brand} account: signing in asks for its code after your password. Withdrawals are paused for {hold} as a precaution.", "brand", s.brand, "hold", holdPhrase(s.holdFor)))
	s.write(w, http.StatusOK, map[string]any{"enabled": true, "recoveryCodes": codes, "withdrawalsHeldUntil": until})
}

func (s *securityService) totpDisable(w http.ResponseWriter, r *http.Request) {
	u, token, ok := s.auth(w, r)
	if !ok || s.lockedDemo(w, u) {
		return
	}
	if !u.MFAEnabled {
		s.err(w, http.StatusConflict, "not_enabled", "No authenticator app is set up.")
		return
	}
	if !s.requireStepUp(w, r, u, token, "mfa_change") {
		return
	}
	if err := s.users.DisableTOTP(r.Context(), u.ID); err != nil {
		s.storeFailed(w, "totp disable", err)
		return
	}
	s.dropRecoveryCodesIfUnused(r.Context(), u)
	s.audit(r, u.ID, "mfa_disabled", map[string]any{"method": "totp"})
	until := s.hold(r, u, "mfa_disabled")
	s.alert(r, u, say("Two-step verification was turned off"),
		say("The authenticator app was removed from your {brand} account. Withdrawals are paused for {hold} as a precaution. If you did not do this, change your password and contact support at once.", "brand", s.brand, "hold", holdPhrase(s.holdFor)))
	s.write(w, http.StatusOK, map[string]any{"enabled": false, "withdrawalsHeldUntil": until})
}

func (s *securityService) regenerateRecoveryCodes(w http.ResponseWriter, r *http.Request) {
	u, token, ok := s.auth(w, r)
	if !ok || s.lockedDemo(w, u) {
		return
	}
	factors, err := s.secondFactors(r.Context(), u)
	if err != nil {
		s.storeFailed(w, "recovery codes", err)
		return
	}
	if len(factors) == 0 {
		s.err(w, http.StatusConflict, "no_second_factor", "Set up an authenticator app or a passkey first.")
		return
	}
	if !s.requireStepUp(w, r, u, token, "mfa_change") {
		return
	}
	codes, err := s.issueRecoveryCodes(r.Context(), u)
	if err != nil {
		s.storeFailed(w, "recovery codes", err)
		return
	}
	s.audit(r, u.ID, "recovery_codes_regenerated", nil)
	s.alert(r, u, say("New recovery codes were created"), say("New recovery codes were created for your {brand} account; the old ones no longer work.", "brand", s.brand))
	s.write(w, http.StatusOK, map[string]any{"recoveryCodes": codes})
}

// ── Passkeys ────────────────────────────────────────────────────────────────

func passkeyDTO(p Passkey) map[string]any {
	return map[string]any{
		"id": p.ID, "name": p.Name, "createdAt": p.CreatedAt, "lastUsedAt": p.LastUsedAt,
		"synced": p.Credential.Flags.BackupState,
	}
}

func (s *securityService) listPasskeys(w http.ResponseWriter, r *http.Request) {
	u, _, ok := s.auth(w, r)
	if !ok {
		return
	}
	pks, err := s.users.Passkeys(r.Context(), u.ID)
	if err != nil {
		s.storeFailed(w, "passkeys", err)
		return
	}
	out := make([]map[string]any, 0, len(pks))
	for _, p := range pks {
		out = append(out, passkeyDTO(p))
	}
	s.write(w, http.StatusOK, out)
}

func (s *securityService) passkeyRegisterOptions(w http.ResponseWriter, r *http.Request) {
	u, token, ok := s.auth(w, r)
	if !ok || s.lockedDemo(w, u) {
		return
	}
	if s.wa == nil {
		s.err(w, http.StatusConflict, "passkeys_unavailable", "Passkeys are not available on this site.")
		return
	}
	if !s.requireStepUp(w, r, u, token, "passkey_change") {
		return
	}
	wu, _, err := s.waUser(r.Context(), u)
	if err != nil {
		s.storeFailed(w, "passkey options", err)
		return
	}
	creation, session, err := s.wa.BeginRegistration(wu,
		webauthn.WithAuthenticatorSelection(protocol.AuthenticatorSelection{
			RequireResidentKey: protocol.ResidentKeyRequired(),
			ResidentKey:        protocol.ResidentKeyRequirementRequired,
			UserVerification:   protocol.VerificationRequired,
		}),
		webauthn.WithExclusions(webauthn.Credentials(wu.creds).CredentialDescriptors()),
	)
	if err != nil {
		s.storeFailed(w, "passkey options", err)
		return
	}
	id := randomToken()
	s.ceremonies.put(id, ceremony{userID: u.ID, purpose: "register", session: *session}, ceremonyTTL)
	s.write(w, http.StatusOK, map[string]any{"challengeId": id, "publicKey": creation.Response})
}

func (s *securityService) passkeyRegister(w http.ResponseWriter, r *http.Request) {
	u, _, ok := s.auth(w, r)
	if !ok || s.lockedDemo(w, u) {
		return
	}
	var req struct {
		ChallengeID string          `json:"challengeId"`
		Name        string          `json:"name"`
		Credential  json.RawMessage `json:"credential"`
	}
	if !decodeLimit(w, r, &req, webauthnBody) {
		return
	}
	c, ok := s.ceremonies.take(req.ChallengeID)
	if !ok || c.purpose != "register" || c.userID != u.ID || s.wa == nil {
		s.err(w, http.StatusBadRequest, "passkey_expired", "The passkey request expired. Start again.")
		return
	}
	parsed, err := protocol.ParseCredentialCreationResponseBytes(req.Credential)
	if err != nil {
		s.err(w, http.StatusBadRequest, "passkey_invalid", "The passkey could not be read. Try again.")
		return
	}
	wu, _, err := s.waUser(r.Context(), u)
	if err != nil {
		s.storeFailed(w, "passkey register", err)
		return
	}
	cred, err := s.wa.CreateCredential(wu, c.session, parsed)
	if err != nil {
		s.err(w, http.StatusBadRequest, "passkey_invalid", "The passkey could not be verified. Try again.")
		return
	}
	name := strings.TrimSpace(req.Name)
	if name == "" {
		name = deviceLabel(requestUserAgent(r))
	}
	if len(name) > 60 {
		name = name[:60]
	}
	p, err := s.users.AddPasskey(r.Context(), Passkey{UserID: u.ID, Name: name, Credential: *cred})
	if errors.Is(err, errEmailTaken) {
		s.err(w, http.StatusConflict, "passkey_exists", "That passkey is registered already.")
		return
	}
	if err != nil {
		s.storeFailed(w, "passkey register", err)
		return
	}
	codes, err := s.ensureRecoveryCodes(r.Context(), u)
	if err != nil {
		s.storeFailed(w, "recovery codes", err)
		return
	}
	s.audit(r, u.ID, "passkey_added", map[string]any{"passkey": p.Name})
	until := s.hold(r, u, "passkey_added")
	s.alert(r, u, say("A passkey was added"), say("The passkey \"{name}\" was added to your {brand} account. Withdrawals are paused for {hold} as a precaution.", "name", p.Name, "brand", s.brand, "hold", holdPhrase(s.holdFor)))
	s.write(w, http.StatusCreated, map[string]any{"passkey": passkeyDTO(*p), "recoveryCodes": codes, "withdrawalsHeldUntil": until})
}

func pathID(r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	return id, err == nil
}

func (s *securityService) renamePasskey(w http.ResponseWriter, r *http.Request) {
	u, _, ok := s.auth(w, r)
	if !ok || s.lockedDemo(w, u) {
		return
	}
	id, ok := pathID(r)
	var req struct {
		Name string `json:"name"`
	}
	if !ok || !decode(w, r, &req) {
		if !ok {
			s.err(w, http.StatusNotFound, "not_found", "not found")
		}
		return
	}
	name := strings.TrimSpace(req.Name)
	if name == "" || len(name) > 60 {
		s.err(w, http.StatusBadRequest, "invalid_name", "Give the passkey a name of up to 60 characters.")
		return
	}
	switch err := s.users.RenamePasskey(r.Context(), u.ID, id, name); {
	case err == nil:
		s.audit(r, u.ID, "passkey_renamed", map[string]any{"passkey": name})
		s.write(w, http.StatusOK, map[string]any{"id": id, "name": name})
	case errors.Is(err, errNotFound):
		s.err(w, http.StatusNotFound, "not_found", "not found")
	default:
		s.storeFailed(w, "rename passkey", err)
	}
}

func (s *securityService) deletePasskey(w http.ResponseWriter, r *http.Request) {
	u, token, ok := s.auth(w, r)
	if !ok || s.lockedDemo(w, u) {
		return
	}
	id, ok := pathID(r)
	if !ok {
		s.err(w, http.StatusNotFound, "not_found", "not found")
		return
	}
	pks, err := s.users.Passkeys(r.Context(), u.ID)
	if err != nil {
		s.storeFailed(w, "delete passkey", err)
		return
	}
	idx := slices.IndexFunc(pks, func(p Passkey) bool { return p.ID == id })
	if idx < 0 {
		s.err(w, http.StatusNotFound, "not_found", "not found")
		return
	}
	if !s.requireStepUp(w, r, u, token, "passkey_change") {
		return
	}
	if err := s.users.DeletePasskey(r.Context(), u.ID, id); err != nil {
		s.storeFailed(w, "delete passkey", err)
		return
	}
	s.dropRecoveryCodesIfUnused(r.Context(), u)
	name := pks[idx].Name
	s.audit(r, u.ID, "passkey_removed", map[string]any{"passkey": name})
	until := s.hold(r, u, "passkey_removed")
	s.alert(r, u, say("A passkey was removed"), say("The passkey \"{name}\" was removed from your {brand} account. Withdrawals are paused for {hold} as a precaution.", "name", name, "brand", s.brand, "hold", holdPhrase(s.holdFor)))
	s.write(w, http.StatusOK, map[string]any{"deleted": true, "withdrawalsHeldUntil": until})
}

// ── Notifications ───────────────────────────────────────────────────────────

func (s *securityService) markRead(w http.ResponseWriter, r *http.Request) {
	u, _, ok := s.auth(w, r)
	if !ok {
		return
	}
	var req struct {
		IDs []int64 `json:"ids"`
	}
	if !decode(w, r, &req) {
		return
	}
	if err := s.users.MarkNotificationsRead(r.Context(), u.ID, req.IDs); err != nil {
		s.storeFailed(w, "mark read", err)
		return
	}
	s.write(w, http.StatusOK, map[string]bool{"ok": true})
}

// ── Staff ───────────────────────────────────────────────────────────────────

// resetSecurity is support's last resort for a client locked out of their
// second factor: it removes the authenticator app, passkeys and recovery
// codes, signs out every session and pauses withdrawals.
func (s *securityService) resetSecurity(r *http.Request, userID int64) error {
	u, ok := s.users.UserByID(r.Context(), userID)
	if !ok {
		return errNotFound
	}
	if err := s.users.DisableTOTP(r.Context(), userID); err != nil {
		return err
	}
	pks, err := s.users.Passkeys(r.Context(), userID)
	if err != nil {
		return err
	}
	for _, p := range pks {
		if err := s.users.DeletePasskey(r.Context(), userID, p.ID); err != nil {
			return err
		}
	}
	if err := s.users.ReplaceRecoveryCodes(r.Context(), userID, nil); err != nil {
		return err
	}
	if _, err := s.users.RevokeOtherSessions(r.Context(), userID, ""); err != nil {
		return err
	}
	s.audit(r, userID, "security_reset_by_staff", nil)
	s.hold(r, u, "security_reset_by_staff")
	s.alert(r, u, say("Your sign-in security was reset"), say("Support removed the two-step verification and passkeys from your {brand} account and signed out every device. Sign in with your password and set them up again under Security.", "brand", s.brand))
	return nil
}
