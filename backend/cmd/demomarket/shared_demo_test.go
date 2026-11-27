package main

import (
	"net/http"
	"testing"
)

// The shared demo account (public password) cannot be taken over: its
// sign-in, security and personal details stay as they are, while language
// and time zone can still be tried. Any other account is unaffected.
func TestSharedDemoAccountIsLocked(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		e.sec.sharedDemo = seedEmail
		demo := call{token: e.login(seedEmail, seedPassword, "device-aaaaaaaa"), device: "device-aaaaaaaa"}

		_, me := e.do("GET", "/client-api/me", demo, nil)
		if me["sharedDemo"] != true {
			t.Fatalf("/me does not mark the shared demo account: %v", me)
		}

		refused := []struct {
			method, path string
			body         any
		}{
			{"POST", "/client-api/password", map[string]any{"currentPassword": seedPassword, "newPassword": "a brand new passphrase"}},
			{"POST", "/client-api/security/totp/setup", map[string]any{}},
			{"POST", "/client-api/security/totp/disable", map[string]any{}},
			{"POST", "/client-api/security/recovery-codes", map[string]any{}},
			{"POST", "/client-api/security/passkeys/options", map[string]any{}},
			{"DELETE", "/client-api/security/passkeys/1", nil},
			{"POST", "/client-api/security/sessions/revoke-others", map[string]any{}},
			{"POST", "/client-api/bank-accounts", map[string]any{"holder": "Demo Trader", "iban": "GB82WEST12345698765432"}},
			{"PUT", "/client-api/me", map[string]any{"name": "Someone Else", "phone": me["phone"], "country": me["country"], "city": me["city"], "language": "en", "timezone": "UTC"}},
		}
		for _, c := range refused {
			code, body := e.do(c.method, c.path, demo, c.body)
			if code != http.StatusForbidden || body["code"] != "shared_demo_account" {
				t.Errorf("%s %s: got %d %v, want 403 shared_demo_account", c.method, c.path, code, body)
			}
		}

		// Language and time zone are free to try.
		code, body := e.do("PUT", "/client-api/me", demo, map[string]any{"name": me["name"], "phone": me["phone"], "country": me["country"], "city": me["city"], "language": "fa", "timezone": "Asia/Tehran"})
		if code != http.StatusOK || body["language"] != "fa" {
			t.Fatalf("language change: got %d %v", code, body)
		}

		// The password still works: nothing above changed it.
		e.login(seedEmail, seedPassword, "device-bbbbbbbb")

		// Another client is not locked.
		other, err := e.users.Register(t0, "own@example.com", "long-enough-password", Profile{Name: "Own"})
		if err != nil {
			t.Fatal(err)
		}
		own := call{token: e.login(other.Email, "long-enough-password", "device-cccccccc"), device: "device-cccccccc"}
		if _, me := e.do("GET", "/client-api/me", own, nil); me["sharedDemo"] != nil {
			t.Fatalf("an ordinary account is marked shared: %v", me)
		}
		code, body = e.do("POST", "/client-api/password", own, map[string]any{"currentPassword": "long-enough-password", "newPassword": "a brand new passphrase"})
		if code != http.StatusOK {
			t.Fatalf("own password change: got %d %v", code, body)
		}
	})
}
