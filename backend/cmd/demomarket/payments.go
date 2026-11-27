package main

// Payments: the client's wallet, deposits, withdrawals and transfers, on the
// ledger (ledger_store.go).
//
// Every money request carries an Idempotency-Key header. The first request
// with a key creates an operation; a repeat with the same key (a retry after
// a timeout, a double click) answers with that same operation and moves
// nothing again.
//
// Anything that touches a trading account is two-phase: the money is first
// put on hold in the ledger, then the trading server is asked to move the
// balance with a comment naming the operation and step ("Transfer op:18:in"),
// then the hold settles. If the server refuses, the hold is released. If the
// process stops in between, the settler later looks for the deal by its
// comment: found, the step happened and is recorded; not found, it did not,
// and the operation fails without moving anything. A step is never taken
// twice.
//
// Deposits go through a payment provider. This build ships a test-mode
// hosted checkout in place of a real one: the client approves or declines a
// payment on a page that says plainly that it is a test, and the result
// arrives as a signed webhook the same way a real provider's would. The
// amount credited is the amount in the provider's event, never the amount
// the browser asked for.
//
// Withdrawals return money where it came from: card deposits are paid back
// to the card in proportion to how the client paid in, and the rest goes to
// a verified bank account in the client's own name. The money is held from
// the moment of the request; a review (automatic after a short delay here,
// or by staff) sends it or returns it to the wallet.

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"html/template"
	"io"
	"log"
	"math"
	"math/big"
	"net/http"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

const (
	phaseCheckout = "checkout"  // waiting for the client to pay on the hosted page
	phaseWire     = "wire"      // waiting for a bank transfer to arrive
	phaseBroker   = "broker"    // a trading-server step in flight
	phaseBrokerIn = "broker_in" // the second leg of an account-to-account transfer
	phaseReview   = "review"    // a withdrawal waiting to be sent

	checkoutTTL    = time.Hour
	pspClockSkew   = 5 * time.Minute
	stuckAfter     = 2 * time.Minute
	settleInterval = 5 * time.Second
	maxMinor       = 100_000_000 // 1,000,000.00
)

// payMethod is one way to pay in or out, with its limits and fee.
type payMethod struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	Description string  `json:"description"`
	Min         float64 `json:"min"`
	Max         float64 `json:"max"`
	FeeFixed    float64 `json:"feeFixed"`
	FeePercent  float64 `json:"feePercent"`
	Timing      string  `json:"timing"`
	TestMode    bool    `json:"testMode"`
}

func (m payMethod) fee(amount int64) int64 {
	f := int64(math.Round(m.FeeFixed*100)) + int64(math.Round(float64(amount)*m.FeePercent/100))
	if f > amount {
		f = amount
	}
	return f
}

func (m payMethod) within(amount int64) bool {
	return amount >= int64(math.Round(m.Min*100)) && amount <= int64(math.Round(m.Max*100))
}

var depositPayMethods = []payMethod{
	{ID: "card", Name: "Test card", Description: "Pay on the hosted payment page. Test mode: no card is charged.", Min: 10, Max: 10000, Timing: "Instant", TestMode: true},
	{ID: "wire", Name: "Bank wire", Description: "Send a bank transfer quoting your reference. Credited once it arrives.", Min: 100, Max: 100000, Timing: "1–3 business days", TestMode: true},
}

var withdrawalPayMethod = payMethod{ID: "return_to_source", Name: "Back to where it came from", Description: "Card deposits go back to the card; the rest to your verified bank account.", Min: 10, Max: 100000, Timing: "Reviewed, then sent"}

func methodNames(list []payMethod) []string {
	out := make([]string, 0, len(list))
	for _, m := range list {
		out = append(out, m.Name)
	}
	return out
}

func depositMethodByID(id string) (payMethod, bool) {
	for _, m := range depositPayMethods {
		if m.ID == id {
			return m, true
		}
	}
	return payMethod{}, false
}

// testWire is where wire deposits are sent in this build: a well-formed
// example account, not a real one.
var testWire = map[string]string{
	"beneficiary": "XFIV Client Money (test)",
	"iban":        "GB33 BUKB 2020 1555 5555 55",
	"bic":         "BUKBGB22",
	"bank":        "Example Bank plc (test details: do not send real money)",
}

type payments struct {
	users       UserStore
	broker      *demoBroker
	sec         *securityService
	write       func(w http.ResponseWriter, status int, v any)
	pspKey      []byte
	reviewAfter time.Duration // 0: withdrawals wait for staff
	now         func() time.Time
}

func newPayments(c *clientArea) (*payments, error) {
	if c.sec == nil {
		return nil, errors.New("payments need the security service")
	}
	key := c.sec.keys.sub("psp-webhook")
	if v := strings.TrimSpace(os.Getenv("PSP_WEBHOOK_SECRET")); v != "" {
		if len(v) < 32 {
			return nil, errors.New("PSP_WEBHOOK_SECRET must be at least 32 characters")
		}
		key = []byte(v)
	}
	review := 30 * time.Second
	if v := strings.TrimSpace(os.Getenv("WITHDRAWAL_AUTO_APPROVE_SECONDS")); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 0 || n > 7*24*3600 {
			return nil, fmt.Errorf("WITHDRAWAL_AUTO_APPROVE_SECONDS must be 0–604800, got %q", v)
		}
		review = time.Duration(n) * time.Second
	}
	return &payments{users: c.users, broker: c.broker, sec: c.sec, write: c.write, pspKey: key, reviewAfter: review, now: time.Now}, nil
}

// ── Errors ──────────────────────────────────────────────────────────────────

type apiError struct {
	status int
	code   string
	msg    string
	extra  map[string]any
}

func (e *apiError) Error() string { return e.msg }

func refuse(status int, code, msg string) *apiError {
	return &apiError{status: status, code: code, msg: msg}
}

func (p *payments) fail(w http.ResponseWriter, err error, what string) {
	var ae *apiError
	if errors.As(err, &ae) {
		body := map[string]any{"error": ae.msg}
		if ae.code != "" {
			body["code"] = ae.code
		}
		for k, v := range ae.extra {
			body[k] = v
		}
		p.write(w, ae.status, body)
		return
	}
	log.Printf("payments: %s: %v", what, err)
	p.write(w, http.StatusInternalServerError, map[string]string{"error": "payments are unavailable right now; nothing was moved"})
}

// friendly turns a trading-server refusal into the sentence the client sees.
func friendly(err error) string {
	switch {
	case errors.Is(err, errBrokerNoMoney):
		return "Not enough free margin on the trading account."
	case errors.Is(err, errBrokerNoAccount):
		return "The trading account could not be found."
	case errors.Is(err, errStepNotTaken):
		return "The trading server did not confirm this in time, so nothing was moved."
	}
	return "The trading server refused the request."
}

var errStepNotTaken = errors.New("the step was not taken")

// ── Small helpers ───────────────────────────────────────────────────────────

func toMinor(v float64) (int64, bool) {
	m := math.Round(v * 100)
	if !(v > 0) || math.Abs(v*100-m) > 1e-6 || m > maxMinor {
		return 0, false
	}
	return int64(m), true
}

func major(m int64) float64 { return float64(m) / 100 }

func money(m int64) string { return fmt.Sprintf("%.2f", major(m)) }

func opRef(id int64) string { return fmt.Sprintf("OP-%06d", id) }

func loginRef(login int64) string { return "login:" + strconv.FormatInt(login, 10) }

func loginOf(ref string) int64 {
	n, _ := strconv.ParseInt(strings.TrimPrefix(ref, "login:"), 10, 64)
	return n
}

// opComment names one step of an operation on the trading server; the same
// operation and step always give the same comment, which is what makes a
// repeated step findable.
func opComment(op *MoneyOp, leg string) string {
	label := map[string]string{"deposit": "Deposit", "withdrawal": "Withdrawal", "transfer": "Transfer", "rebate": "Rebate", "bonus": "Bonus"}[op.Kind]
	c := fmt.Sprintf("%s op:%d", label, op.ID)
	if leg != "" {
		c += ":" + leg
	}
	return c
}

func move(from, to string, amount int64) []LedgerEntry {
	if amount == 0 {
		return nil
	}
	return []LedgerEntry{{Account: from, Amount: -amount}, {Account: to, Amount: amount}}
}

func strp(s string) *string { return &s }
func i64p(v int64) *int64   { return &v }

var idemPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{8,80}$`)

func idempotencyKey(r *http.Request) (string, error) {
	k := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if !idemPattern.MatchString(k) {
		return "", refuse(http.StatusBadRequest, "idempotency_key_required", "Idempotency-Key header required (8–80 letters, digits, - or _)")
	}
	return k, nil
}

func fingerprint(parts ...any) string {
	sum := sha256.Sum256([]byte(fmt.Sprint(parts...)))
	return hex.EncodeToString(sum[:8])
}

// sameRequest: a key reused for a different request is a client bug, not a
// retry; refuse it rather than answer with an unrelated operation.
func sameRequest(op *MoneyOp, fp string) error {
	if got, _ := op.Detail["fingerprint"].(string); got != fp {
		return refuse(http.StatusConflict, "idempotency_key_reused", "this Idempotency-Key was already used for a different request")
	}
	return nil
}

// endpoint is one end of a money movement: the wallet or a trading account.
type endpoint struct {
	wallet bool
	acct   Account
}

func (e endpoint) ref() string {
	if e.wallet {
		return ledgerWallet
	}
	return loginRef(e.acct.Login)
}

func parseEndpoint(accounts map[int64]Account, s string) (endpoint, bool) {
	s = strings.TrimSpace(s)
	if s == ledgerWallet {
		return endpoint{wallet: true}, true
	}
	login, err := strconv.ParseInt(strings.TrimPrefix(s, "login:"), 10, 64)
	if err != nil {
		return endpoint{}, false
	}
	a, ok := accounts[login]
	return endpoint{acct: a}, ok
}

func validReturnPath(s string) string {
	if s == "" || len(s) > 200 || !strings.HasPrefix(s, "/") || strings.HasPrefix(s, "//") || strings.ContainsAny(s, "\\\r\n\t ") {
		return "/deposit"
	}
	return s
}

// ── Routes ──────────────────────────────────────────────────────────────────

type moneyReq struct {
	Amount     float64 `json:"amount"`
	Method     string  `json:"method"`
	Source     string  `json:"source"`
	Target     string  `json:"target"`
	ReturnPath string  `json:"returnPath"`
}

func (p *payments) mount(mux *http.ServeMux, c *clientArea) {
	authed := func(method string, h func(http.ResponseWriter, *http.Request, *User)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Method != method {
				w.WriteHeader(http.StatusMethodNotAllowed)
				return
			}
			u, ok := c.auth(w, r)
			if !ok {
				return
			}
			h(w, r, u)
		}
	}
	mux.HandleFunc("/client-api/wallet", authed(http.MethodGet, p.wallet))
	mux.HandleFunc("/client-api/payment-methods", authed(http.MethodGet, p.methods))
	mux.HandleFunc("/client-api/operations", authed(http.MethodGet, p.operations))
	mux.HandleFunc("/client-api/operations/", authed(http.MethodGet, p.operation))
	mux.HandleFunc("/client-api/deposits", authed(http.MethodPost, func(w http.ResponseWriter, r *http.Request, u *User) {
		var req moneyReq
		if decode(w, r, &req) {
			p.deposit(w, r, u, req, "")
		}
	}))
	mux.HandleFunc("/client-api/withdrawals/preview", authed(http.MethodPost, p.withdrawalPreview))
	mux.HandleFunc("/client-api/withdrawals", authed(http.MethodPost, func(w http.ResponseWriter, r *http.Request, u *User) {
		var req moneyReq
		if decode(w, r, &req) {
			p.withdraw(w, r, u, req, "")
		}
	}))
	mux.HandleFunc("/client-api/withdrawals/", authed(http.MethodPost, p.cancelWithdrawal))
	mux.HandleFunc("/client-api/transfers", authed(http.MethodPost, func(w http.ResponseWriter, r *http.Request, u *User) {
		var req moneyReq
		if decode(w, r, &req) {
			p.transfer(w, r, u, req, "")
		}
	}))
	mux.HandleFunc("/client-api/bank-accounts", func(w http.ResponseWriter, r *http.Request) {
		u, ok := c.auth(w, r)
		if !ok {
			return
		}
		switch r.Method {
		case http.MethodGet:
			p.bankAccounts(w, r, u)
		case http.MethodPost:
			if !p.sec.lockedDemo(w, u) {
				p.addBankAccount(w, r, u)
			}
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/client-api/bank-accounts/", authed(http.MethodDelete, p.removeBankAccount))
	mux.HandleFunc("/client-api/psp/checkout/", p.checkout)
	mux.HandleFunc("/client-api/psp/webhook", p.webhook)

	// The first client area's money routes, kept for pages still open on
	// the previous release: the same flows under the old request shapes.
	mux.HandleFunc("/client-api/deposit", authed(http.MethodPost, func(w http.ResponseWriter, r *http.Request, u *User) {
		var req struct {
			Login  json.Number `json:"login"`
			Amount float64     `json:"amount"`
		}
		if decode(w, r, &req) {
			p.deposit(w, r, u, moneyReq{Amount: req.Amount, Method: "card", Target: req.Login.String()}, legacyKey(r))
		}
	}))
	mux.HandleFunc("/client-api/withdraw", authed(http.MethodPost, func(w http.ResponseWriter, r *http.Request, u *User) {
		var req struct {
			Login  json.Number `json:"login"`
			Amount float64     `json:"amount"`
		}
		if decode(w, r, &req) {
			p.withdraw(w, r, u, moneyReq{Amount: req.Amount, Source: req.Login.String()}, legacyKey(r))
		}
	}))
	mux.HandleFunc("/client-api/transfer", authed(http.MethodPost, func(w http.ResponseWriter, r *http.Request, u *User) {
		var req struct {
			From   json.Number `json:"from"`
			To     json.Number `json:"to"`
			Amount float64     `json:"amount"`
		}
		if decode(w, r, &req) {
			p.transfer(w, r, u, moneyReq{Amount: req.Amount, Source: req.From.String(), Target: req.To.String()}, legacyKey(r))
		}
	}))
}

// legacyKey: the old routes sent no key; each request is then its own.
func legacyKey(r *http.Request) string {
	if k := strings.TrimSpace(r.Header.Get("Idempotency-Key")); idemPattern.MatchString(k) {
		return k
	}
	return "legacy-" + randomToken()[:32]
}

func (p *payments) accounts(r *http.Request, userID int64) (map[int64]Account, error) {
	list, err := p.users.Accounts(r.Context(), userID)
	if err != nil {
		return nil, err
	}
	out := make(map[int64]Account, len(list))
	for _, a := range list {
		out[a.Login] = a
	}
	return out, nil
}

func (p *payments) key(w http.ResponseWriter, r *http.Request, given string) (string, bool) {
	if given != "" {
		return given, true
	}
	k, err := idempotencyKey(r)
	if err != nil {
		p.fail(w, err, "key")
		return "", false
	}
	return k, true
}

// ── Wallet and history ──────────────────────────────────────────────────────

func (p *payments) wallet(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	bal, err := p.users.LedgerBalances(ctx, u.ID, "USD")
	if err != nil {
		p.fail(w, err, "wallet")
		return
	}
	entries, err := p.users.LedgerEntries(ctx, u.ID, 100)
	if err != nil {
		p.fail(w, err, "wallet")
		return
	}
	ops, err := p.users.Ops(ctx, u.ID, 500)
	if err != nil {
		p.fail(w, err, "wallet")
		return
	}
	byID := make(map[int64]*MoneyOp, len(ops))
	pending := 0
	for i := range ops {
		byID[ops[i].ID] = &ops[i]
		if ops[i].Status == opPending {
			pending++
		}
	}
	// The entries of one step share their time: a hold that goes out in the
	// same step as the wallet gets money back was released, not sent on.
	backToWallet := map[[2]int64]bool{}
	for _, e := range entries {
		if e.Account == ledgerWallet && e.Amount > 0 {
			backToWallet[[2]int64{e.OpID, e.Created.UnixMicro()}] = true
		}
	}
	rows := make([]map[string]any, 0, len(entries))
	for _, e := range entries {
		row := map[string]any{"id": e.ID, "opId": e.OpID, "reference": opRef(e.OpID), "account": e.Account, "amount": major(e.Amount), "currency": e.Currency, "createdAt": e.Created}
		if op, ok := byID[e.OpID]; ok {
			row["kind"] = op.Kind
			text := entryPhrase(op, e, backToWallet[[2]int64{e.OpID, e.Created.UnixMicro()}])
			row["description"] = text.String()
			templateFields(row, "description", text.Template, text.Vars)
		}
		rows = append(rows, row)
	}
	p.write(w, http.StatusOK, map[string]any{
		"currency": "USD", "available": major(bal[ledgerWallet]), "held": major(bal[ledgerHold]), "bonus": major(bal[ledgerBonus]),
		"total": major(bal[ledgerWallet] + bal[ledgerHold]), "pendingOperations": pending, "entries": rows,
	})
}

func endpointText(ref string) string { return endpointPhrase(ref).String() }

// endpointPhrase names where money moves from or to: "wallet", "account
// 100001", or the ledger's own name for anything else.
func endpointPhrase(ref string) phrase {
	switch {
	case ref == ledgerWallet:
		return say("wallet")
	case strings.HasPrefix(ref, "login:"):
		return say("account {login}", "login", strings.TrimPrefix(ref, "login:"))
	}
	return say("{endpoint}", "endpoint", ref)
}

// entryPhrase describes a wallet ledger entry by its operation's title.
func entryPhrase(op *MoneyOp, e LedgerEntry, released bool) phrase {
	switch {
	case e.Account == ledgerHold && e.Amount > 0:
		return say("Held for {operation}", "operation", opPhrase(op))
	case e.Account == ledgerHold && released:
		return say("Hold released: {operation}", "operation", opPhrase(op))
	case e.Account == ledgerHold && op.Kind == "withdrawal":
		return say("Paid out: {operation}", "operation", opPhrase(op))
	case e.Account == ledgerHold:
		return say("Completed: {operation}", "operation", opPhrase(op))
	}
	return opPhrase(op)
}

func opTitle(op *MoneyOp) string { return opPhrase(op).String() }

func opPhrase(op *MoneyOp) phrase {
	switch op.Kind {
	case "deposit":
		if op.Method == "demo" {
			return say("Demo top-up to {target}", "target", endpointPhrase(op.Target))
		}
		return say("Deposit to {target}", "target", endpointPhrase(op.Target))
	case "withdrawal":
		return say("Withdrawal from {source}", "source", endpointPhrase(op.Source))
	case "rebate":
		return say("Partner rebate to {target}", "target", endpointPhrase(op.Target))
	case "bonus":
		if code, ok := op.Detail["promo"].(string); ok {
			return say("Promotion bonus ({code})", "code", code)
		}
		return say("Promotion bonus")
	}
	return say("Transfer from {source} to {target}", "source", endpointPhrase(op.Source), "target", endpointPhrase(op.Target))
}

func (p *payments) methods(w http.ResponseWriter, r *http.Request, u *User) {
	remaining, limited, err := p.depositRoom(r.Context(), u)
	if err != nil {
		p.fail(w, err, "methods")
		return
	}
	var room any
	if limited {
		room = major(remaining)
	}
	p.write(w, http.StatusOK, map[string]any{
		"deposit": depositPayMethods, "withdrawal": []payMethod{withdrawalPayMethod},
		"depositRemaining": room, "withdrawalReviewSeconds": int(p.reviewAfter / time.Second),
	})
}

func (p *payments) operations(w http.ResponseWriter, r *http.Request, u *User) {
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 || limit > 500 {
		limit = 200
	}
	ops, err := p.users.Ops(r.Context(), u.ID, limit)
	if err != nil {
		p.fail(w, err, "operations")
		return
	}
	out := make([]map[string]any, 0, len(ops))
	for i := range ops {
		out = append(out, p.opDTO(&ops[i]))
	}
	p.write(w, http.StatusOK, out)
}

// owned loads an operation of the caller's; anyone else's is "not found".
func (p *payments) owned(r *http.Request, u *User, idText string) (*MoneyOp, bool) {
	id, err := strconv.ParseInt(idText, 10, 64)
	if err != nil {
		return nil, false
	}
	op, ok := p.users.OpByID(r.Context(), id)
	if !ok || op.UserID != u.ID {
		return nil, false
	}
	return op, true
}

func (p *payments) operation(w http.ResponseWriter, r *http.Request, u *User) {
	op, ok := p.owned(r, u, strings.TrimPrefix(r.URL.Path, "/client-api/operations/"))
	if !ok {
		p.write(w, http.StatusNotFound, map[string]string{"error": "not found"})
		return
	}
	p.write(w, http.StatusOK, p.opDTO(op))
}

// opDTO: the title comes with titleTemplate, and a failure built with values
// with failureTemplate, sharing one vars, for the client to translate. The
// stage and other failures are fixed words the client looks up as they are.
func (p *payments) opDTO(op *MoneyOp) map[string]any {
	title := opPhrase(op)
	m := map[string]any{
		"id": op.ID, "reference": opRef(op.ID), "kind": op.Kind, "status": op.Status, "phase": op.Phase,
		"title": title.String(), "stage": p.stageText(op),
		"amount": major(op.Amount), "fee": major(op.Fee), "net": major(op.Amount - op.Fee), "currency": op.Currency,
		"method": op.Method, "source": op.Source, "target": op.Target, "virtual": op.Virtual,
		"failure": op.Failure, "createdAt": op.Created, "updatedAt": op.Updated, "dueAt": op.DueAt,
		"allocations": allocationsDTO(op),
	}
	vars := map[string]any{}
	for k, v := range title.Vars {
		vars[k] = v
	}
	if failure, _ := op.Detail["failureTemplate"].(string); failure != "" && op.Failure != "" {
		m["failureTemplate"] = failure
		if fv, ok := op.Detail["failureVars"].(map[string]any); ok {
			for k, v := range fv {
				vars[k] = v
			}
		}
	}
	templateFields(m, "title", title.Template, vars)
	if card, ok := op.Detail["card"].(string); ok {
		m["card"] = card
	}
	if landed, ok := op.Detail["landedIn"].(string); ok {
		m["landedIn"] = landed
	}
	if op.Status == opPending && op.Phase == phaseCheckout {
		m["checkoutPath"] = p.checkoutPath(op)
	}
	if op.Status == opPending && op.Phase == phaseWire {
		wire := map[string]string{"reference": "XFIV-" + opRef(op.ID)}
		for k, v := range testWire {
			wire[k] = v
		}
		m["wire"] = wire
	}
	return m
}

func (p *payments) stageText(op *MoneyOp) string {
	switch op.Status {
	case opApplied:
		if op.Kind == "withdrawal" {
			return "Sent"
		}
		if op.Detail["landedIn"] == ledgerWallet {
			return "Credited to your wallet"
		}
		return "Completed"
	case opFailed:
		return "Failed"
	case opRejected:
		return "Rejected; the money is back in your wallet"
	case opCancelled:
		return "Cancelled; the money is back in your wallet"
	}
	switch op.Phase {
	case phaseCheckout:
		return "Waiting for payment"
	case phaseWire:
		return "Waiting for your bank transfer"
	case phaseReview:
		// When it is sent automatically, the client shows dueAt in its own time.
		return "In review"
	}
	return "Being applied"
}

// ── The core: moving the operation along ────────────────────────────────────

// advance applies one step. When the operation already moved on (another
// request or the settler got there first) its current state is the answer.
func (p *payments) advance(ctx context.Context, op *MoneyOp, ch opChange) (*MoneyOp, error) {
	ch.FromStatus, ch.FromPhase = op.Status, op.Phase
	next, err := p.users.AdvanceOp(ctx, op.ID, ch)
	if errors.Is(err, errStateChanged) {
		return next, nil
	}
	return next, err
}

// withFailure gives a change a failure built with values in it, keeping its
// template and values in the detail so opDTO can send them for the client
// to translate. A fixed failure the client looks up as it is.
func withFailure(ch opChange, text phrase) opChange {
	ch.Failure = strp(text.String())
	if ch.Detail == nil {
		ch.Detail = map[string]any{}
	}
	ch.Detail["failureTemplate"], ch.Detail["failureVars"] = text.Template, text.Vars
	return ch
}

func (p *payments) failOp(ctx context.Context, op *MoneyOp, cause error, entries []LedgerEntry) (*MoneyOp, error) {
	return p.advance(ctx, op, opChange{Status: opFailed, Entries: entries, Failure: strp(friendly(cause)), ClearDue: true})
}

// recordDeal stores a trading-server step that was just taken. If the
// operation moved on meanwhile without it (the settler gave up on a step
// that turned out to be only slow), the step is taken back, so the money is
// never counted twice.
func (p *payments) recordDeal(ctx context.Context, op *MoneyOp, login, amount int64, leg string, ticket int64, ch opChange) (*MoneyOp, error) {
	ch.FromStatus, ch.FromPhase = op.Status, op.Phase
	next, err := p.users.AdvanceOp(ctx, op.ID, ch)
	if errors.Is(err, errStateChanged) {
		if next != nil && (next.DealIn == ticket || next.DealOut == ticket) {
			return next, nil
		}
		if _, uerr := p.broker.BalanceOnce(login, -major(amount), opComment(op, "undo:"+leg)); uerr != nil {
			log.Printf("payments: %s: could not take back a late step on %d: %v", opRef(op.ID), login, uerr)
		}
		return next, nil
	}
	return next, err
}

// brokerStep takes (apply) or only looks for (the settler) one step on the
// trading server.
func (p *payments) brokerStep(op *MoneyOp, login, amount int64, leg string, apply bool) (int64, error) {
	comment := opComment(op, leg)
	if apply {
		return p.broker.BalanceOnce(login, major(amount), comment)
	}
	if t, ok := p.broker.DealByComment(login, comment); ok {
		return t, nil
	}
	return 0, errStepNotTaken
}

// proceed runs an operation through its trading-server steps until it
// waits for something else or is finished.
func (p *payments) proceed(ctx context.Context, op *MoneyOp, apply bool) (*MoneyOp, error) {
	for op != nil && op.Status == opPending && (op.Phase == phaseBroker || op.Phase == phaseBrokerIn) {
		next, err := p.brokerPhase(ctx, op, apply)
		if err != nil {
			return op, err
		}
		if next == nil || (next.Status == op.Status && next.Phase == op.Phase) {
			return next, nil
		}
		op = next
	}
	return op, nil
}

func (p *payments) brokerPhase(ctx context.Context, op *MoneyOp, apply bool) (*MoneyOp, error) {
	src, dst, a := loginOf(op.Source), loginOf(op.Target), op.Amount
	switch {
	case op.Kind == "deposit" && op.Virtual:
		t, err := p.brokerStep(op, dst, a, "in", apply)
		if err != nil {
			return p.failOp(ctx, op, err, nil)
		}
		return p.recordDeal(ctx, op, dst, a, "in", t, opChange{Status: opApplied, DealIn: &t})

	case op.Kind == "deposit" || op.Kind == "rebate":
		net := a - op.Fee
		t, err := p.brokerStep(op, dst, net, "in", apply)
		if err != nil {
			// The money is the client's either way: it lands in the wallet.
			instead := map[string]string{
				"deposit": "{cause} The deposit was credited to your wallet instead.",
				"rebate":  "{cause} The rebate was credited to your wallet instead.",
			}[op.Kind]
			return p.advance(ctx, op, withFailure(opChange{Status: opApplied, Entries: move(ledgerHold, ledgerWallet, net),
				Detail: map[string]any{"landedIn": ledgerWallet}}, say(instead, "cause", say(friendly(err)))))
		}
		return p.recordDeal(ctx, op, dst, net, "in", t, opChange{Status: opApplied, Entries: move(ledgerHold, ledgerMT5, net), DealIn: &t})

	case op.Kind == "withdrawal":
		t, err := p.brokerStep(op, src, -a, "out", apply)
		if err != nil {
			return p.failOp(ctx, op, err, nil)
		}
		return p.recordDeal(ctx, op, src, -a, "out", t, opChange{Status: opPending, Phase: phaseReview, Entries: move(ledgerMT5, ledgerHold, a), DealOut: &t, DueAt: p.reviewDue()})

	case op.Source == ledgerWallet: // wallet → account
		t, err := p.brokerStep(op, dst, a, "in", apply)
		if err != nil {
			return p.failOp(ctx, op, err, move(ledgerHold, ledgerWallet, a))
		}
		return p.recordDeal(ctx, op, dst, a, "in", t, opChange{Status: opApplied, Entries: move(ledgerHold, ledgerMT5, a), DealIn: &t})

	case op.Target == ledgerWallet: // account → wallet
		t, err := p.brokerStep(op, src, -a, "out", apply)
		if err != nil {
			return p.failOp(ctx, op, err, nil)
		}
		return p.recordDeal(ctx, op, src, -a, "out", t, opChange{Status: opApplied, Entries: move(ledgerMT5, ledgerWallet, a), DealOut: &t})

	case op.Phase == phaseBroker: // account → account, first leg
		t, err := p.brokerStep(op, src, -a, "out", apply)
		if err != nil {
			return p.failOp(ctx, op, err, nil)
		}
		return p.recordDeal(ctx, op, src, -a, "out", t, opChange{Status: opPending, Phase: phaseBrokerIn, DealOut: &t})

	default: // account → account, second leg
		t, err := p.brokerStep(op, dst, a, "in", apply)
		if err != nil {
			// Put the first leg back rather than leave money between accounts.
			if _, rerr := p.broker.BalanceOnce(src, major(a), opComment(op, "rev")); rerr != nil {
				return op, fmt.Errorf("%s: reverse first leg: %w", opRef(op.ID), rerr)
			}
			return p.advance(ctx, op, withFailure(opChange{Status: opFailed},
				say("{cause} The amount was returned to account {account}.", "cause", say(friendly(err)), "account", src)))
		}
		return p.recordDeal(ctx, op, dst, a, "in", t, opChange{Status: opApplied, DealIn: &t})
	}
}

func (p *payments) reviewDue() *time.Time {
	if p.reviewAfter <= 0 {
		return nil
	}
	t := p.now().Add(p.reviewAfter).UTC()
	return &t
}

// creditDeposit books money the provider (or staff, for a wire) reports as
// received, for the amount reported.
func (p *payments) creditDeposit(ctx context.Context, op *MoneyOp, amount int64, ref string, detail map[string]any) (*MoneyOp, error) {
	m, _ := depositMethodByID(op.Method)
	fee := m.fee(amount)
	net := amount - fee
	into := ledgerWallet
	status, phase := opApplied, ""
	if op.Target != ledgerWallet {
		into, status, phase = ledgerHold, opPending, phaseBroker
	}
	entries := []LedgerEntry{{Account: ledgerExternal, Amount: -amount}, {Account: into, Amount: net}}
	if fee > 0 {
		entries = append(entries, LedgerEntry{Account: ledgerFees, Amount: fee})
	}
	next, err := p.advance(ctx, op, opChange{Status: status, Phase: phase, Entries: entries, Amount: &amount, Fee: &fee, PSPRef: strp(ref), Detail: detail, ClearDue: true})
	if err != nil || next == nil {
		return next, err
	}
	next, err = p.proceed(ctx, next, true)
	if err == nil && next != nil && next.Status == opApplied {
		p.tell(ctx, next, say("Deposit received"), say("{amount} USD was credited to your {endpoint} ({reference}).",
			"amount", money(next.Amount-next.Fee), "endpoint", endpointPhrase(landedIn(next)), "reference", opRef(next.ID)))
	}
	return next, err
}

func landedIn(op *MoneyOp) string {
	if l, ok := op.Detail["landedIn"].(string); ok {
		return l
	}
	return op.Target
}

func (p *payments) tell(ctx context.Context, op *MoneyOp, title, body phrase) {
	u, ok := p.users.UserByID(ctx, op.UserID)
	if !ok {
		return
	}
	p.sec.notifyPhrase(ctx, u, "payments", title, body, "/wallet")
}

// ── Deposits ────────────────────────────────────────────────────────────────

// depositRoom is how much more the client's verification level lets them
// pay in, counting deposits still on their way.
func (p *payments) depositRoom(ctx context.Context, u *User) (int64, bool, error) {
	limit, limited := depositLimit(u)
	if !limited {
		return 0, false, nil
	}
	deposited, err := p.users.DepositedTotal(ctx, u.ID)
	if err != nil {
		return 0, true, err
	}
	ops, err := p.users.Ops(ctx, u.ID, 500)
	if err != nil {
		return 0, true, err
	}
	var pending int64
	for _, op := range ops {
		if op.Kind == "deposit" && op.Status == opPending && !op.Virtual {
			pending += op.Amount
		}
	}
	room := int64(math.Round(limit*100)) - int64(math.Round(deposited*100)) - pending
	if room < 0 {
		room = 0
	}
	return room, true, nil
}

func (p *payments) deposit(w http.ResponseWriter, r *http.Request, u *User, req moneyReq, givenKey string) {
	key, ok := p.key(w, r, givenKey)
	if !ok {
		return
	}
	ctx := r.Context()
	fp := fingerprint("deposit", req.Amount, req.Method, req.Target)
	if existing, found := p.users.OpByKey(ctx, u.ID, key); found {
		if err := sameRequest(existing, fp); err != nil {
			p.fail(w, err, "deposit")
			return
		}
		p.write(w, http.StatusOK, p.opDTO(existing))
		return
	}
	op, err := p.startDeposit(r, u, key, fp, req)
	if err != nil {
		p.fail(w, err, "deposit")
		return
	}
	if op.Status == opFailed {
		p.write(w, http.StatusUnprocessableEntity, map[string]any{"error": op.Failure, "code": "operation_failed", "operation": p.opDTO(op)})
		return
	}
	p.write(w, http.StatusCreated, p.opDTO(op))
}

func (p *payments) startDeposit(r *http.Request, u *User, key, fp string, req moneyReq) (*MoneyOp, error) {
	ctx := r.Context()
	accounts, err := p.accounts(r, u.ID)
	if err != nil {
		return nil, err
	}
	if req.Target == "" {
		req.Target = ledgerWallet
	}
	tgt, ok := parseEndpoint(accounts, req.Target)
	if !ok {
		return nil, refuse(http.StatusNotFound, "not_found", "no such account on this profile")
	}
	amount, ok := toMinor(req.Amount)
	if !ok {
		return nil, refuse(http.StatusBadRequest, "invalid_amount", "enter an amount between 0.01 and 1,000,000.00")
	}
	detail := map[string]any{"fingerprint": fp}

	if !tgt.wallet && tgt.acct.Kind == accountKindDemo {
		// Demo money: a top-up straight on the account, outside the ledger.
		op, created, err := p.users.CreateOp(ctx, MoneyOp{UserID: u.ID, Key: key, Kind: "deposit", Status: opPending, Phase: phaseBroker,
			Amount: amount, Currency: "USD", Method: "demo", Source: ledgerExternal, Target: tgt.ref(), Virtual: true, Detail: detail}, nil)
		if err != nil || !created {
			return op, err
		}
		p.sec.audit(r, u.ID, "deposit", map[string]any{"operation": opRef(op.ID), "login": tgt.acct.Login, "amount": major(amount), "demo": true})
		return p.proceed(ctx, op, true)
	}

	m, ok := depositMethodByID(req.Method)
	if !ok {
		return nil, refuse(http.StatusBadRequest, "invalid_method", "choose a payment method")
	}
	if !m.within(amount) {
		return nil, refuse(http.StatusBadRequest, "invalid_amount", fmt.Sprintf("%s deposits are between %.2f and %.2f USD", m.Name, m.Min, m.Max))
	}
	if room, limited, err := p.depositRoom(ctx, u); err != nil {
		return nil, err
	} else if limited && amount > room {
		e := refuse(http.StatusForbidden, "deposit_limit", fmt.Sprintf("your verification level allows %s USD more in deposits; complete the next verification step to raise the limit", money(room)))
		e.extra = map[string]any{"remaining": major(room)}
		return nil, e
	}
	op := MoneyOp{UserID: u.ID, Key: key, Kind: "deposit", Status: opPending, Amount: amount, Fee: m.fee(amount), Currency: "USD",
		Method: m.ID, Source: ledgerExternal, Target: tgt.ref(), Detail: detail}
	switch m.ID {
	case "card":
		op.Phase = phaseCheckout
		due := p.now().Add(checkoutTTL).UTC()
		op.DueAt = &due
		detail["returnPath"] = validReturnPath(req.ReturnPath)
	case "wire":
		op.Phase = phaseWire
	}
	created, _, err := p.users.CreateOp(ctx, op, nil)
	if err != nil {
		return nil, err
	}
	p.sec.audit(r, u.ID, "deposit_requested", map[string]any{"operation": opRef(created.ID), "amount": major(amount), "method": m.ID, "target": created.Target})
	return created, nil
}

// ── The test-mode hosted checkout ───────────────────────────────────────────

func (p *payments) checkoutToken(op *MoneyOp) string {
	exp := strconv.FormatInt(op.Created.Add(checkoutTTL).Unix(), 10)
	return exp + "." + hex.EncodeToString(p.sec.keys.mac("psp-checkout", strconv.FormatInt(op.ID, 10), strconv.FormatInt(op.UserID, 10), exp))
}

func (p *payments) checkoutPath(op *MoneyOp) string {
	return fmt.Sprintf("/client-api/psp/checkout/%d?t=%s", op.ID, p.checkoutToken(op))
}

func (p *payments) checkoutOp(r *http.Request) (*MoneyOp, bool) {
	id, err := strconv.ParseInt(strings.TrimPrefix(r.URL.Path, "/client-api/psp/checkout/"), 10, 64)
	if err != nil {
		return nil, false
	}
	op, ok := p.users.OpByID(r.Context(), id)
	if !ok || op.Kind != "deposit" || op.Method != "card" {
		return nil, false
	}
	exp, mac, _ := strings.Cut(r.URL.Query().Get("t"), ".")
	n, err := strconv.ParseInt(exp, 10, 64)
	if err != nil || p.now().Unix() > n {
		return nil, false
	}
	want := p.sec.keys.mac("psp-checkout", strconv.FormatInt(op.ID, 10), strconv.FormatInt(op.UserID, 10), exp)
	got, err := hex.DecodeString(mac)
	if err != nil || !hmac.Equal(want, got) {
		return nil, false
	}
	return op, true
}

var checkoutPage = template.Must(template.New("checkout").Parse(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Test payment · XFIV</title>
<style>
:root{color-scheme:light dark;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0e14;color:#e6e9ef}
main{width:min(420px,92vw);background:#141923;border:1px solid #262d3b;border-radius:12px;padding:28px}
.test{background:#4a3a00;color:#ffd666;border-radius:6px;padding:8px 12px;font-size:13px;font-weight:600;margin-bottom:20px}
h1{font-size:15px;font-weight:600;margin:0 0 4px;color:#9aa4b5}.amount{font-size:32px;font-weight:700;margin:0 0 18px}
dl{display:grid;grid-template-columns:auto 1fr;gap:6px 16px;font-size:14px;margin:0 0 22px}dt{color:#9aa4b5}dd{margin:0;text-align:right}
.row{display:flex;gap:10px}button,a.btn{flex:1;height:42px;border-radius:8px;font-size:15px;font-weight:600;cursor:pointer;border:1px solid #2f3747;text-align:center;line-height:40px;text-decoration:none}
.ok{background:#2f6fed;border-color:#2f6fed;color:#fff}.no{background:transparent;color:#e6e9ef}
p.note{font-size:12px;color:#7d879a;margin:16px 0 0;line-height:1.5}.msg{font-size:15px;line-height:1.5;margin:0 0 20px}
</style></head><body><main>
<div class="test" role="note">TEST MODE: no card is charged and no real money moves.</div>
{{if .Open}}
<h1>Pay XFIV</h1><p class="amount">{{.Amount}} USD</p>
<dl><dt>Reference</dt><dd>{{.Ref}}</dd><dt>Card</dt><dd>Visa test card •••• 4242</dd><dt>Credited to</dt><dd>{{.Target}}</dd></dl>
<form method="post"><div class="row">
<button class="no" name="decision" value="decline" type="submit">Decline</button>
<button class="ok" name="decision" value="approve" type="submit">Approve payment</button>
</div></form>
<p class="note">This page stands in for a card payment provider. Approve simulates a successful payment; Decline simulates a refused one.</p>
{{else}}
<p class="msg">{{.Message}}</p><div class="row"><a class="btn ok" href="{{.Back}}">Back to XFIV</a></div>
{{end}}
</main></body></html>`))

func (p *payments) checkout(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
	h.Set("Cache-Control", "no-store")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("X-Content-Type-Options", "nosniff")
	op, ok := p.checkoutOp(r)
	if !ok {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusNotFound)
		_ = checkoutPage.Execute(w, map[string]any{"Open": false, "Message": "This payment link is not valid or has expired. Start the deposit again from your client area.", "Back": "/deposit"})
		return
	}
	back, _ := op.Detail["returnPath"].(string)
	back = validReturnPath(back)
	open := op.Status == opPending && op.Phase == phaseCheckout
	switch r.Method {
	case http.MethodGet:
	case http.MethodPost:
		r.Body = http.MaxBytesReader(w, r.Body, 1024)
		decision := r.PostFormValue("decision")
		if open && (decision == "approve" || decision == "decline") {
			p.simulateProvider(r.Context(), op, decision == "approve")
		}
		sep := "?"
		if strings.Contains(back, "?") {
			sep = "&"
		}
		http.Redirect(w, r, back+sep+"op="+strconv.FormatInt(op.ID, 10), http.StatusSeeOther)
		return
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	msg := "This payment is complete."
	if op.Status == opFailed {
		msg = "This payment did not go through: " + op.Failure
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_ = checkoutPage.Execute(w, map[string]any{
		"Open": open, "Amount": money(op.Amount), "Ref": opRef(op.ID), "Target": endpointText(op.Target), "Message": msg, "Back": back,
	})
}

// pspEvent is the provider's notice of a payment's outcome.
type pspEvent struct {
	ID       string `json:"id"`
	Type     string `json:"type"` // payment.succeeded | payment.failed
	OpID     int64  `json:"operationId"`
	Ref      string `json:"paymentRef"`
	Amount   int64  `json:"amountMinor"`
	Currency string `json:"currency"`
	Card     string `json:"card,omitempty"`
	Reason   string `json:"reason,omitempty"`
}

func (p *payments) sign(ts int64, body []byte) string {
	m := hmac.New(sha256.New, p.pspKey)
	fmt.Fprintf(m, "%d.", ts)
	m.Write(body)
	return fmt.Sprintf("t=%d,v1=%s", ts, hex.EncodeToString(m.Sum(nil)))
}

// simulateProvider is the test provider's side: it signs the outcome and
// delivers it to the webhook exactly as an outside provider would.
func (p *payments) simulateProvider(ctx context.Context, op *MoneyOp, approve bool) {
	evt := pspEvent{ID: "evt_test_" + randomToken()[:24], OpID: op.ID, Ref: "pay_test_" + randomToken()[:16], Amount: op.Amount, Currency: op.Currency}
	if approve {
		evt.Type, evt.Card = "payment.succeeded", "Visa test card •••• 4242"
	} else {
		evt.Type, evt.Reason = "payment.failed", "The card issuer declined the payment (test)."
	}
	body, _ := json.Marshal(evt)
	if status, out := p.receive(ctx, body, p.sign(p.now().Unix(), body)); status != http.StatusOK {
		log.Printf("payments: test provider event for %s answered %d: %v", opRef(op.ID), status, out)
	}
}

func (p *payments) webhook(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 16<<10))
	if err != nil {
		p.write(w, http.StatusBadRequest, map[string]string{"error": "body too large"})
		return
	}
	status, out := p.receive(r.Context(), body, r.Header.Get("X-PSP-Signature"))
	p.write(w, status, out)
}

// receive checks a provider event (signature, freshness) and books it. A
// replay finds its operation already settled and books nothing. The answer is what the webhook returns.
func (p *payments) receive(ctx context.Context, body []byte, signature string) (int, map[string]any) {
	var ts int64
	var sig []byte
	for _, part := range strings.Split(signature, ",") {
		k, v, _ := strings.Cut(strings.TrimSpace(part), "=")
		switch k {
		case "t":
			ts, _ = strconv.ParseInt(v, 10, 64)
		case "v1":
			sig, _ = hex.DecodeString(v)
		}
	}
	if ts == 0 || sig == nil {
		return http.StatusUnauthorized, map[string]any{"error": "missing signature"}
	}
	if d := p.now().Sub(time.Unix(ts, 0)); d > pspClockSkew || d < -pspClockSkew {
		return http.StatusUnauthorized, map[string]any{"error": "stale signature"}
	}
	m := hmac.New(sha256.New, p.pspKey)
	fmt.Fprintf(m, "%d.", ts)
	m.Write(body)
	if !hmac.Equal(m.Sum(nil), sig) {
		return http.StatusUnauthorized, map[string]any{"error": "bad signature"}
	}
	var evt pspEvent
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&evt); err != nil || evt.ID == "" || evt.OpID == 0 {
		return http.StatusBadRequest, map[string]any{"error": "malformed event"}
	}
	op, ok := p.users.OpByID(ctx, evt.OpID)
	if !ok || op.Kind != "deposit" || op.Method != "card" {
		return http.StatusOK, map[string]any{"received": true, "ignored": "unknown operation"}
	}
	if op.Status != opPending || op.Phase != phaseCheckout {
		// A replay, or a late event for a payment that expired: the
		// operation already moved on, so nothing is booked twice.
		return http.StatusOK, map[string]any{"received": true, "duplicate": true}
	}
	switch evt.Type {
	case "payment.succeeded":
		if evt.Currency != op.Currency || evt.Amount <= 0 || evt.Amount > maxMinor {
			_, _ = p.advance(ctx, op, opChange{Status: opFailed, Failure: strp("The payment provider reported an amount that could not be accepted. Contact support with your reference."), ClearDue: true})
			return http.StatusOK, map[string]any{"received": true, "ignored": "amount or currency mismatch"}
		}
		if _, err := p.creditDeposit(ctx, op, evt.Amount, evt.Ref, map[string]any{"card": evt.Card, "pspEvent": evt.ID}); err != nil {
			log.Printf("payments: credit %s: %v", opRef(op.ID), err)
			return http.StatusInternalServerError, map[string]any{"error": "try again"}
		}
	case "payment.failed":
		reason := evt.Reason
		var why any = reason // the provider's own words, shown as they are
		if reason == "" {
			reason = "The payment was declined."
			why = say(reason)
		}
		next, err := p.advance(ctx, op, opChange{Status: opFailed, Failure: strp(reason), PSPRef: strp(evt.Ref), ClearDue: true})
		if err != nil {
			return http.StatusInternalServerError, map[string]any{"error": "try again"}
		}
		if next != nil && next.Status == opFailed {
			p.tell(ctx, next, say("Deposit not completed"), say("Your deposit of {amount} USD ({reference}) did not go through: {reason}",
				"amount", money(next.Amount), "reference", opRef(next.ID), "reason", why))
		}
	default:
		return http.StatusOK, map[string]any{"received": true, "ignored": "event type"}
	}
	// The event log; recorded once the event is booked, so a delivery that
	// failed half-way can be retried by the provider.
	if _, err := p.users.SeenPSPEvent(ctx, evt.ID); err != nil {
		log.Printf("payments: record psp event %s: %v", evt.ID, err)
	}
	return http.StatusOK, map[string]any{"received": true}
}

// ── Withdrawals ─────────────────────────────────────────────────────────────

// allocation is where one part of a withdrawal goes.
type allocation struct {
	Method      string // card | bank
	Label       string
	Amount      int64
	BankAccount int64
}

func allocationsOf(op *MoneyOp) []allocation {
	raw, _ := op.Detail["allocations"].([]any)
	out := make([]allocation, 0, len(raw))
	for _, item := range raw {
		m, _ := item.(map[string]any)
		a := allocation{}
		a.Method, _ = m["method"].(string)
		a.Label, _ = m["label"].(string)
		if v, ok := m["amountMinor"].(float64); ok {
			a.Amount = int64(v)
		}
		if v, ok := m["bankAccountId"].(float64); ok {
			a.BankAccount = int64(v)
		}
		out = append(out, a)
	}
	return out
}

func allocationsDetail(list []allocation) []any {
	out := make([]any, 0, len(list))
	for _, a := range list {
		out = append(out, map[string]any{"method": a.Method, "label": a.Label, "amountMinor": float64(a.Amount), "bankAccountId": float64(a.BankAccount)})
	}
	return out
}

func allocationsDTO(op *MoneyOp) []map[string]any {
	list := allocationsOf(op)
	out := make([]map[string]any, 0, len(list))
	for _, a := range list {
		out = append(out, map[string]any{"method": a.Method, "label": a.Label, "amount": major(a.Amount)})
	}
	return out
}

// allocate splits a withdrawal by where the client's money came from. The
// card share is proportional to card deposits among all deposits, capped
// at what each card has not yet had back; the rest goes to a verified bank
// account in the client's name (409 when there is none).
func (p *payments) allocate(ctx context.Context, u *User, amount int64) ([]allocation, error) {
	ops, err := p.users.Ops(ctx, u.ID, 1000)
	if err != nil {
		return nil, err
	}
	deposited, err := p.users.DepositedTotal(ctx, u.ID)
	if err != nil {
		return nil, err
	}
	cards := map[string]int64{}
	var viaLedger, cardTotal int64
	for _, op := range ops {
		if op.Kind == "deposit" && op.Status == opApplied && !op.Virtual {
			viaLedger += op.Amount
			if op.Method == "card" {
				label, _ := op.Detail["card"].(string)
				if label == "" {
					label = "Card"
				}
				cards[label] += op.Amount
				cardTotal += op.Amount
			}
		}
	}
	for _, op := range ops {
		if op.Kind == "withdrawal" && op.Status != opFailed && op.Status != opRejected && op.Status != opCancelled {
			for _, a := range allocationsOf(&op) {
				if a.Method == "card" {
					cards[a.Label] -= a.Amount
				}
			}
		}
	}
	total := int64(math.Round(deposited * 100))
	if total < viaLedger {
		total = viaLedger
	}
	labels := make([]string, 0, len(cards))
	var refundable int64
	for label, left := range cards {
		if left > 0 {
			labels = append(labels, label)
			refundable += left
		}
	}
	sort.Strings(labels)
	var cardShare int64
	if total > 0 {
		cardShare = int64(math.Round(float64(amount) * float64(cardTotal) / float64(total)))
	}
	if cardShare > refundable {
		cardShare = refundable
	}
	var out []allocation
	given := int64(0)
	for i, label := range labels {
		part := int64(math.Round(float64(cardShare) * float64(cards[label]) / float64(refundable)))
		if i == len(labels)-1 {
			part = cardShare - given
		}
		if part > cards[label] {
			part = cards[label]
		}
		if part > 0 {
			out = append(out, allocation{Method: "card", Label: label, Amount: part})
			given += part
		}
	}
	if rest := amount - given; rest > 0 {
		banks, err := p.verifiedBanks(ctx, u)
		if err != nil {
			return nil, err
		}
		if len(banks) == 0 {
			e := refuse(http.StatusConflict, "bank_account_required", fmt.Sprintf("%s USD of this withdrawal goes to a bank account, and there is no verified bank account in your name yet. Add one under Wallet.", money(rest)))
			e.extra = map[string]any{"bankAmount": major(rest), "allocations": allocationsDTO(&MoneyOp{Detail: map[string]any{"allocations": allocationsDetail(out)}})}
			return out, e
		}
		b := banks[len(banks)-1] // the most recently verified
		out = append(out, allocation{Method: "bank", Label: bankLabel(b), Amount: rest, BankAccount: b.ID})
	}
	return out, nil
}

// withdrawalCheck validates a withdrawal without moving anything: the
// source, the amount, the verification level and where the money would go.
func (p *payments) withdrawalCheck(r *http.Request, u *User, req moneyReq) (endpoint, int64, []allocation, error) {
	accounts, err := p.accounts(r, u.ID)
	if err != nil {
		return endpoint{}, 0, nil, err
	}
	if req.Source == "" {
		req.Source = ledgerWallet
	}
	src, ok := parseEndpoint(accounts, req.Source)
	if !ok {
		return src, 0, nil, refuse(http.StatusNotFound, "not_found", "no such account on this profile")
	}
	if !src.wallet && src.acct.Kind == accountKindDemo {
		return src, 0, nil, refuse(http.StatusBadRequest, "demo_account", "demo funds cannot be withdrawn")
	}
	amount, ok := toMinor(req.Amount)
	if !ok || !withdrawalPayMethod.within(amount) {
		return src, 0, nil, refuse(http.StatusBadRequest, "invalid_amount", fmt.Sprintf("withdrawals are between %.2f and %.2f USD", withdrawalPayMethod.Min, withdrawalPayMethod.Max))
	}
	if !profileComplete(u) {
		return src, amount, nil, refuse(http.StatusForbidden, "verification_required", "complete your profile to enable withdrawals")
	}
	if src.wallet {
		bal, err := p.users.LedgerBalances(r.Context(), u.ID, "USD")
		if err != nil {
			return src, amount, nil, err
		}
		if bal[ledgerWallet] < amount {
			return src, amount, nil, refuse(http.StatusUnprocessableEntity, "insufficient_funds", fmt.Sprintf("your wallet has %s USD available", money(bal[ledgerWallet])))
		}
	}
	allocs, err := p.allocate(r.Context(), u, amount)
	return src, amount, allocs, err
}

func (p *payments) withdrawalPreview(w http.ResponseWriter, r *http.Request, u *User) {
	var req moneyReq
	if !decode(w, r, &req) {
		return
	}
	_, amount, allocs, err := p.withdrawalCheck(r, u, req)
	var ae *apiError
	if errors.As(err, &ae) && ae.code == "bank_account_required" {
		p.write(w, http.StatusOK, map[string]any{"amount": major(amount), "fee": 0.0, "allocations": ae.extra["allocations"], "needsBankAccount": true, "bankAmount": ae.extra["bankAmount"], "message": ae.msg})
		return
	}
	if err != nil {
		p.fail(w, err, "withdrawal preview")
		return
	}
	p.write(w, http.StatusOK, map[string]any{"amount": major(amount), "fee": 0.0, "allocations": allocationsDTO(&MoneyOp{Detail: map[string]any{"allocations": allocationsDetail(allocs)}}), "needsBankAccount": false})
}

func (p *payments) withdraw(w http.ResponseWriter, r *http.Request, u *User, req moneyReq, givenKey string) {
	key, ok := p.key(w, r, givenKey)
	if !ok {
		return
	}
	ctx := r.Context()
	if req.Source == "" {
		req.Source = ledgerWallet
	}
	fp := fingerprint("withdrawal", req.Amount, req.Source)
	// A retry answers before any confirmation: the first request already
	// had one.
	if existing, found := p.users.OpByKey(ctx, u.ID, key); found {
		if err := sameRequest(existing, fp); err != nil {
			p.fail(w, err, "withdrawal")
			return
		}
		p.write(w, http.StatusOK, p.opDTO(existing))
		return
	}
	src, amount, allocs, err := p.withdrawalCheck(r, u, req)
	if err != nil {
		p.fail(w, err, "withdrawal")
		return
	}
	// No hold in force, and a fresh confirmation for this withdrawal; last,
	// so nobody confirms a request that would be refused anyway.
	if !p.sec.allowWithdrawal(w, r, u) {
		return
	}
	op := MoneyOp{UserID: u.ID, Key: key, Kind: "withdrawal", Status: opPending, Amount: amount, Currency: "USD", Method: withdrawalPayMethod.ID,
		Source: src.ref(), Target: ledgerExternal, Detail: map[string]any{"fingerprint": fp, "allocations": allocationsDetail(allocs)}}
	var entries []LedgerEntry
	if src.wallet {
		op.Phase, op.DueAt = phaseReview, p.reviewDue()
		entries = move(ledgerWallet, ledgerHold, amount)
	} else {
		op.Phase = phaseBroker
	}
	created, fresh, err := p.users.CreateOp(ctx, op, entries)
	if errors.Is(err, errInsufficient) {
		p.fail(w, refuse(http.StatusUnprocessableEntity, "insufficient_funds", "not enough money in your wallet"), "withdrawal")
		return
	}
	if err != nil {
		p.fail(w, err, "withdrawal")
		return
	}
	if fresh {
		p.sec.audit(r, u.ID, "withdrawal_requested", map[string]any{"operation": opRef(created.ID), "amount": major(amount), "source": created.Source})
		created, err = p.proceed(ctx, created, true)
		if err != nil {
			p.fail(w, err, "withdrawal")
			return
		}
	}
	if created.Status == opFailed {
		p.write(w, http.StatusUnprocessableEntity, map[string]any{"error": created.Failure, "code": "operation_failed", "operation": p.opDTO(created)})
		return
	}
	p.write(w, http.StatusCreated, p.opDTO(created))
}

func (p *payments) cancelWithdrawal(w http.ResponseWriter, r *http.Request, u *User) {
	idText, ok := strings.CutSuffix(strings.TrimPrefix(r.URL.Path, "/client-api/withdrawals/"), "/cancel")
	if !ok {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	op, ok := p.owned(r, u, idText)
	if !ok || op.Kind != "withdrawal" {
		p.write(w, http.StatusNotFound, map[string]string{"error": "not found"})
		return
	}
	if op.Status != opPending || op.Phase != phaseReview {
		p.write(w, http.StatusConflict, map[string]any{"error": "this withdrawal can no longer be cancelled", "operation": p.opDTO(op)})
		return
	}
	next, err := p.release(r.Context(), op, opCancelled, "Cancelled by you.")
	if err != nil {
		p.fail(w, err, "cancel withdrawal")
		return
	}
	p.sec.audit(r, u.ID, "withdrawal_cancelled", map[string]any{"operation": opRef(op.ID)})
	p.write(w, http.StatusOK, p.opDTO(next))
}

// withdrawalSentPhrase says where a withdrawal went: one sentence for one
// or two destinations, and the list as it is for more.
func withdrawalSentPhrase(op *MoneyOp) phrase {
	list := allocationsOf(op)
	switch len(list) {
	case 1:
		return say("Your withdrawal {reference} was sent: {amount} USD to {destination}.",
			"reference", opRef(op.ID), "amount", money(list[0].Amount), "destination", list[0].Label)
	case 2:
		return say("Your withdrawal {reference} was sent: {amount} USD to {destination}, {amount2} USD to {destination2}.",
			"reference", opRef(op.ID), "amount", money(list[0].Amount), "destination", list[0].Label,
			"amount2", money(list[1].Amount), "destination2", list[1].Label)
	}
	where := []string{}
	for _, a := range list {
		where = append(where, fmt.Sprintf("%s USD to %s", money(a.Amount), a.Label))
	}
	return say("Your withdrawal {reference} was sent: {destinations}.", "reference", opRef(op.ID), "destinations", strings.Join(where, ", "))
}

// release returns a held withdrawal to the wallet.
func (p *payments) release(ctx context.Context, op *MoneyOp, status, reason string) (*MoneyOp, error) {
	return p.advance(ctx, op, opChange{Status: status, Entries: move(ledgerHold, ledgerWallet, op.Amount), Failure: strp(reason), ClearDue: true})
}

func (p *payments) approve(ctx context.Context, op *MoneyOp, by string) (*MoneyOp, error) {
	entries := []LedgerEntry{{Account: ledgerHold, Amount: -op.Amount}, {Account: ledgerExternal, Amount: op.Amount - op.Fee}}
	if op.Fee > 0 {
		entries = append(entries, LedgerEntry{Account: ledgerFees, Amount: op.Fee})
	}
	next, err := p.advance(ctx, op, opChange{Status: opApplied, Entries: entries, ClearDue: true, Detail: map[string]any{"approvedBy": by}})
	if err == nil && next != nil && next.Status == opApplied {
		p.tell(ctx, next, say("Withdrawal sent"), withdrawalSentPhrase(next))
	}
	return next, err
}

// ── Transfers ───────────────────────────────────────────────────────────────

func (p *payments) transfer(w http.ResponseWriter, r *http.Request, u *User, req moneyReq, givenKey string) {
	key, ok := p.key(w, r, givenKey)
	if !ok {
		return
	}
	ctx := r.Context()
	fp := fingerprint("transfer", req.Amount, req.Source, req.Target)
	if existing, found := p.users.OpByKey(ctx, u.ID, key); found {
		if err := sameRequest(existing, fp); err != nil {
			p.fail(w, err, "transfer")
			return
		}
		p.write(w, http.StatusOK, p.opDTO(existing))
		return
	}
	accounts, err := p.accounts(r, u.ID)
	if err != nil {
		p.fail(w, err, "transfer")
		return
	}
	src, okS := parseEndpoint(accounts, req.Source)
	dst, okD := parseEndpoint(accounts, req.Target)
	if !okS || !okD {
		p.fail(w, refuse(http.StatusNotFound, "not_found", "both ends must be your wallet or accounts on this profile"), "transfer")
		return
	}
	if src.ref() == dst.ref() {
		p.fail(w, refuse(http.StatusBadRequest, "same_account", "choose two different accounts"), "transfer")
		return
	}
	demo := func(e endpoint) bool { return !e.wallet && e.acct.Kind == accountKindDemo }
	if demo(src) != demo(dst) {
		p.fail(w, refuse(http.StatusBadRequest, "mixed_kinds", "demo money and real money do not mix: transfers stay within real or within demo accounts"), "transfer")
		return
	}
	amount, ok := toMinor(req.Amount)
	if !ok {
		p.fail(w, refuse(http.StatusBadRequest, "invalid_amount", "enter an amount between 0.01 and 1,000,000.00"), "transfer")
		return
	}
	op := MoneyOp{UserID: u.ID, Key: key, Kind: "transfer", Status: opPending, Phase: phaseBroker, Amount: amount, Currency: "USD",
		Method: "internal", Source: src.ref(), Target: dst.ref(), Virtual: demo(src), Detail: map[string]any{"fingerprint": fp}}
	var entries []LedgerEntry
	if src.wallet {
		entries = move(ledgerWallet, ledgerHold, amount)
	}
	created, fresh, err := p.users.CreateOp(ctx, op, entries)
	if errors.Is(err, errInsufficient) {
		p.fail(w, refuse(http.StatusUnprocessableEntity, "insufficient_funds", "not enough money in your wallet"), "transfer")
		return
	}
	if err != nil {
		p.fail(w, err, "transfer")
		return
	}
	if fresh {
		created, err = p.proceed(ctx, created, true)
		if err != nil {
			p.fail(w, err, "transfer")
			return
		}
		p.sec.audit(r, u.ID, "transfer", map[string]any{"operation": opRef(created.ID), "source": created.Source, "target": created.Target, "amount": major(amount), "status": created.Status})
	}
	if created.Status == opFailed {
		p.write(w, http.StatusUnprocessableEntity, map[string]any{"error": created.Failure, "code": "operation_failed", "operation": p.opDTO(created)})
		return
	}
	p.write(w, http.StatusCreated, p.opDTO(created))
}

// ── Bank accounts ───────────────────────────────────────────────────────────

const reasonAwaitingIdentity = "Verified automatically once your identity is verified."

func normalizeIBAN(s string) (string, bool) {
	iban := strings.ToUpper(strings.Map(func(r rune) rune {
		if r == ' ' || r == '-' {
			return -1
		}
		return r
	}, s))
	if len(iban) < 15 || len(iban) > 34 {
		return iban, false
	}
	for i, r := range iban {
		letter, digit := r >= 'A' && r <= 'Z', r >= '0' && r <= '9'
		if (i < 2 && !letter) || (i >= 2 && i < 4 && !digit) || (!letter && !digit) {
			return iban, false
		}
	}
	var digits strings.Builder
	for _, r := range iban[4:] + iban[:4] {
		if r >= 'A' && r <= 'Z' {
			digits.WriteString(strconv.Itoa(int(r-'A') + 10))
		} else {
			digits.WriteRune(r)
		}
	}
	n, ok := new(big.Int).SetString(digits.String(), 10)
	return iban, ok && new(big.Int).Mod(n, big.NewInt(97)).Int64() == 1
}

func sameName(a, b string) bool {
	norm := func(s string) string { return strings.Join(strings.Fields(strings.ToLower(s)), " ") }
	return norm(a) != "" && norm(a) == norm(b)
}

func bankLabel(b BankAccount) string {
	name := b.BankName
	if name == "" {
		name = "Bank account"
	}
	return name + " •••• " + b.Last4
}

func bankDTO(b BankAccount) map[string]any {
	return map[string]any{"id": b.ID, "holder": b.Holder, "bankName": b.BankName, "last4": b.Last4, "label": bankLabel(b),
		"status": b.Status, "reason": b.Reason, "createdAt": b.Created, "verifiedAt": b.VerifiedAt}
}

// verifiedBanks lists the client's verified accounts, first verifying any
// that were only waiting for the client's identity to be verified.
func (p *payments) verifiedBanks(ctx context.Context, u *User) ([]BankAccount, error) {
	list, err := p.users.BankAccounts(ctx, u.ID)
	if err != nil {
		return nil, err
	}
	var out []BankAccount
	for _, b := range list {
		if b.Status == "pending" && b.Reason == reasonAwaitingIdentity && u.KYCStatus == kycVerified && sameName(b.Holder, u.Name) {
			if err := p.users.SetBankAccountStatus(ctx, b.ID, "verified", ""); err == nil {
				b.Status, b.Reason = "verified", ""
			}
		}
		if b.Status == "verified" {
			out = append(out, b)
		}
	}
	return out, nil
}

func (p *payments) bankAccounts(w http.ResponseWriter, r *http.Request, u *User) {
	if _, err := p.verifiedBanks(r.Context(), u); err != nil {
		p.fail(w, err, "bank accounts")
		return
	}
	list, err := p.users.BankAccounts(r.Context(), u.ID)
	if err != nil {
		p.fail(w, err, "bank accounts")
		return
	}
	out := make([]map[string]any, 0, len(list))
	for _, b := range list {
		out = append(out, bankDTO(b))
	}
	p.write(w, http.StatusOK, out)
}

func (p *payments) addBankAccount(w http.ResponseWriter, r *http.Request, u *User) {
	var req struct {
		Holder   string `json:"holder"`
		IBAN     string `json:"iban"`
		BankName string `json:"bankName"`
	}
	if !decode(w, r, &req) {
		return
	}
	holder := strings.Join(strings.Fields(req.Holder), " ")
	bankName := strings.Join(strings.Fields(req.BankName), " ")
	if len(holder) < 2 || len(holder) > 80 || len(bankName) > 80 {
		p.fail(w, refuse(http.StatusBadRequest, "invalid_input", "enter the account holder's full name (and a bank name of up to 80 characters)"), "bank account")
		return
	}
	iban, valid := normalizeIBAN(req.IBAN)
	if !valid {
		p.fail(w, refuse(http.StatusBadRequest, "invalid_iban", "that IBAN is not valid; check it against your bank statement"), "bank account")
		return
	}
	hash := hex.EncodeToString(p.sec.keys.mac("bank-iban", iban))
	existing, err := p.users.BankAccounts(r.Context(), u.ID)
	if err != nil {
		p.fail(w, err, "bank account")
		return
	}
	for _, b := range existing {
		if b.IBANHash == hash {
			p.fail(w, refuse(http.StatusConflict, "duplicate", "this bank account is already on your profile"), "bank account")
			return
		}
	}
	if !p.sec.requireStepUp(w, r, u, p.sec.bearer(r), "bank_account_change") {
		return
	}
	sealed, err := p.sec.keys.seal("bank-iban", []byte(iban))
	if err != nil {
		p.fail(w, err, "bank account")
		return
	}
	b := BankAccount{UserID: u.ID, Holder: holder, IBANSealed: sealed, IBANHash: hash, Last4: iban[len(iban)-4:], BankName: bankName, Status: "pending"}
	switch {
	case !sameName(holder, u.Name):
		b.Reason = "The holder's name does not match the name on your profile, so our team will check it."
	case u.KYCStatus != kycVerified:
		b.Reason = reasonAwaitingIdentity
	default:
		b.Status = "verified"
	}
	added, err := p.users.AddBankAccount(r.Context(), b)
	if errors.Is(err, errDuplicate) {
		p.fail(w, refuse(http.StatusConflict, "duplicate", "this bank account is already on your profile"), "bank account")
		return
	}
	if err != nil {
		p.fail(w, err, "bank account")
		return
	}
	until := p.sec.hold(r, u, "bank_account_added")
	p.sec.audit(r, u.ID, "bank_account_added", map[string]any{"bankAccount": added.ID, "last4": added.Last4, "status": added.Status})
	p.sec.alert(r, u, say("A bank account was added"), say("The bank account ending {last4} was added to your {brand} account. Withdrawals are paused for {hold} as a precaution.",
		"last4", added.Last4, "brand", p.sec.brand, "hold", holdPhrase(p.sec.holdFor)))
	out := bankDTO(*added)
	out["withdrawalsHeldUntil"] = until
	p.write(w, http.StatusCreated, out)
}

func (p *payments) removeBankAccount(w http.ResponseWriter, r *http.Request, u *User) {
	if p.sec.lockedDemo(w, u) {
		return
	}
	id, err := strconv.ParseInt(strings.TrimPrefix(r.URL.Path, "/client-api/bank-accounts/"), 10, 64)
	b, ok := p.users.BankAccountByID(r.Context(), id)
	if err != nil || !ok || b.UserID != u.ID {
		p.write(w, http.StatusNotFound, map[string]string{"error": "not found"})
		return
	}
	if !p.sec.requireStepUp(w, r, u, p.sec.bearer(r), "bank_account_change") {
		return
	}
	if err := p.users.RemoveBankAccount(r.Context(), u.ID, id); err != nil {
		p.fail(w, err, "remove bank account")
		return
	}
	p.sec.audit(r, u.ID, "bank_account_removed", map[string]any{"bankAccount": id, "last4": b.Last4})
	p.sec.alert(r, u, say("A bank account was removed"), say("The bank account ending {last4} was removed from your {brand} account.", "last4", b.Last4, "brand", p.sec.brand))
	p.write(w, http.StatusOK, map[string]any{"removed": true})
}

// ── Settler ─────────────────────────────────────────────────────────────────

// run settles what time decides: withdrawals whose review period ended,
// payment pages nobody finished, and steps a stopped process left halfway.
func (p *payments) run(ctx context.Context) {
	t := time.NewTicker(settleInterval)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			p.sweep(ctx)
		}
	}
}

func (p *payments) sweep(ctx context.Context) {
	ops, err := p.users.PendingOps(ctx, 500)
	if err != nil {
		log.Printf("payments: settler: %v", err)
		return
	}
	now := p.now()
	for i := range ops {
		op := &ops[i]
		due := op.DueAt != nil && !now.Before(*op.DueAt)
		switch {
		case op.Phase == phaseReview && due:
			if _, err := p.approve(ctx, op, "auto"); err != nil {
				log.Printf("payments: auto-approve %s: %v", opRef(op.ID), err)
			}
		case op.Phase == phaseCheckout && due:
			if _, err := p.advance(ctx, op, opChange{Status: opFailed, Failure: strp("The payment page expired before the payment was made."), ClearDue: true}); err != nil {
				log.Printf("payments: expire %s: %v", opRef(op.ID), err)
			}
		case (op.Phase == phaseBroker || op.Phase == phaseBrokerIn) && now.Sub(op.Updated) > stuckAfter:
			next, err := p.proceed(ctx, op, false)
			if err != nil {
				log.Printf("payments: resume %s: %v", opRef(op.ID), err)
			} else if next != nil {
				log.Printf("payments: resumed %s: now %s", opRef(op.ID), next.Status)
			}
		}
	}
}

// ── Staff ───────────────────────────────────────────────────────────────────

func (p *payments) mountAdmin(mux *http.ServeMux, adminOnly func(http.HandlerFunc) http.HandlerFunc) {
	mux.HandleFunc("/admin/payments/pending", adminOnly(func(w http.ResponseWriter, r *http.Request) {
		ops, err := p.users.PendingOps(r.Context(), 500)
		if err != nil {
			p.fail(w, err, "pending")
			return
		}
		out := make([]map[string]any, 0, len(ops))
		for i := range ops {
			row := p.opDTO(&ops[i])
			row["userId"] = ops[i].UserID
			out = append(out, row)
		}
		p.write(w, http.StatusOK, out)
	}))
	// POST /admin/payments/{id}/approve | reject {reason} | confirm-wire {amount}
	mux.HandleFunc("/admin/payments/", adminOnly(func(w http.ResponseWriter, r *http.Request) {
		parts := strings.Split(strings.TrimPrefix(r.URL.Path, "/admin/payments/"), "/")
		id, err := strconv.ParseInt(parts[0], 10, 64)
		if err != nil || len(parts) != 2 || r.Method != http.MethodPost {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		op, ok := p.users.OpByID(r.Context(), id)
		if !ok {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		var req struct {
			Reason string  `json:"reason"`
			Amount float64 `json:"amount"`
		}
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&req)
		var next *MoneyOp
		switch {
		case parts[1] == "approve" && op.Kind == "withdrawal" && op.Phase == phaseReview && op.Status == opPending:
			next, err = p.approve(r.Context(), op, "staff")
		case parts[1] == "reject" && op.Kind == "withdrawal" && op.Phase == phaseReview && op.Status == opPending:
			reason := strings.TrimSpace(req.Reason)
			var why any = reason // the reviewer's own words, shown as they are
			if reason == "" {
				reason = "Rejected after review."
				why = say(reason)
			}
			next, err = p.release(r.Context(), op, opRejected, reason)
			if err == nil && next != nil && next.Status == opRejected {
				p.tell(r.Context(), next, say("Withdrawal rejected"), say("Your withdrawal {reference} was rejected and {amount} USD is back in your wallet. {reason}",
					"reference", opRef(next.ID), "amount", money(next.Amount), "reason", why))
			}
		case parts[1] == "confirm-wire" && op.Kind == "deposit" && op.Phase == phaseWire && op.Status == opPending:
			amount := op.Amount
			if req.Amount != 0 {
				if amount, ok = toMinor(req.Amount); !ok {
					p.write(w, http.StatusBadRequest, map[string]string{"error": "amount"})
					return
				}
			}
			next, err = p.creditDeposit(r.Context(), op, amount, "wire-"+opRef(op.ID), map[string]any{"confirmedBy": "staff"})
		default:
			p.write(w, http.StatusConflict, map[string]any{"error": "not possible in this state", "operation": p.opDTO(op)})
			return
		}
		if err != nil {
			p.fail(w, err, "staff action")
			return
		}
		log.Printf("admin: %s %s → %s", parts[1], opRef(op.ID), next.Status)
		p.write(w, http.StatusOK, p.opDTO(next))
	}))
	// POST /admin/bank-accounts/{id}/verify | reject {reason}
	mux.HandleFunc("/admin/bank-accounts/", adminOnly(func(w http.ResponseWriter, r *http.Request) {
		parts := strings.Split(strings.TrimPrefix(r.URL.Path, "/admin/bank-accounts/"), "/")
		id, err := strconv.ParseInt(parts[0], 10, 64)
		if err != nil || len(parts) != 2 || r.Method != http.MethodPost || (parts[1] != "verify" && parts[1] != "reject") {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		var req struct {
			Reason string `json:"reason"`
		}
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&req)
		status, reason := "verified", ""
		if parts[1] == "reject" {
			status, reason = "rejected", strings.TrimSpace(req.Reason)
			if reason == "" {
				reason = "We could not confirm this account is in your name."
			}
		}
		if err := p.users.SetBankAccountStatus(r.Context(), id, status, reason); err != nil {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		b, _ := p.users.BankAccountByID(r.Context(), id)
		p.write(w, http.StatusOK, bankDTO(*b))
	}))
	mux.HandleFunc("/admin/ledger/verify", adminOnly(func(w http.ResponseWriter, r *http.Request) {
		n, err := p.users.VerifyLedger(r.Context())
		if err != nil {
			p.write(w, http.StatusConflict, map[string]any{"ok": false, "entries": n, "error": err.Error()})
			return
		}
		p.write(w, http.StatusOK, map[string]any{"ok": true, "entries": n})
	}))
}
