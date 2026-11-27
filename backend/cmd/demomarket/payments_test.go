package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
)

const adminTestToken = "admin-test-token"

// verifiedBank gives the user a verified bank account directly in the
// store, without the step-up and hold that adding one through the API
// brings.
func (e *secEnv) verifiedBank(email string) {
	e.t.Helper()
	iban, _ := normalizeIBAN("GB82 WEST 1234 5698 7654 32")
	if _, err := e.users.AddBankAccount(t0, BankAccount{UserID: e.userID(email), Holder: seedName, IBANSealed: "x", IBANHash: "h-" + email, Last4: iban[len(iban)-4:], BankName: "West Bank", Status: "verified"}); err != nil {
		e.t.Fatal(err)
	}
}

func (e *secEnv) admin() {
	only := func(next http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("Authorization") != "Bearer "+adminTestToken {
				w.WriteHeader(http.StatusNotFound)
				return
			}
			next(w, r)
		}
	}
	e.pay.mountAdmin(e.mux, only)
	e.kyc.mountAdmin(e.mux, only)
	e.support.mountAdmin(e.mux, only)
	e.partners.mountAdmin(e.mux, only)
}

// form posts the hosted checkout's form; it returns the status and Location.
func (e *secEnv) form(path string, values url.Values) (int, string) {
	e.t.Helper()
	r := httptest.NewRequest(http.MethodPost, path, strings.NewReader(values.Encode()))
	r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	w := httptest.NewRecorder()
	e.mux.ServeHTTP(w, r)
	return w.Code, w.Header().Get("Location")
}

func (e *secEnv) page(path string) (int, string) {
	e.t.Helper()
	r := httptest.NewRequest(http.MethodGet, path, nil)
	w := httptest.NewRecorder()
	e.mux.ServeHTTP(w, r)
	return w.Code, w.Body.String()
}

func (e *secEnv) wallet(tok string) map[string]any {
	e.t.Helper()
	code, body := e.do("GET", "/client-api/wallet", call{token: tok}, nil)
	if code != http.StatusOK {
		e.t.Fatalf("wallet = %d %v", code, body)
	}
	return body
}

// cardDeposit pays a card deposit through the hosted checkout.
func (e *secEnv) cardDeposit(tok, target string, amount float64, approve bool) map[string]any {
	e.t.Helper()
	code, op := e.do("POST", "/client-api/deposits", call{token: tok, key: "dep-" + randomToken()[:12]}, map[string]any{"amount": amount, "method": "card", "target": target, "returnPath": "/deposit"})
	if code != http.StatusCreated || op["status"] != "pending" || op["phase"] != "checkout" {
		e.t.Fatalf("card deposit = %d %v", code, op)
	}
	decision := "decline"
	if approve {
		decision = "approve"
	}
	if code, loc := e.form(op["checkoutPath"].(string), url.Values{"decision": {decision}}); code != http.StatusSeeOther || !strings.HasPrefix(loc, "/deposit?op=") {
		e.t.Fatalf("checkout post = %d %q", code, loc)
	}
	_, after := e.do("GET", fmt.Sprintf("/client-api/operations/%v", op["id"]), call{token: tok}, nil)
	return after
}

func TestDepositThroughHostedCheckout(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		tok := e.login(seedEmail, seedPassword, "device-aaaaaaaa")
		req := map[string]any{"amount": 250, "method": "card", "target": "wallet", "returnPath": "/deposit"}
		if code, body := e.do("POST", "/client-api/deposits", call{token: tok}, req); code != http.StatusBadRequest || body["code"] != "idempotency_key_required" {
			t.Fatalf("no key = %d %v", code, body)
		}
		code, op := e.do("POST", "/client-api/deposits", call{token: tok, key: "deposit-key-1"}, req)
		if code != http.StatusCreated || op["status"] != "pending" || op["phase"] != "checkout" || op["checkoutPath"] == nil {
			t.Fatalf("deposit = %d %v", code, op)
		}
		// The same request again is the same operation; the same key for
		// something else is refused.
		if code, again := e.do("POST", "/client-api/deposits", call{token: tok, key: "deposit-key-1"}, req); code != http.StatusOK || again["id"] != op["id"] {
			t.Fatalf("retry = %d %v", code, again)
		}
		req["amount"] = 999
		if code, body := e.do("POST", "/client-api/deposits", call{token: tok, key: "deposit-key-1"}, req); code != http.StatusConflict || body["code"] != "idempotency_key_reused" {
			t.Fatalf("reused key = %d %v", code, body)
		}
		if w := e.wallet(tok); w["available"] != 0.0 {
			t.Fatalf("nothing is credited before payment: %v", w)
		}

		path := op["checkoutPath"].(string)
		if code, html := e.page(path); code != http.StatusOK || !strings.Contains(html, "TEST MODE") || !strings.Contains(html, "250.00 USD") {
			t.Fatalf("checkout page = %d", code)
		}
		forged := strings.Replace(path, "t=", "t=1", 1)
		if code, _ := e.page(forged); code != http.StatusNotFound {
			t.Fatalf("a forged link must not open the page, got %d", code)
		}
		if code, _ := e.form(forged, url.Values{"decision": {"approve"}}); code != http.StatusNotFound {
			t.Fatal("a forged link must not pay")
		}
		if code, loc := e.form(path, url.Values{"decision": {"approve"}}); code != http.StatusSeeOther || loc != fmt.Sprintf("/deposit?op=%v", op["id"]) {
			t.Fatalf("approve = %d %q", code, loc)
		}
		_, done := e.do("GET", fmt.Sprintf("/client-api/operations/%v", op["id"]), call{token: tok}, nil)
		if done["status"] != "applied" || done["card"] == nil {
			t.Fatalf("after approval: %v", done)
		}
		// Approving twice books it once.
		e.form(path, url.Values{"decision": {"approve"}})
		if w := e.wallet(tok); w["available"] != 250.0 || w["held"] != 0.0 {
			t.Fatalf("wallet after deposit: %v", w)
		}
		if code, html := e.page(path); code != http.StatusOK || strings.Contains(html, "Approve payment") {
			t.Fatal("a paid checkout must not offer to pay again")
		}

		declined := e.cardDeposit(tok, "wallet", 40, false)
		if declined["status"] != "failed" || !strings.Contains(declined["failure"].(string), "declined") {
			t.Fatalf("declined: %v", declined)
		}
		if w := e.wallet(tok); w["available"] != 250.0 {
			t.Fatalf("a declined payment credits nothing: %v", w)
		}

		// Straight to a live account: the trading balance moves once.
		acct, _ := e.users.AccountByLogin(t0, 1010)
		toAccount := e.cardDeposit(tok, "1010", 100, true)
		after, _ := e.users.AccountByLogin(t0, 1010)
		if toAccount["status"] != "applied" || after.Balance != acct.Balance+100 {
			t.Fatalf("deposit to account: %v; balance %.2f → %.2f", toAccount, acct.Balance, after.Balance)
		}

		// Deposits count against the verification limit.
		_, v := e.do("GET", "/client-api/verification", call{token: tok}, nil)
		if got := v["verification"].(map[string]any)["depositedTotal"]; got != 350.0 {
			t.Fatalf("deposited total = %v", got)
		}
		ops := e.list("GET", "/client-api/operations", call{token: tok})
		if len(ops) != 3 {
			t.Fatalf("operations = %d", len(ops))
		}
	})
}

func TestDepositLimitAndWireConfirmation(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		e.admin()
		tok := e.login(seedEmail, seedPassword, "device-aaaaaaaa")
		// At level 1 (identity not yet verified): 2,000 USD in deposits.
		if err := e.users.SetKYC(t0, e.userID(seedEmail), kycUnverified); err != nil {
			t.Fatal(err)
		}
		code, body := e.do("POST", "/client-api/deposits", call{token: tok, key: "too-much-1"}, map[string]any{"amount": 2500, "method": "wire", "target": "wallet"})
		if code != http.StatusForbidden || body["code"] != "deposit_limit" {
			t.Fatalf("over the limit = %d %v", code, body)
		}
		code, wire := e.do("POST", "/client-api/deposits", call{token: tok, key: "wire-key-1"}, map[string]any{"amount": 1500, "method": "wire", "target": "wallet"})
		if code != http.StatusCreated || wire["phase"] != "wire" || wire["wire"] == nil {
			t.Fatalf("wire = %d %v", code, wire)
		}
		// A pending wire already uses up its share of the limit.
		if code, body := e.do("POST", "/client-api/deposits", call{token: tok, key: "card-key-2"}, map[string]any{"amount": 600, "method": "card", "target": "wallet"}); code != http.StatusForbidden {
			t.Fatalf("pending deposits count = %d %v", code, body)
		}
		if code, _ := e.do("POST", fmt.Sprintf("/admin/payments/%v/confirm-wire", wire["id"]), call{token: tok}, nil); code != http.StatusNotFound {
			t.Fatal("staff routes need the admin token")
		}
		// The bank says 1,450 arrived: that is what is credited.
		code, done := e.do("POST", fmt.Sprintf("/admin/payments/%v/confirm-wire", wire["id"]), call{token: adminTestToken}, map[string]any{"amount": 1450})
		if code != http.StatusOK || done["status"] != "applied" || done["amount"] != 1450.0 {
			t.Fatalf("confirm wire = %d %v", code, done)
		}
		if w := e.wallet(tok); w["available"] != 1450.0 {
			t.Fatalf("wallet = %v", w)
		}
		if code, _ := e.do("POST", fmt.Sprintf("/admin/payments/%v/confirm-wire", wire["id"]), call{token: adminTestToken}, nil); code != http.StatusConflict {
			t.Fatal("a wire is confirmed once")
		}
	})
}

func TestWebhookChecksSignatureAndReplays(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		tok := e.login(seedEmail, seedPassword, "device-aaaaaaaa")
		_, op := e.do("POST", "/client-api/deposits", call{token: tok, key: "webhook-key-1"}, map[string]any{"amount": 100, "method": "card", "target": "wallet"})
		id := int64(op["id"].(float64))
		// The provider reports 90.00 received: that, not the 100 asked for,
		// is credited.
		body, _ := json.Marshal(pspEvent{ID: "evt_1", Type: "payment.succeeded", OpID: id, Ref: "pay_1", Amount: 9000, Currency: "USD", Card: "Visa test card •••• 4242"})
		send := func(sig string) (int, map[string]any) {
			r := httptest.NewRequest(http.MethodPost, "/client-api/psp/webhook", strings.NewReader(string(body)))
			r.Header.Set("X-PSP-Signature", sig)
			w := httptest.NewRecorder()
			e.mux.ServeHTTP(w, r)
			var out map[string]any
			_ = json.Unmarshal(w.Body.Bytes(), &out)
			return w.Code, out
		}
		now := time.Now().Unix()
		if code, _ := send(""); code != http.StatusUnauthorized {
			t.Fatal("an unsigned event must be refused")
		}
		if code, _ := send(fmt.Sprintf("t=%d,v1=%s", now, strings.Repeat("00", 32))); code != http.StatusUnauthorized {
			t.Fatal("a wrong signature must be refused")
		}
		if code, _ := send(e.pay.sign(now-600, body)); code != http.StatusUnauthorized {
			t.Fatal("an old signature must be refused")
		}
		sig := e.pay.sign(now, body)
		if code, out := send(sig); code != http.StatusOK || out["received"] != true || out["duplicate"] != nil {
			t.Fatalf("good event = %d %v", code, out)
		}
		if code, out := send(sig); code != http.StatusOK || out["duplicate"] != true {
			t.Fatalf("replay = %d %v", code, out)
		}
		if w := e.wallet(tok); w["available"] != 90.0 {
			t.Fatalf("wallet = %v", w)
		}
		_, after := e.do("GET", fmt.Sprintf("/client-api/operations/%d", id), call{token: tok}, nil)
		if after["amount"] != 90.0 || after["status"] != "applied" {
			t.Fatalf("operation = %v", after)
		}
	})
}

func TestTransfersMoveOnceAndFailCleanly(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		tok := e.login(seedEmail, seedPassword, "device-aaaaaaaa")
		e.cardDeposit(tok, "wallet", 500, true)
		balance := func(login int64) float64 {
			a, _ := e.users.AccountByLogin(t0, login)
			return a.Balance
		}
		b1010, b2020 := balance(1010), balance(2020)

		in := map[string]any{"source": "wallet", "target": "1010", "amount": 200}
		code, op := e.do("POST", "/client-api/transfers", call{token: tok, key: "transfer-key-1"}, in)
		if code != http.StatusCreated || op["status"] != "applied" {
			t.Fatalf("wallet → account = %d %v", code, op)
		}
		if code, again := e.do("POST", "/client-api/transfers", call{token: tok, key: "transfer-key-1"}, in); code != http.StatusOK || again["id"] != op["id"] {
			t.Fatalf("retry = %d %v", code, again)
		}
		if balance(1010) != b1010+200 {
			t.Fatalf("1010 moved %.2f, want 200 once", balance(1010)-b1010)
		}
		if w := e.wallet(tok); w["available"] != 300.0 || w["held"] != 0.0 {
			t.Fatalf("wallet = %v", w)
		}

		if code, op := e.do("POST", "/client-api/transfers", call{token: tok, key: "transfer-key-2"}, map[string]any{"source": "1010", "target": "wallet", "amount": 50}); code != http.StatusCreated || op["status"] != "applied" {
			t.Fatalf("account → wallet = %d %v", code, op)
		}
		if code, op := e.do("POST", "/client-api/transfers", call{token: tok, key: "transfer-key-3"}, map[string]any{"source": "1010", "target": "2020", "amount": 75}); code != http.StatusCreated || op["status"] != "applied" {
			t.Fatalf("account → account = %d %v", code, op)
		}
		if balance(1010) != b1010+200-50-75 || balance(2020) != b2020+75 {
			t.Fatalf("balances 1010 %.2f 2020 %.2f", balance(1010)-b1010, balance(2020)-b2020)
		}

		if code, body := e.do("POST", "/client-api/transfers", call{token: tok, key: "transfer-key-4"}, map[string]any{"source": "wallet", "target": "1010", "amount": 5000}); code != http.StatusUnprocessableEntity || body["code"] != "insufficient_funds" {
			t.Fatalf("more than the wallet holds = %d %v", code, body)
		}
		code, body := e.do("POST", "/client-api/transfers", call{token: tok, key: "transfer-key-5"}, map[string]any{"source": "2020", "target": "wallet", "amount": 900000})
		if code != http.StatusUnprocessableEntity || body["code"] != "operation_failed" {
			t.Fatalf("more than the free margin = %d %v", code, body)
		}
		if w := e.wallet(tok); w["available"] != 350.0 {
			t.Fatalf("a failed transfer moves nothing: %v", w)
		}
		if code, _ := e.do("POST", "/client-api/transfers", call{token: tok, key: "transfer-key-6"}, map[string]any{"source": "wallet", "target": "9999", "amount": 5}); code != http.StatusNotFound {
			t.Fatal("someone else's account is not found")
		}
		code, demo := e.do("POST", "/client-api/accounts/open", call{token: tok}, map[string]any{"typeId": 57, "kind": "demo"})
		if code != http.StatusCreated {
			t.Fatalf("open demo = %d %v", code, demo)
		}
		if code, body := e.do("POST", "/client-api/transfers", call{token: tok, key: "transfer-key-7"}, map[string]any{"source": "wallet", "target": demo["login"], "amount": 5}); code != http.StatusBadRequest || body["code"] != "mixed_kinds" {
			t.Fatalf("wallet → demo = %d %v", code, body)
		}
		if _, err := e.users.VerifyLedger(t0); err != nil {
			t.Fatal(err)
		}
		if pg, ok := e.users.(*pgStore); ok {
			for _, sql := range []string{`UPDATE ledger_entries SET amount_minor = 0`, `DELETE FROM ledger_entries`} {
				if _, err := pg.pool.Exec(t0, sql); err == nil || !strings.Contains(err.Error(), "append-only") {
					t.Fatalf("%s must be refused, got %v", sql, err)
				}
			}
		}
	})
}

func TestSettlerFinishesOrUndoesHalfDoneSteps(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		tok := e.login(seedEmail, seedPassword, "device-aaaaaaaa")
		e.cardDeposit(tok, "wallet", 300, true)
		id := e.userID(seedEmail)
		// Two wallet → account transfers that stopped after the hold: the
		// first reached the trading server, the second did not.
		start := func(key string) *MoneyOp {
			op, _, err := e.users.CreateOp(t0, MoneyOp{UserID: id, Key: key, Kind: "transfer", Status: opPending, Phase: phaseBroker, Amount: 10000, Currency: "USD",
				Method: "internal", Source: ledgerWallet, Target: loginRef(1010), Detail: map[string]any{}}, move(ledgerWallet, ledgerHold, 10000))
			if err != nil {
				t.Fatal(err)
			}
			return op
		}
		reached, lost := start("stuck-1"), start("stuck-2")
		ticket, err := e.broker.BalanceOnce(1010, 100, opComment(reached, "in"))
		if err != nil {
			t.Fatal(err)
		}
		before, _ := e.users.AccountByLogin(t0, 1010)

		e.pay.sweep(t0) // too recent to touch
		if op, _ := e.users.OpByID(t0, reached.ID); op.Status != opPending {
			t.Fatal("a step in flight is left alone")
		}
		e.pay.now = func() time.Time { return time.Now().Add(10 * time.Minute) }
		e.pay.sweep(t0)
		if op, _ := e.users.OpByID(t0, reached.ID); op.Status != opApplied || op.DealIn != ticket {
			t.Fatalf("the step that happened is recorded: %+v", op)
		}
		if op, _ := e.users.OpByID(t0, lost.ID); op.Status != opFailed {
			t.Fatalf("the step that never happened fails: %+v", op)
		}
		after, _ := e.users.AccountByLogin(t0, 1010)
		if after.Balance != before.Balance {
			t.Fatal("the settler must not move money itself")
		}
		if w := e.wallet(tok); w["available"] != 200.0 || w["held"] != 0.0 {
			t.Fatalf("wallet = %v", w)
		}
		// Repeating a step with the same comment never applies it twice.
		if again, err := e.broker.BalanceOnce(1010, 100, opComment(reached, "in")); err != nil || again != ticket {
			t.Fatalf("repeat = %d %v", again, err)
		}
		if a, _ := e.users.AccountByLogin(t0, 1010); a.Balance != before.Balance {
			t.Fatal("a repeated step moved money")
		}
	})
}

func TestWithdrawalReturnsToSourceAndSettles(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		e.admin()
		e.sec.holdFor = 0 // adding a bank account would otherwise pause withdrawals
		tok := e.login(seedEmail, seedPassword, "device-aaaaaaaa")
		id := e.userID(seedEmail)
		if err := e.users.SetKYC(t0, id, kycUnverified); err != nil {
			t.Fatal(err)
		}
		e.cardDeposit(tok, "wallet", 300, true)
		wire := map[string]any{"amount": 700, "method": "wire", "target": "wallet"}
		_, w := e.do("POST", "/client-api/deposits", call{token: tok, key: "wire-key-1"}, wire)
		e.do("POST", fmt.Sprintf("/admin/payments/%v/confirm-wire", w["id"]), call{token: adminTestToken}, nil)

		code, preview := e.do("POST", "/client-api/withdrawals/preview", call{token: tok}, map[string]any{"amount": 500, "source": "wallet"})
		if code != http.StatusOK || preview["needsBankAccount"] != true || preview["bankAmount"] != 350.0 {
			t.Fatalf("preview = %d %v", code, preview)
		}
		req := map[string]any{"amount": 500, "source": "wallet"}
		if code, body := e.do("POST", "/client-api/withdrawals", call{token: tok, key: "wd-key-1"}, req); code != http.StatusConflict || body["code"] != "bank_account_required" {
			t.Fatalf("no bank account = %d %v", code, body)
		}

		bank := map[string]any{"holder": "demo  trader", "iban": "GB82 WEST 1234 5698 7654 32", "bankName": "West Bank"}
		if code, body := e.do("POST", "/client-api/bank-accounts", call{token: tok}, map[string]any{"holder": "Demo Trader", "iban": "GB82 WEST 1234 5698 7654 33"}); code != http.StatusBadRequest || body["code"] != "invalid_iban" {
			t.Fatalf("bad IBAN = %d %v", code, body)
		}
		if code, body := e.do("POST", "/client-api/bank-accounts", call{token: tok}, bank); code != http.StatusForbidden || body["action"] != "bank_account_change" {
			t.Fatalf("add bank without step-up = %d %v", code, body)
		}
		up := e.stepUpWith(call{token: tok}, "bank_account_change", map[string]any{"method": "password", "password": seedPassword})
		code, added := e.do("POST", "/client-api/bank-accounts", call{token: tok, stepUp: up}, bank)
		if code != http.StatusCreated || added["status"] != "pending" || added["reason"] != reasonAwaitingIdentity || added["last4"] != "5432" {
			t.Fatalf("add bank = %d %v", code, added)
		}
		up = e.stepUpWith(call{token: tok}, "bank_account_change", map[string]any{"method": "password", "password": seedPassword})
		if code, _ := e.do("POST", "/client-api/bank-accounts", call{token: tok, stepUp: up}, bank); code != http.StatusConflict {
			t.Fatal("the same account twice must be refused")
		}
		// Verified once the identity is.
		if err := e.users.SetKYC(t0, id, kycVerified); err != nil {
			t.Fatal(err)
		}
		if list := e.list("GET", "/client-api/bank-accounts", call{token: tok}); len(list) != 1 || list[0]["status"] != "verified" {
			t.Fatalf("bank accounts = %v", list)
		}

		withdrawUp := func() string {
			return e.stepUpWith(call{token: tok}, "withdrawal", map[string]any{"method": "password", "password": seedPassword})
		}
		code, op := e.do("POST", "/client-api/withdrawals", call{token: tok, key: "wd-key-2", stepUp: withdrawUp()}, req)
		if code != http.StatusCreated || op["status"] != "pending" || op["phase"] != "review" {
			t.Fatalf("withdrawal = %d %v", code, op)
		}
		allocs := op["allocations"].([]any)
		if len(allocs) != 2 || allocs[0].(map[string]any)["amount"] != 150.0 || allocs[1].(map[string]any)["amount"] != 350.0 {
			t.Fatalf("allocations = %v", allocs)
		}
		// The retry needs no second confirmation and creates nothing new.
		if code, again := e.do("POST", "/client-api/withdrawals", call{token: tok, key: "wd-key-2"}, req); code != http.StatusOK || again["id"] != op["id"] {
			t.Fatalf("retry = %d %v", code, again)
		}
		if w := e.wallet(tok); w["available"] != 500.0 || w["held"] != 500.0 {
			t.Fatalf("held from the request: %v", w)
		}

		// Cancelled: back in the wallet. Someone else cannot see or cancel it.
		other, err := e.users.Register(t0, "other@example.com", "violet hammock orbit", Profile{Name: "O"})
		if err != nil {
			t.Fatal(err)
		}
		otherTok, _ := e.users.CreateSession(t0, other.ID, SessionMeta{})
		if code, _ := e.do("GET", fmt.Sprintf("/client-api/operations/%v", op["id"]), call{token: otherTok}, nil); code != http.StatusNotFound {
			t.Fatal("another client's operation must be not found")
		}
		if code, _ := e.do("POST", fmt.Sprintf("/client-api/withdrawals/%v/cancel", op["id"]), call{token: otherTok}, nil); code != http.StatusNotFound {
			t.Fatal("another client cannot cancel it")
		}
		if code, c := e.do("POST", fmt.Sprintf("/client-api/withdrawals/%v/cancel", op["id"]), call{token: tok}, nil); code != http.StatusOK || c["status"] != "cancelled" {
			t.Fatalf("cancel = %d %v", code, c)
		}
		if w := e.wallet(tok); w["available"] != 1000.0 || w["held"] != 0.0 {
			t.Fatalf("after cancel: %v", w)
		}

		// Sent once the review period ends.
		_, op = e.do("POST", "/client-api/withdrawals", call{token: tok, key: "wd-key-3", stepUp: withdrawUp()}, map[string]any{"amount": 400, "source": "wallet"})
		e.pay.now = func() time.Time { return time.Now().Add(time.Hour) }
		e.pay.sweep(t0)
		_, sent := e.do("GET", fmt.Sprintf("/client-api/operations/%v", op["id"]), call{token: tok}, nil)
		if sent["status"] != "applied" {
			t.Fatalf("after review: %v", sent)
		}
		e.pay.now = time.Now

		// Rejected by staff: back in the wallet.
		_, op = e.do("POST", "/client-api/withdrawals", call{token: tok, key: "wd-key-4", stepUp: withdrawUp()}, map[string]any{"amount": 100, "source": "wallet"})
		code, rejected := e.do("POST", fmt.Sprintf("/admin/payments/%v/reject", op["id"]), call{token: adminTestToken}, map[string]any{"reason": "Test rejection."})
		if code != http.StatusOK || rejected["status"] != "rejected" {
			t.Fatalf("reject = %d %v", code, rejected)
		}
		w = e.wallet(tok)
		if w["available"] != 600.0 || w["held"] != 0.0 {
			t.Fatalf("after send and reject: %v", w)
		}
		// The ledger says which holds came back and which were paid out.
		said := map[string]int{}
		for _, row := range w["entries"].([]any) {
			d, _ := row.(map[string]any)["description"].(string)
			said[strings.SplitN(d, ":", 2)[0]]++
		}
		if said["Hold released"] != 2 || said["Paid out"] != 1 {
			t.Fatalf("ledger descriptions: %v", said)
		}

		// From a trading account: the balance leaves at the request.
		acct, _ := e.users.AccountByLogin(t0, 1010)
		code, fromAcct := e.do("POST", "/client-api/withdrawals", call{token: tok, key: "wd-key-5", stepUp: withdrawUp()}, map[string]any{"amount": 50, "source": "1010"})
		if code != http.StatusCreated || fromAcct["phase"] != "review" {
			t.Fatalf("withdraw from account = %d %v", code, fromAcct)
		}
		if a, _ := e.users.AccountByLogin(t0, 1010); a.Balance != acct.Balance-50 {
			t.Fatalf("1010 balance %.2f → %.2f", acct.Balance, a.Balance)
		}
		if n, err := e.users.VerifyLedger(t0); err != nil || n == 0 {
			t.Fatalf("ledger: %d entries, %v", n, err)
		}
	})
}

func TestIBANChecksum(t *testing.T) {
	for _, ok := range []string{"GB82 WEST 1234 5698 7654 32", "de89370400440532013000", "GB33BUKB20201555555555"} {
		if _, valid := normalizeIBAN(ok); !valid {
			t.Errorf("%s should be valid", ok)
		}
	}
	for _, bad := range []string{"GB82 WEST 1234 5698 7654 33", "GB82", "1282WEST12345698765432", "GB82 WEST 1234 5698 7654 3!"} {
		if _, valid := normalizeIBAN(bad); valid {
			t.Errorf("%s should be invalid", bad)
		}
	}
}

func TestLedgerChainShowsTampering(t *testing.T) {
	s := newMemStore()
	u, _ := s.Register(t0, "ledger@example.com", "violet hammock orbit", Profile{})
	op, _, err := s.CreateOp(t0, MoneyOp{UserID: u.ID, Key: "k-12345678", Kind: "deposit", Status: opApplied, Amount: 500, Currency: "USD"}, move(ledgerExternal, ledgerWallet, 500))
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := s.CreateOp(t0, MoneyOp{UserID: u.ID, Key: "k-23456789", Kind: "withdrawal", Status: opPending, Amount: 900, Currency: "USD"}, move(ledgerWallet, ledgerHold, 900)); err != errInsufficient {
		t.Fatalf("overdraw = %v", err)
	}
	if _, _, err := s.CreateOp(t0, MoneyOp{UserID: u.ID, Key: "k-34567890", Kind: "deposit", Status: opApplied, Amount: 5, Currency: "USD"}, []LedgerEntry{{Account: ledgerWallet, Amount: 5}}); err != errUnbalanced {
		t.Fatalf("unbalanced = %v", err)
	}
	if n, err := s.VerifyLedger(t0); err != nil || n != 2 {
		t.Fatalf("verify = %d %v", n, err)
	}
	s.ledger.entries[1].Amount = 5000
	if _, err := s.VerifyLedger(t0); err == nil {
		t.Fatalf("a changed entry of %s must break the chain", opRef(op.ID))
	}
}
