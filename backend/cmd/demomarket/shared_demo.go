package main

import (
	"net/http"
	"os"
	"strings"
)

// The shared demo account is the seed client, whose password is public (the
// README, the deploy smoke test) so that anyone can sign in and try the
// client area. Nobody may take it over or leave something behind for the
// next visitor: its password, second factors, passkeys, sessions, personal
// and contact details, bank accounts and identity documents cannot be
// changed. Language and time zone stay free to try.
//
// SHARED_DEMO_ACCOUNT names the account by email (the seed by default);
// "none" turns the lock off.

const sharedDemoMessage = "This is the shared demo account, so its sign-in, security and personal details can't be changed. Create your own account to try this."

func sharedDemoAccount() string {
	v := strings.TrimSpace(os.Getenv("SHARED_DEMO_ACCOUNT"))
	switch strings.ToLower(v) {
	case "":
		return seedEmail
	case "none", "off":
		return ""
	}
	return v
}

func (s *securityService) isSharedDemo(u *User) bool {
	return s != nil && s.sharedDemo != "" && strings.EqualFold(u.Email, s.sharedDemo)
}

// lockedDemo refuses a change to the shared demo account, and says whether
// it did.
func (s *securityService) lockedDemo(w http.ResponseWriter, u *User) bool {
	if !s.isSharedDemo(u) {
		return false
	}
	s.err(w, http.StatusForbidden, "shared_demo_account", sharedDemoMessage)
	return true
}

// demoDetailsChanged says whether a profile update changes more than the
// language and time zone.
func demoDetailsChanged(s *securityService, u *User, next Profile) bool {
	return s.isSharedDemo(u) &&
		(next.Name != u.Name || next.Phone != u.Phone || next.Country != u.Country || next.City != u.City)
}

// meDTO is the signed-in client as /me shows them, marking the shared demo
// account so the client area can say why its settings are locked.
func (s *securityService) meDTO(u *User) map[string]any {
	dto := userDTO(u)
	if s.isSharedDemo(u) {
		dto["sharedDemo"] = true
	}
	return dto
}
