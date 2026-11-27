package main

// Password policy for NEW passwords (sign-up and change): long enough, not
// the account's own email, not a run of one character or a keyboard/number
// sequence, and not one of the passwords that top every breach list. Existing
// passwords are left alone; they meet the policy the next time they change.

import (
	_ "embed"
	"fmt"
	"strings"
	"unicode"
)

//go:embed common_passwords.txt
var commonPasswordsText string

var commonPasswords = func() map[string]struct{} {
	m := map[string]struct{}{}
	for _, line := range strings.Split(commonPasswordsText, "\n") {
		if p := strings.TrimSpace(line); p != "" && !strings.HasPrefix(p, "#") {
			m[strings.ToLower(p)] = struct{}{}
		}
	}
	return m
}()

var weakSequences = []string{
	"0123456789", "9876543210", "abcdefghijklmnopqrstuvwxyz", "zyxwvutsrqponmlkjihgfedcba",
	"qwertyuiop", "poiuytrewq", "asdfghjkl", "lkjhgfdsa", "zxcvbnm", "mnbvcxz",
	"1qaz2wsx3edc", "qazwsxedc", "1q2w3e4r5t6y", "q1w2e3r4t5y6",
}

// checkNewPassword returns errInvalidInput with a reason a person can act on.
func checkNewPassword(password, email string) error {
	if err := validatePassword(password); err != nil {
		return err
	}
	lower := strings.ToLower(password)
	if email != "" {
		e := normalizeEmail(email)
		local, _, _ := strings.Cut(e, "@")
		if lower == e || (len(local) >= 4 && strings.Contains(lower, local) && len(lower)-len(local) < 4) {
			return fmt.Errorf("%w: choose a password that is not your email address", errInvalidInput)
		}
	}
	if _, common := commonPasswords[lower]; common {
		return fmt.Errorf("%w: that password is one of the most common and easily guessed — choose another", errInvalidInput)
	}
	// A common password with digits or symbols bolted on ("password123!").
	core := strings.TrimRightFunc(lower, func(r rune) bool { return unicode.IsDigit(r) || unicode.IsPunct(r) || unicode.IsSymbol(r) })
	if _, common := commonPasswords[core]; common && len(core) >= 5 {
		return fmt.Errorf("%w: that password is a common one with a few characters added — choose another", errInvalidInput)
	}
	if distinctRunes(lower) <= 2 {
		return fmt.Errorf("%w: use more than one or two different characters", errInvalidInput)
	}
	for _, seq := range weakSequences {
		if len(lower) >= 6 && strings.Contains(seq, lower) {
			return fmt.Errorf("%w: a keyboard or number sequence is easy to guess — choose another", errInvalidInput)
		}
	}
	return nil
}

func distinctRunes(s string) int {
	seen := map[rune]struct{}{}
	for _, r := range s {
		seen[r] = struct{}{}
	}
	return len(seen)
}
