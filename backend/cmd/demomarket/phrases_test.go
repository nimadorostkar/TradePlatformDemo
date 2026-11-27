package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"
)

// render fills a template from DTO vars the way the client does: a value
// that is a phrase of its own ({"template", "vars"}) is filled in first.
func render(template string, vars any) string {
	m, _ := vars.(map[string]any)
	return regexp.MustCompile(`\{(\w+)\}`).ReplaceAllStringFunc(template, func(p string) string {
		switch v := m[p[1:len(p)-1]].(type) {
		case string:
			return v
		case map[string]any:
			inner, _ := v["template"].(string)
			return render(inner, v["vars"])
		}
		return p
	})
}

// wantTemplate checks that a DTO carries field's template and that it
// gives back the English text exactly.
func wantTemplate(t *testing.T, dto map[string]any, field, template string) {
	t.Helper()
	got, _ := dto[field+"Template"].(string)
	if got != template {
		t.Fatalf("%sTemplate = %q, want %q in %v", field, got, template, dto)
	}
	if english := render(got, dto["vars"]); english != dto[field] {
		t.Fatalf("%s: the template gives %q, the text is %q", field, english, dto[field])
	}
}

func TestPhraseFillsInItsValues(t *testing.T) {
	p := say("Deposit to {target} ({ref}) by {who}", "target", say("account {login}", "login", int64(100001)), "ref", "OP-000007", "unused", "x")
	if got := p.String(); got != "Deposit to account 100001 (OP-000007) by {who}" {
		t.Fatalf("String = %q", got)
	}
	if _, kept := p.Vars["unused"]; kept {
		t.Fatal("a value the wording does not use is left out")
	}
	if p.Vars["target"].(phrase).Vars["login"] != "100001" {
		t.Fatalf("numbers are sent as text: %v", p.Vars)
	}
	if got := say("Your passkey \"{name}\"", "name", "{brand}").String(); got != `Your passkey "{brand}"` {
		t.Fatalf("a value is never read as a placeholder: %q", got)
	}
	if v := mergeVars(say("A {a}", "a", "1"), say("B {b}", "b", "2")); v["a"] != "1" || v["b"] != "2" {
		t.Fatalf("mergeVars = %v", v)
	}
}

// The English stays word for word what it was before the templates.
func TestPhrasesKeepTheEnglish(t *testing.T) {
	for d, want := range map[time.Duration]string{0: "a short time", time.Hour: "1 hour", 24 * time.Hour: "24 hours", 90 * time.Minute: "1.5 hours", 30 * time.Minute: "30 minutes"} {
		if got := holdPhrase(d).String(); got != want {
			t.Errorf("holdPhrase(%v) = %q, want %q", d, got, want)
		}
	}
	ops := []struct {
		op   MoneyOp
		want string
	}{
		{MoneyOp{Kind: "deposit", Target: ledgerWallet}, "Deposit to wallet"},
		{MoneyOp{Kind: "deposit", Method: "demo", Target: "login:100002"}, "Demo top-up to account 100002"},
		{MoneyOp{Kind: "withdrawal", Source: "login:100003"}, "Withdrawal from account 100003"},
		{MoneyOp{Kind: "rebate", Target: ledgerWallet}, "Partner rebate to wallet"},
		{MoneyOp{Kind: "bonus", Detail: map[string]any{"promo": "GOLD100"}}, "Promotion bonus (GOLD100)"},
		{MoneyOp{Kind: "bonus"}, "Promotion bonus"},
		{MoneyOp{Kind: "transfer", Source: "login:100001", Target: ledgerWallet}, "Transfer from account 100001 to wallet"},
		{MoneyOp{Kind: "transfer", Source: ledgerWallet, Target: ledgerBonus}, "Transfer from wallet to " + ledgerBonus},
	}
	for _, c := range ops {
		if got := opTitle(&c.op); got != c.want {
			t.Errorf("opTitle = %q, want %q", got, c.want)
		}
	}
	w := &MoneyOp{Kind: "withdrawal", Source: ledgerWallet}
	for _, c := range []struct {
		e        LedgerEntry
		released bool
		want     string
	}{
		{LedgerEntry{Account: ledgerHold, Amount: 100}, false, "Held for Withdrawal from wallet"},
		{LedgerEntry{Account: ledgerHold, Amount: -100}, true, "Hold released: Withdrawal from wallet"},
		{LedgerEntry{Account: ledgerHold, Amount: -100}, false, "Paid out: Withdrawal from wallet"},
		{LedgerEntry{Account: ledgerWallet, Amount: -100}, false, "Withdrawal from wallet"},
	} {
		if got := entryPhrase(w, c.e, c.released).String(); got != c.want {
			t.Errorf("entryPhrase = %q, want %q", got, c.want)
		}
	}
	if got := entryPhrase(&MoneyOp{Kind: "deposit", Target: "login:7"}, LedgerEntry{Account: ledgerHold, Amount: -5}, false).String(); got != "Completed: Deposit to account 7" {
		t.Errorf("completed entry = %q", got)
	}

	tooSmall := "the copy would have been smaller than 0.1 lot. Raise the multiplier or switch to a fixed size."
	noMoney := "the account did not have enough free margin for it."
	for _, c := range []struct {
		symbols []string
		count   int
		reason  string
		why     string
	}{
		{[]string{"EURUSD"}, 1, "", tooSmall},
		{[]string{"EURUSD"}, 1, copySkipNoMoney, noMoney},
		{[]string{"EURUSD", "XAUUSD"}, 3, "", tooSmall},
		{[]string{"EURUSD", "XAUUSD"}, 3, copySkipNoMoney, noMoney},
	} {
		what := "A " + c.symbols[0] + " trade"
		if c.count > 1 {
			what = fmt.Sprintf("%d trades (%s)", c.count, strings.Join(c.symbols, ", "))
		}
		want := fmt.Sprintf("%s of %s was not copied to account %d: %s", what, "Steady Growth", 100004, c.why)
		if got := notCopiedPhrase(c.count, c.symbols, "Steady Growth", 100004, c.reason).String(); got != want {
			t.Errorf("notCopiedPhrase = %q, want %q", got, want)
		}
	}

	rejected := &KYCReview{Step: stepAddress, Status: reviewRejected, Reason: "The document is blurred."}
	if title, body := decisionText(rejected); title.String() != "Your proof of address was not accepted" ||
		body.String() != "The document is blurred. Upload a new one on the Verification page." {
		t.Errorf("rejected = %q / %q", title, body)
	}
	if title, _ := decisionText(&KYCReview{Step: stepSuitability, Status: reviewRejected}); title.String() != "Your  was not accepted" {
		t.Errorf("a step without a document = %q", title)
	}
	if title, body := decisionText(&KYCReview{Status: "other"}); title.String() != "Verification updated" || body.String() != "" || body.Template != "" {
		t.Errorf("other = %q / %q", title, body)
	}

	allocations := func(n int) *MoneyOp {
		list := []allocation{{Method: "card", Label: "Visa test card •••• 4242", Amount: 15000}, {Method: "bank", Label: "West Bank •••• 5432", Amount: 35000}, {Method: "bank", Label: "Bank account •••• 0001", Amount: 100}}
		return &MoneyOp{ID: 12, Detail: map[string]any{"allocations": allocationsDetail(list[:n])}}
	}
	for n, want := range map[int]string{
		1: "Your withdrawal OP-000012 was sent: 150.00 USD to Visa test card •••• 4242.",
		2: "Your withdrawal OP-000012 was sent: 150.00 USD to Visa test card •••• 4242, 350.00 USD to West Bank •••• 5432.",
		3: "Your withdrawal OP-000012 was sent: 150.00 USD to Visa test card •••• 4242, 350.00 USD to West Bank •••• 5432, 1.00 USD to Bank account •••• 0001.",
	} {
		if got := withdrawalSentPhrase(allocations(n)).String(); got != want {
			t.Errorf("withdrawal sent (%d) = %q, want %q", n, got, want)
		}
	}
}

// Notifications, operations, wallet entries and the points history send
// their English text as before, with the template and values beside it.
func TestDTOsCarryTemplates(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		uid, tok := e.newClient("phrases@example.com")
		e.sweepRewards()
		live := e.liveAccount(tok, 1900)
		e.roundTrip(live, 15000)
		e.sweepRewards()
		account := strconv.FormatInt(live, 10)

		// The deposit: its notification, the operation and the history.
		_, page := e.do("GET", "/client-api/notifications?category=payments", call{token: tok}, nil)
		items, _ := page["items"].([]any)
		if len(items) != 1 {
			t.Fatalf("payments notifications = %v", page)
		}
		n := items[0].(map[string]any)
		wantTemplate(t, n, "title", "Deposit received")
		wantTemplate(t, n, "body", "{amount} USD was credited to your {endpoint} ({reference}).")
		vars := n["vars"].(map[string]any)
		endpoint := vars["endpoint"].(map[string]any)
		if endpoint["template"] != "account {login}" || endpoint["vars"].(map[string]any)["login"] != account {
			t.Fatalf("the endpoint is a phrase of its own: %v", vars)
		}
		if want := fmt.Sprintf("%s USD was credited to your account %s (%s).", vars["amount"], account, vars["reference"]); n["body"] != want {
			t.Fatalf("body = %q, want %q", n["body"], want)
		}

		ops := e.list("GET", "/client-api/operations", call{token: tok})
		if len(ops) != 1 {
			t.Fatalf("operations = %v", ops)
		}
		wantTemplate(t, ops[0], "title", "Deposit to {target}")
		if ops[0]["title"] != "Deposit to account "+account {
			t.Fatalf("title = %q", ops[0]["title"])
		}

		w := e.wallet(tok)
		entries := w["entries"].([]any)
		if len(entries) == 0 {
			t.Fatalf("wallet = %v", w)
		}
		for _, raw := range entries {
			entry := raw.(map[string]any)
			if entry["description"] == "Held for Deposit to account "+account {
				wantTemplate(t, entry, "description", "Held for {operation}")
			}
			if render(entry["descriptionTemplate"].(string), entry["vars"]) != entry["description"] {
				t.Fatalf("entry = %v", entry)
			}
		}

		_, view := e.do("GET", "/client-api/rewards", call{token: tok}, nil)
		history := view["history"].([]any)
		if len(history) != 1 {
			t.Fatalf("history = %v", history)
		}
		points := history[0].(map[string]any)
		wantTemplate(t, points, "detail", "{symbol} {lots} lot on account {login}")
		if points["detail"] != "EURUSD 1.5 lot on account "+account {
			t.Fatalf("detail = %q", points["detail"])
		}
		for _, raw := range view["promotions"].([]any) {
			p := raw.(map[string]any)
			if p["code"] == "LOYAL25" {
				wantTemplate(t, p, "reason", "Reach {tier} tier to take this.")
				if p["reason"] != "Reach Silver tier to take this." || p["vars"].(map[string]any)["tier"].(map[string]any)["template"] != "Silver" {
					t.Fatalf("promotion = %v", p)
				}
			}
		}

		// A security alert with a duration and a word of its own in it.
		e.sec.holdFor = 24 * time.Hour
		code, out := e.do("POST", "/client-api/password", call{token: tok}, map[string]any{"currentPassword": "a-long-test-password", "newPassword": "another long passphrase"})
		if code != http.StatusOK {
			t.Fatalf("password = %d %v", code, out)
		}
		_, page = e.do("GET", "/client-api/notifications?category=security", call{token: tok}, nil)
		n = page["items"].([]any)[0].(map[string]any)
		wantTemplate(t, n, "title", "Your password was changed")
		wantTemplate(t, n, "body", "The password for your {brand} account was changed and every other device was signed out. Withdrawals are paused for {hold} as a precaution. If you did not do this, contact support at once.")
		if want := fmt.Sprintf("The password for your %s account was changed and every other device was signed out. Withdrawals are paused for 24 hours as a precaution. If you did not do this, contact support at once.", e.sec.brand); n["body"] != want {
			t.Fatalf("body = %q", n["body"])
		}

		// Older rows, and notify's plain text, carry no template.
		u, _ := e.users.UserByID(t0, uid)
		e.sec.notify(t0, u, "support", "Plain", "Shown as it is.", "/support")
		_, page = e.do("GET", "/client-api/notifications?category=support", call{token: tok}, nil)
		n = page["items"].([]any)[0].(map[string]any)
		if _, has := n["titleTemplate"]; has || n["title"] != "Plain" {
			t.Fatalf("plain = %v", n)
		}
	})
}

// A failure built with values keeps its template in the operation.
func TestFailureTemplate(t *testing.T) {
	ch := withFailure(opChange{Status: opFailed}, say("{cause} The amount was returned to account {account}.", "cause", say(friendly(errBrokerNoMoney)), "account", int64(100009)))
	if *ch.Failure != "Not enough free margin on the trading account. The amount was returned to account 100009." {
		t.Fatalf("failure = %q", *ch.Failure)
	}
	op := &MoneyOp{ID: 3, Kind: "transfer", Status: opFailed, Source: "login:100009", Target: "login:100010", Failure: *ch.Failure, Detail: ch.Detail}
	raw, err := json.Marshal((&payments{}).opDTO(op))
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	_ = json.Unmarshal(raw, &m)
	wantTemplate(t, m, "failure", "{cause} The amount was returned to account {account}.")
	wantTemplate(t, m, "title", "Transfer from {source} to {target}")
}
