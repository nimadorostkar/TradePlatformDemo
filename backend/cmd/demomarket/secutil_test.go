package main

import (
	"errors"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// RFC 6238 Appendix B (SHA-1), truncated to the six digits we use.
func TestTOTPMatchesRFC6238(t *testing.T) {
	secret := []byte("12345678901234567890")
	for _, tc := range []struct {
		unix int64
		code string
	}{
		{59, "287082"}, {1111111109, "081804"}, {1111111111, "050471"},
		{1234567890, "005924"}, {2000000000, "279037"}, {20000000000, "353130"},
	} {
		at := time.Unix(tc.unix, 0)
		if got := hotp(secret, uint64(totpStep(at))); got != tc.code {
			t.Errorf("T=%d: code %s, want %s", tc.unix, got, tc.code)
		}
		if verifyTOTP(secret, tc.code, at) != totpStep(at) {
			t.Errorf("T=%d: the right code was refused", tc.unix)
		}
	}
}

func TestTOTPWindowAndFormatting(t *testing.T) {
	secret := newTOTPSecret()
	now := time.Unix(1_800_000_000, 0)
	prev := hotp(secret, uint64(totpStep(now)-1))
	if verifyTOTP(secret, prev, now) != totpStep(now)-1 {
		t.Fatal("a code from the previous step must still pass (clock skew)")
	}
	old := hotp(secret, uint64(totpStep(now)-3))
	if verifyTOTP(secret, old, now) >= 0 && old != hotp(secret, uint64(totpStep(now))) {
		t.Fatal("a code three steps old must fail")
	}
	cur := hotp(secret, uint64(totpStep(now)))
	if verifyTOTP(secret, cur[:3]+" "+cur[3:], now) < 0 {
		t.Fatal("a code typed with a space must pass")
	}
	if verifyTOTP(secret, "12345", now) >= 0 || verifyTOTP(secret, "", now) >= 0 {
		t.Fatal("short codes must fail")
	}
	uri := totpURI("XFIV", "a b@example.com", secret)
	if !strings.HasPrefix(uri, "otpauth://totp/XFIV:a%20b@example.com?secret="+totpSecretText(secret)) || !strings.Contains(uri, "issuer=XFIV") {
		t.Fatalf("uri = %s", uri)
	}
}

func TestSealOpenIsTamperEvidentAndPurposeBound(t *testing.T) {
	k := keyring{master: randomBytes(32)}
	sealed, err := k.seal("totp", []byte("secret"))
	if err != nil {
		t.Fatal(err)
	}
	if got, err := k.open("totp", sealed); err != nil || string(got) != "secret" {
		t.Fatalf("open = %q, %v", got, err)
	}
	if _, err := k.open("documents", sealed); err == nil {
		t.Fatal("a value sealed for one purpose must not open as another")
	}
	if _, err := (keyring{master: randomBytes(32)}).open("totp", sealed); err == nil {
		t.Fatal("another key must not open it")
	}
	flipped := []byte(sealed)
	flipped[len(flipped)-2] ^= 1
	if _, err := k.open("totp", string(flipped)); err == nil {
		t.Fatal("a tampered value must not open")
	}
}

func TestStepUpTokens(t *testing.T) {
	k := keyring{master: randomBytes(32)}
	now := time.Now()
	claims := stepUpClaims{UserID: 7, Session: "abcd", Action: "withdrawal", Expires: now.Add(stepUpTTL).Unix(), Nonce: "n1"}
	tok := k.issueStepUp(claims)
	if got, ok := k.parseStepUp(tok, now); !ok || got != claims {
		t.Fatalf("parse = %+v, %v", got, ok)
	}
	if _, ok := k.parseStepUp(tok, now.Add(stepUpTTL+time.Second)); ok {
		t.Fatal("an expired token must fail")
	}
	body, sig, _ := strings.Cut(tok, ".")
	forged := k.issueStepUp(stepUpClaims{UserID: 8, Session: "abcd", Action: "withdrawal", Expires: claims.Expires, Nonce: "n1"})
	forgedBody, _, _ := strings.Cut(forged, ".")
	if _, ok := k.parseStepUp(forgedBody+"."+sig, now); ok {
		t.Fatal("a body swapped under another signature must fail")
	}
	if _, ok := (keyring{master: randomBytes(32)}).parseStepUp(body+"."+sig, now); ok {
		t.Fatal("another key must not accept the token")
	}
}

func TestThrottleLocksProgressivelyAndForgets(t *testing.T) {
	th := newThrottle(3, time.Minute, 10*time.Minute)
	now := time.Unix(1_800_000_000, 0)
	for i := 0; i < 3; i++ {
		th.fail("k", now)
	}
	if th.wait("k", now) != 0 {
		t.Fatal("the free failures must not lock")
	}
	th.fail("k", now)
	if w := th.wait("k", now); w != time.Minute {
		t.Fatalf("first lock = %v, want 1m", w)
	}
	th.fail("k", now)
	if w := th.wait("k", now); w != 2*time.Minute {
		t.Fatalf("second lock = %v, want 2m", w)
	}
	for i := 0; i < 10; i++ {
		th.fail("k", now)
	}
	if w := th.wait("k", now); w != 10*time.Minute {
		t.Fatalf("lock must cap at the maximum, got %v", w)
	}
	if th.wait("other", now) != 0 {
		t.Fatal("keys are independent")
	}
	if th.wait("k", now.Add(2*throttleForget)) != 0 {
		t.Fatal("a quiet hour forgets the key")
	}
	th.fail("k", now)
	th.reset("k")
	if th.wait("k", now) != 0 {
		t.Fatal("reset clears the key")
	}
}

func TestPasswordPolicy(t *testing.T) {
	for _, pw := range []string{"password123", "Password123!", "12345678", "qwertyuiop", "aaaaaaaaaa", "abababab", "trader@example.com", "xfivtrade", "Football1"} {
		if err := checkNewPassword(pw, "trader@example.com"); !errors.Is(err, errInvalidInput) {
			t.Errorf("%q must be refused", pw)
		}
	}
	if err := checkNewPassword("short", ""); !errors.Is(err, errInvalidInput) {
		t.Error("a short password must be refused")
	}
	if err := checkNewPassword("trader2026", "trader2026@example.com"); !errors.Is(err, errInvalidInput) {
		t.Error("the email's name must be refused")
	}
	for _, pw := range []string{"correct-password", "long-enough-password", "violet hammock orbit", "Tq9#vLm2pX"} {
		if err := checkNewPassword(pw, "trader@example.com"); err != nil {
			t.Errorf("%q must be accepted: %v", pw, err)
		}
	}
}

func TestRecoveryCodes(t *testing.T) {
	k := keyring{master: randomBytes(32)}
	codes := newRecoveryCodes()
	if len(codes) != recoveryCodeCount {
		t.Fatalf("%d codes", len(codes))
	}
	seen := map[string]bool{}
	for _, c := range codes {
		if len(c) != 9 || c[4] != '-' || seen[c] {
			t.Fatalf("bad or repeated code %q", c)
		}
		seen[c] = true
	}
	c := codes[0]
	typed := strings.ToUpper(strings.ReplaceAll(c, "-", " "))
	if k.recoveryHash(1, typed) != k.recoveryHash(1, c) {
		t.Fatal("a code typed in capitals with a space must match")
	}
	if k.recoveryHash(2, c) == k.recoveryHash(1, c) {
		t.Fatal("hashes are per user")
	}
}

func TestClientIPAndDevice(t *testing.T) {
	r := httptest.NewRequest("POST", "/client-api/login", nil)
	r.RemoteAddr = "172.18.0.5:41000"
	r.Header.Set("X-Forwarded-For", "203.0.113.9, 172.18.0.1")
	if got := clientIP(r); got != "203.0.113.9" {
		t.Fatalf("clientIP = %q", got)
	}
	r.Header.Set("X-Forwarded-For", "not-an-ip")
	if got := clientIP(r); got != "172.18.0.5" {
		t.Fatalf("fallback clientIP = %q", got)
	}
	if publicIP("172.18.0.5") || publicIP("127.0.0.1") || !publicIP("203.0.113.9") {
		t.Fatal("publicIP misclassifies")
	}
	r.Header.Set("X-Device-Id", "dev-1234567890")
	if deviceKey(r) != "d:dev-1234567890" {
		t.Fatalf("deviceKey = %q", deviceKey(r))
	}
	r.Header.Set("X-Device-Id", "<script>")
	if !strings.HasPrefix(deviceKey(r), "ua:") {
		t.Fatal("a malformed device id must fall back to the user agent")
	}
	for ua, want := range map[string]string{
		"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36":         "Chrome on macOS",
		"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/604.1": "Safari on iPhone",
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0":     "Edge on Windows",
		"Go-http-client/1.1": "Trading terminal",
		"":                   "Unknown device",
	} {
		if got := deviceLabel(ua); got != want {
			t.Errorf("deviceLabel(%q) = %q, want %q", ua, got, want)
		}
	}
}
