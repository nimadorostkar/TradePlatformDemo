package main

// Building blocks for sign-in and account security: keys derived from one
// master secret, values sealed at rest, time-based one-time codes (RFC 6238),
// recovery codes, short-lived step-up tokens, a progressive throttle for
// guessing attacks, and how a request names its client (address, device,
// browser). Nothing here touches the store; security.go wires it together.

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base32"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ── Keys ────────────────────────────────────────────────────────────────────

// keyring derives one independent key per purpose from SECURITY_KEY, so a
// value sealed for one use can never be replayed as another.
type keyring struct{ master []byte }

func (k keyring) sub(purpose string) []byte {
	m := hmac.New(sha256.New, k.master)
	m.Write([]byte("xfiv/" + purpose))
	return m.Sum(nil)
}

func (k keyring) mac(purpose string, parts ...string) []byte {
	m := hmac.New(sha256.New, k.sub(purpose))
	for _, p := range parts {
		m.Write([]byte(p))
		m.Write([]byte{0})
	}
	return m.Sum(nil)
}

// seal encrypts with AES-256-GCM under the purpose's key; the nonce rides in
// front of the ciphertext. open reverses it and fails on any tampering.
func (k keyring) seal(purpose string, plain []byte) (string, error) {
	block, err := aes.NewCipher(k.sub(purpose))
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	return base64.RawStdEncoding.EncodeToString(gcm.Seal(nonce, nonce, plain, []byte(purpose))), nil
}

func (k keyring) open(purpose, sealed string) ([]byte, error) {
	raw, err := base64.RawStdEncoding.DecodeString(sealed)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(k.sub(purpose))
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	if len(raw) < gcm.NonceSize() {
		return nil, errors.New("sealed value too short")
	}
	return gcm.Open(nil, raw[:gcm.NonceSize()], raw[gcm.NonceSize():], []byte(purpose))
}

func randomBytes(n int) []byte {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(fmt.Sprintf("crypto/rand: %v", err))
	}
	return b
}

func randomToken() string { return base64.RawURLEncoding.EncodeToString(randomBytes(32)) }

// ── TOTP (RFC 6238: SHA-1, 6 digits, 30-second steps) ───────────────────────

const (
	totpPeriod = 30
	totpDigits = 6
	totpSkew   = 1 // one step either side, for clocks a little off
)

var b32 = base32.StdEncoding.WithPadding(base32.NoPadding)

func newTOTPSecret() []byte { return randomBytes(20) }

func totpSecretText(secret []byte) string { return b32.EncodeToString(secret) }

// totpURI is what the authenticator app's QR code carries.
func totpURI(issuer, account string, secret []byte) string {
	label := url.PathEscape(issuer) + ":" + url.PathEscape(account)
	return fmt.Sprintf("otpauth://totp/%s?secret=%s&issuer=%s&algorithm=SHA1&digits=%d&period=%d",
		label, totpSecretText(secret), url.PathEscape(issuer), totpDigits, totpPeriod)
}

func hotp(secret []byte, counter uint64) string {
	var msg [8]byte
	binary.BigEndian.PutUint64(msg[:], counter)
	m := hmac.New(sha1.New, secret)
	m.Write(msg[:])
	sum := m.Sum(nil)
	off := sum[len(sum)-1] & 0x0f
	code := binary.BigEndian.Uint32(sum[off:off+4]) & 0x7fffffff
	return fmt.Sprintf("%0*d", totpDigits, code%1_000_000)
}

func totpStep(t time.Time) int64 { return t.Unix() / totpPeriod }

// verifyTOTP returns the time step the code matched, or -1. Comparing every
// candidate keeps the time the same whichever step (if any) matched.
func verifyTOTP(secret []byte, code string, now time.Time) int64 {
	code = strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r
		}
		return -1
	}, code)
	if len(code) != totpDigits {
		return -1
	}
	matched := int64(-1)
	cur := totpStep(now)
	for d := int64(-totpSkew); d <= totpSkew; d++ {
		step := cur + d
		if subtle.ConstantTimeCompare([]byte(hotp(secret, uint64(step))), []byte(code)) == 1 {
			matched = step
		}
	}
	return matched
}

// ── Recovery codes ──────────────────────────────────────────────────────────

const recoveryCodeCount = 10

// Ten groups of 4+4 characters from an alphabet without look-alikes; about
// 40 bits each, stored only as keyed hashes.
const recoveryAlphabet = "abcdefghjkmnpqrstuvwxyz23456789"

func newRecoveryCodes() []string {
	out := make([]string, recoveryCodeCount)
	for i := range out {
		raw := randomBytes(8)
		var sb strings.Builder
		for j, b := range raw {
			if j == 4 {
				sb.WriteByte('-')
			}
			sb.WriteByte(recoveryAlphabet[int(b)%len(recoveryAlphabet)])
		}
		out[i] = sb.String()
	}
	return out
}

func normalizeRecoveryCode(code string) string {
	code = strings.ToLower(strings.TrimSpace(code))
	code = strings.NewReplacer(" ", "", "-", "").Replace(code)
	if len(code) == 8 {
		code = code[:4] + "-" + code[4:]
	}
	return code
}

func (k keyring) recoveryHash(userID int64, code string) string {
	return base64.RawStdEncoding.EncodeToString(k.mac("recovery-code", strconv.FormatInt(userID, 10), normalizeRecoveryCode(code)))
}

// ── Step-up tokens ──────────────────────────────────────────────────────────

// A step-up token proves the person re-confirmed who they are for ONE action,
// on ONE session, within the last few minutes. It is single-use: the nonce is
// remembered until the token would have expired anyway.
const stepUpTTL = 5 * time.Minute

type stepUpClaims struct {
	UserID  int64  `json:"u"`
	Session string `json:"s"`
	Action  string `json:"a"`
	Expires int64  `json:"e"`
	Nonce   string `json:"n"`
}

func (k keyring) issueStepUp(c stepUpClaims) string {
	payload, _ := json.Marshal(c)
	body := base64.RawURLEncoding.EncodeToString(payload)
	return body + "." + base64.RawURLEncoding.EncodeToString(k.mac("step-up", body))
}

func (k keyring) parseStepUp(token string, now time.Time) (stepUpClaims, bool) {
	var c stepUpClaims
	body, sig, ok := strings.Cut(token, ".")
	if !ok {
		return c, false
	}
	got, err := base64.RawURLEncoding.DecodeString(sig)
	if err != nil || !hmac.Equal(got, k.mac("step-up", body)) {
		return c, false
	}
	raw, err := base64.RawURLEncoding.DecodeString(body)
	if err != nil || json.Unmarshal(raw, &c) != nil {
		return c, false
	}
	if now.Unix() >= c.Expires {
		return c, false
	}
	return c, true
}

// ── Short-lived server-side state ───────────────────────────────────────────

// ephemeral holds values that live for minutes (a sign-in waiting for its
// second factor, a passkey ceremony's challenge, a spent step-up nonce). One
// process serves the CRM, so memory is the right place: a restart only means
// starting that step again.
type ephemeral[T any] struct {
	mu    sync.Mutex
	items map[string]ephemeralItem[T]
	puts  int
}

type ephemeralItem[T any] struct {
	value   T
	expires time.Time
}

func newEphemeral[T any]() *ephemeral[T] {
	return &ephemeral[T]{items: map[string]ephemeralItem[T]{}}
}

func (e *ephemeral[T]) put(key string, value T, ttl time.Duration) {
	e.mu.Lock()
	defer e.mu.Unlock()
	now := time.Now()
	e.items[key] = ephemeralItem[T]{value: value, expires: now.Add(ttl)}
	if e.puts++; e.puts%64 == 0 {
		for k, it := range e.items {
			if now.After(it.expires) {
				delete(e.items, k)
			}
		}
	}
}

func (e *ephemeral[T]) get(key string) (T, bool) {
	e.mu.Lock()
	defer e.mu.Unlock()
	it, ok := e.items[key]
	if !ok || time.Now().After(it.expires) {
		delete(e.items, key)
		var zero T
		return zero, false
	}
	return it.value, true
}

// update changes a live value in place; false when it is gone.
func (e *ephemeral[T]) update(key string, fn func(*T)) bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	it, ok := e.items[key]
	if !ok || time.Now().After(it.expires) {
		delete(e.items, key)
		return false
	}
	fn(&it.value)
	e.items[key] = it
	return true
}

func (e *ephemeral[T]) take(key string) (T, bool) {
	v, ok := e.get(key)
	if ok {
		e.mu.Lock()
		delete(e.items, key)
		e.mu.Unlock()
	}
	return v, ok
}

// ── Progressive throttle ────────────────────────────────────────────────────

// throttle slows guessing down: after `free` failures a key is locked for
// `base`, doubling with every further failure up to `max`. A quiet hour
// forgets the key. Keys are an email (whether or not it is registered, so a
// lock says nothing about which accounts exist), an address, or a user.
type throttle struct {
	mu   sync.Mutex
	free int
	base time.Duration
	max  time.Duration
	keys map[string]*throttleEntry
}

type throttleEntry struct {
	failures    int
	lastFailure time.Time
	lockedUntil time.Time
}

const throttleForget = time.Hour

func newThrottle(free int, base, max time.Duration) *throttle {
	return &throttle{free: free, base: base, max: max, keys: map[string]*throttleEntry{}}
}

// wait is how long the key must still wait; zero when it may try now.
func (t *throttle) wait(key string, now time.Time) time.Duration {
	t.mu.Lock()
	defer t.mu.Unlock()
	e, ok := t.keys[key]
	if !ok {
		return 0
	}
	if now.Sub(e.lastFailure) > throttleForget {
		delete(t.keys, key)
		return 0
	}
	if now.Before(e.lockedUntil) {
		return e.lockedUntil.Sub(now)
	}
	return 0
}

func (t *throttle) fail(key string, now time.Time) {
	t.mu.Lock()
	defer t.mu.Unlock()
	e, ok := t.keys[key]
	if !ok || now.Sub(e.lastFailure) > throttleForget {
		e = &throttleEntry{}
		t.keys[key] = e
	}
	e.failures++
	e.lastFailure = now
	if over := e.failures - t.free; over > 0 {
		lock := t.base << min(over-1, 20)
		if lock > t.max || lock <= 0 {
			lock = t.max
		}
		e.lockedUntil = now.Add(lock)
	}
	if len(t.keys) > 50_000 { // never grow without bound under a flood
		for k, v := range t.keys {
			if now.Sub(v.lastFailure) > throttleForget || now.After(v.lockedUntil) {
				delete(t.keys, k)
			}
		}
	}
}

func (t *throttle) reset(key string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	delete(t.keys, key)
}

// ── Who is asking ───────────────────────────────────────────────────────────

// clientIP is the browser's address. In production the front proxy (Caddy)
// replaces X-Forwarded-For with the address it saw, and the edge appends its
// own, so the FIRST entry is the client. Requests from inside the platform
// (the gateway) carry none and are named by their socket address.
func clientIP(r *http.Request) string {
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		first, _, _ := strings.Cut(xff, ",")
		if ip := net.ParseIP(strings.TrimSpace(first)); ip != nil {
			return ip.String()
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if ip := net.ParseIP(host); ip != nil {
		return ip.String()
	}
	return ""
}

// publicIP: whether an address is a client's rather than the platform's own.
// Per-address limits and "last seen from" apply only to those.
func publicIP(s string) bool {
	ip := net.ParseIP(s)
	return ip != nil && !ip.IsLoopback() && !ip.IsPrivate() && !ip.IsLinkLocalUnicast() && !ip.IsUnspecified()
}

var deviceIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)

// deviceKey names the browser across sign-ins: the random X-Device-Id the
// client area keeps in local storage, or — for callers that send none, like
// the gateway signing in for a terminal — the user agent, hashed.
func deviceKey(r *http.Request) string {
	if id := r.Header.Get("X-Device-Id"); deviceIDPattern.MatchString(id) {
		return "d:" + id
	}
	sum := sha256.Sum256([]byte(requestUserAgent(r)))
	return "ua:" + base64.RawURLEncoding.EncodeToString(sum[:12])
}

func requestUserAgent(r *http.Request) string {
	ua := strings.TrimSpace(r.UserAgent())
	if len(ua) > 300 {
		ua = ua[:300]
	}
	return ua
}

// deviceLabel turns a user agent into what a person recognises: "Chrome on
// macOS". A gateway signing in for XFIV Trade passes the browser's user agent
// on; one that does not (Go's own) is named after the product.
func deviceLabel(ua string) string {
	if ua == "" {
		return "Unknown device"
	}
	if strings.HasPrefix(ua, "Go-http-client") {
		return "XFIV Trade"
	}
	browser := "Browser"
	switch {
	case strings.Contains(ua, "Edg/"):
		browser = "Edge"
	case strings.Contains(ua, "OPR/") || strings.Contains(ua, "Opera"):
		browser = "Opera"
	case strings.Contains(ua, "SamsungBrowser/"):
		browser = "Samsung Internet"
	case strings.Contains(ua, "Firefox/") || strings.Contains(ua, "FxiOS/"):
		browser = "Firefox"
	case strings.Contains(ua, "Chrome/") || strings.Contains(ua, "CriOS/"):
		browser = "Chrome"
	case strings.Contains(ua, "Safari/"):
		browser = "Safari"
	}
	os := ""
	switch {
	case strings.Contains(ua, "iPhone"):
		os = "iPhone"
	case strings.Contains(ua, "iPad"):
		os = "iPad"
	case strings.Contains(ua, "Android"):
		os = "Android"
	case strings.Contains(ua, "Windows"):
		os = "Windows"
	case strings.Contains(ua, "CrOS"):
		os = "ChromeOS"
	case strings.Contains(ua, "Mac OS X") || strings.Contains(ua, "Macintosh"):
		os = "macOS"
	case strings.Contains(ua, "Linux"):
		os = "Linux"
	}
	if os == "" {
		return browser
	}
	return browser + " on " + os
}
