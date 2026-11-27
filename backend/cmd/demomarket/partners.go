package main

// The partner (introducing broker) programme. A fully verified client
// applies; staff approve or reject the application; an approved partner
// gets a referral code and a link to share. A client who registers through
// the link belongs to that partner for good (the first registration
// decides), and every lot they trade on a live account earns the partner a
// rebate (IB_REBATE_PER_LOT, 5 USD by default). Rebates are paid through
// the ledger into the partner's wallet, or a live trading account of
// theirs if they chose one; changing that needs a step-up. Referred clients
// are shown to the partner masked.

import (
	"context"
	"errors"
	"fmt"
	"log"
	"math"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	maxPartnerText   = 500
	maxPartnerSite   = 200
	minRebatePayout  = 100 // minor units: rebates are paid once they come to 1.00 USD
	referralCodeLen  = 8
	referralAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no 0/O or 1/I
)

type partnerService struct {
	c            *clientArea
	users        UserStore
	write        func(w http.ResponseWriter, status int, v any)
	rebatePerLot int64 // minor units
}

func newPartners(c *clientArea) (*partnerService, error) {
	per := int64(500)
	if v := strings.TrimSpace(os.Getenv("IB_REBATE_PER_LOT")); v != "" {
		f, err := strconv.ParseFloat(v, 64)
		if err != nil || f < 0 || f > 1000 {
			return nil, fmt.Errorf("IB_REBATE_PER_LOT must be 0–1000 (USD per lot), got %q", v)
		}
		per = int64(math.Round(f * 100))
	}
	return &partnerService{c: c, users: c.users, write: c.write, rebatePerLot: per}, nil
}

func (s *partnerService) fail(w http.ResponseWriter, err error, what string) {
	var ae *apiError
	switch {
	case errors.As(err, &ae):
		body := map[string]any{"error": ae.msg, "code": ae.code}
		for k, v := range ae.extra {
			body[k] = v
		}
		s.write(w, ae.status, body)
	case errors.Is(err, errInvalidInput):
		s.write(w, http.StatusBadRequest, map[string]string{"error": strings.TrimPrefix(err.Error(), "invalid input: "), "code": "invalid_input"})
	case errors.Is(err, errNotFound):
		s.write(w, http.StatusNotFound, map[string]string{"error": "not found", "code": "not_found"})
	case errors.Is(err, errStateChanged):
		s.write(w, http.StatusConflict, map[string]string{"error": "This changed meanwhile. Reload and try again.", "code": "state_changed"})
	default:
		log.Printf("partners: %s: %v", what, err)
		s.write(w, http.StatusInternalServerError, map[string]string{"error": "the partner programme is unavailable right now; please try again"})
	}
}

func (s *partnerService) notify(ctx context.Context, userID int64, category string, title, body phrase, link string) {
	if s.c.sec == nil {
		return
	}
	if u, ok := s.users.UserByID(ctx, userID); ok {
		s.c.sec.notifyPhrase(ctx, u, category, title, body, link)
	}
}

// ── Codes, links and masking ────────────────────────────────────────────────

func newReferralCode() string {
	b := randomBytes(referralCodeLen)
	out := make([]byte, referralCodeLen)
	for i := range out {
		out[i] = referralAlphabet[int(b[i])%len(referralAlphabet)]
	}
	return string(out)
}

// normalizeReferralCode accepts a code as a person might type or paste it.
func normalizeReferralCode(code string) (string, bool) {
	code = strings.ToUpper(strings.TrimSpace(code))
	if len(code) < 6 || len(code) > 12 {
		return "", false
	}
	for _, r := range code {
		if !(r >= 'A' && r <= 'Z' || r >= '0' && r <= '9') {
			return "", false
		}
	}
	return code, true
}

func (s *partnerService) link(code string) string {
	portal := ""
	if s.c.sec != nil {
		portal = strings.TrimRight(s.c.sec.portalURL, "/")
	}
	return portal + "/?ref=" + code
}

// maskEmail keeps the first letter of the name and of the domain:
// "k•••@e•••.com".
func maskEmail(email string) string {
	at := strings.LastIndex(email, "@")
	if at < 1 {
		return "•••"
	}
	local, domain := email[:at], email[at+1:]
	first, _ := utf8.DecodeRuneInString(local)
	out := string(first) + "•••@"
	dot := strings.LastIndex(domain, ".")
	if dot < 1 {
		return out + "•••"
	}
	d, _ := utf8.DecodeRuneInString(domain)
	return out + string(d) + "•••" + domain[dot:]
}

// initials: "Kim Tester" → "K. T."
func initials(name string) string {
	var parts []string
	for _, w := range strings.Fields(name) {
		r, _ := utf8.DecodeRuneInString(w)
		if unicode.IsLetter(r) {
			parts = append(parts, string(unicode.ToUpper(r))+".")
		}
		if len(parts) == 3 {
			break
		}
	}
	if len(parts) == 0 {
		return "Client"
	}
	return strings.Join(parts, " ")
}

func (s *partnerService) maskedClient(ctx context.Context, id int64) map[string]any {
	u, ok := s.users.UserByID(ctx, id)
	if !ok {
		return map[string]any{"name": "Client", "email": "•••"}
	}
	return map[string]any{"name": initials(u.Name), "email": maskEmail(u.Email)}
}

// ── DTOs ────────────────────────────────────────────────────────────────────

func (s *partnerService) partnerDTO(p *Partner) map[string]any {
	m := map[string]any{
		"status": p.Status, "website": p.Website, "promotion": p.Promotion, "audience": p.Audience,
		"reason": p.Reason, "payout": p.Payout, "payoutLabel": endpointText(p.Payout),
		"appliedAt": p.Created, "decidedAt": p.Decided,
	}
	if p.Status == partnerApproved {
		m["code"], m["link"] = p.Code, s.link(p.Code)
	}
	return m
}

// payoutChoice checks where rebates may go: the wallet, or one of the
// partner's own live accounts.
func (s *partnerService) payoutChoice(ctx context.Context, u *User, payout string) (string, error) {
	if payout == ledgerWallet {
		return payout, nil
	}
	login := loginOf(payout)
	if !strings.HasPrefix(payout, "login:") || login <= 0 {
		return "", refuse(http.StatusBadRequest, "invalid_payout", "Choose your wallet or one of your live accounts.")
	}
	a, ok := s.users.AccountByLogin(ctx, login)
	if !ok || a.UserID != u.ID || a.Kind != accountKindReal {
		return "", refuse(http.StatusBadRequest, "invalid_payout", "Rebates can be paid only to your wallet or one of your live accounts.")
	}
	return loginRef(login), nil
}

func (s *partnerService) payoutOptions(ctx context.Context, u *User) ([]choice, error) {
	out := []choice{{Value: ledgerWallet, Label: "Wallet"}}
	accounts, err := s.users.Accounts(ctx, u.ID)
	if err != nil {
		return nil, err
	}
	for _, a := range accounts {
		if a.Kind == accountKindReal {
			out = append(out, choice{Value: loginRef(a.Login), Label: "Live account " + strconv.FormatInt(a.Login, 10)})
		}
	}
	return out, nil
}

// ── Client routes ───────────────────────────────────────────────────────────

func (s *partnerService) mount(mux *http.ServeMux) {
	authed := func(h func(http.ResponseWriter, *http.Request, *User)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if u, ok := s.c.auth(w, r); ok {
				h(w, r, u)
			}
		}
	}
	mux.HandleFunc("GET /client-api/partners", authed(s.show))
	mux.HandleFunc("POST /client-api/partners/apply", authed(s.apply))
	mux.HandleFunc("POST /client-api/partners/payout", authed(s.setPayout))
}

func (s *partnerService) show(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	out := map[string]any{
		"programme": map[string]any{
			"rebatePerLot": major(s.rebatePerLot), "minimumPayout": major(minRebatePayout), "currency": "USD",
			"eligible": verificationLevel(u) == kycLevelFull,
		},
		"partner": nil,
	}
	p, err := s.users.PartnerByUser(ctx, u.ID)
	if err != nil && !errors.Is(err, errNotFound) {
		s.fail(w, err, "partner")
		return
	}
	if p == nil {
		s.write(w, http.StatusOK, out)
		return
	}
	out["partner"] = s.partnerDTO(p)
	if p.Status != partnerApproved {
		s.write(w, http.StatusOK, out)
		return
	}
	refs, err := s.users.Referrals(ctx, u.ID)
	if err != nil {
		s.fail(w, err, "referrals")
		return
	}
	rebates, err := s.users.Rebates(ctx, u.ID, 50)
	if err != nil {
		s.fail(w, err, "rebates")
		return
	}
	options, err := s.payoutOptions(ctx, u)
	if err != nil {
		s.fail(w, err, "payout options")
		return
	}
	unpaid, err := s.users.UnpaidRebates(ctx, u.ID)
	if err != nil {
		s.fail(w, err, "rebates")
		return
	}
	var volume, earned int64
	traders := 0
	clients := map[int64]map[string]any{}
	referrals := make([]map[string]any, 0, len(refs))
	for _, ref := range refs {
		volume += ref.Volume
		earned += ref.Earned
		if ref.Trades > 0 {
			traders++
		}
		client := s.maskedClient(ctx, ref.ClientID)
		clients[ref.ClientID] = client
		referrals = append(referrals, map[string]any{
			"client": client["name"], "email": client["email"], "joinedAt": ref.Created,
			"trades": ref.Trades, "lots": lots(ref.Volume), "earned": major(ref.Earned),
		})
	}
	rows := make([]map[string]any, 0, len(rebates))
	for _, b := range rebates {
		client, ok := clients[b.ClientID]
		if !ok {
			client = s.maskedClient(ctx, b.ClientID)
		}
		status := "pending"
		if b.PaidOp != 0 {
			status = "paid"
		}
		rows = append(rows, map[string]any{
			"id": b.ID, "deal": b.Deal, "client": client["name"], "symbol": b.Symbol, "lots": lots(b.Volume),
			"amount": major(b.Amount), "status": status, "reference": opRefOrEmpty(b.PaidOp), "createdAt": b.Created,
		})
	}
	out["stats"] = map[string]any{
		"referred": len(refs), "trading": traders, "lots": lots(volume),
		"earned": major(earned), "paid": major(earned - unpaid), "unpaid": major(unpaid),
	}
	out["referrals"], out["rebates"], out["payoutOptions"] = referrals, rows, options
	s.write(w, http.StatusOK, out)
}

func opRefOrEmpty(id int64) string {
	if id == 0 {
		return ""
	}
	return opRef(id)
}

func validWebsite(site string) bool {
	u, err := url.Parse(site)
	return err == nil && (u.Scheme == "https" || u.Scheme == "http") && strings.Contains(u.Host, ".") && u.User == nil
}

func (s *partnerService) apply(w http.ResponseWriter, r *http.Request, u *User) {
	var req struct {
		Website   string `json:"website"`
		Promotion string `json:"promotion"`
		Audience  string `json:"audience"`
	}
	if !decode(w, r, &req) {
		return
	}
	if verificationLevel(u) != kycLevelFull {
		s.fail(w, refuse(http.StatusForbidden, "verification_required", "Complete verification first: identity, address, and the questionnaire with your tax details."), "apply")
		return
	}
	site := strings.TrimSpace(req.Website)
	if site != "" && (len(site) > maxPartnerSite || !validWebsite(site)) {
		s.fail(w, fmt.Errorf("%w: enter the website as a full address, like https://example.com", errInvalidInput), "apply")
		return
	}
	promotion, err := cleanText(req.Promotion, "how you will promote us", maxPartnerText, true)
	if err != nil {
		s.fail(w, err, "apply")
		return
	}
	audience, err := cleanText(req.Audience, "who your audience is", maxPartnerText, true)
	if err != nil {
		s.fail(w, err, "apply")
		return
	}
	p, err := s.users.ApplyPartner(r.Context(), Partner{UserID: u.ID, Website: site, Promotion: promotion, Audience: audience})
	if errors.Is(err, errDuplicate) {
		s.fail(w, refuse(http.StatusConflict, "already_applied", "You have already applied."), "apply")
		return
	}
	if err != nil {
		s.fail(w, err, "apply")
		return
	}
	s.c.audit(r, u.ID, "partner_applied", nil)
	s.notify(r.Context(), u.ID, "partners", say("Partner application received"), say("We will review your application and let you know the decision."), "/partnership")
	s.write(w, http.StatusCreated, s.partnerDTO(p))
}

func (s *partnerService) setPayout(w http.ResponseWriter, r *http.Request, u *User) {
	var req struct {
		Payout string `json:"payout"`
	}
	if !decode(w, r, &req) {
		return
	}
	ctx := r.Context()
	p, err := s.users.PartnerByUser(ctx, u.ID)
	if errors.Is(err, errNotFound) || (err == nil && p.Status != partnerApproved) {
		s.fail(w, refuse(http.StatusConflict, "not_partner", "Only approved partners have rebates to pay."), "payout")
		return
	}
	if err != nil {
		s.fail(w, err, "payout")
		return
	}
	payout, err := s.payoutChoice(ctx, u, strings.TrimSpace(req.Payout))
	if err != nil {
		s.fail(w, err, "payout")
		return
	}
	if payout == p.Payout {
		s.write(w, http.StatusOK, s.partnerDTO(p))
		return
	}
	if s.c.sec != nil && !s.c.sec.requireStepUp(w, r, u, s.c.bearer(r), "partner_payout") {
		return
	}
	p, err = s.users.SetPartnerPayout(ctx, u.ID, payout)
	if err != nil {
		s.fail(w, err, "payout")
		return
	}
	s.c.audit(r, u.ID, "partner_payout_changed", map[string]any{"payout": endpointText(payout)})
	s.notify(ctx, u.ID, "security", say("Partner rebates now go to your {endpoint}", "endpoint", endpointPhrase(payout)),
		say("You changed where your partner rebates are paid. If this was not you, contact support straight away."), "/partnership")
	s.write(w, http.StatusOK, s.partnerDTO(p))
}

// ── Referrals ───────────────────────────────────────────────────────────────

// recordReferral ties a newly registered client to the partner whose code
// they came with. Only an approved partner's code counts, never a client's
// own, and only the first: a client already referred stays with that
// partner.
func (s *partnerService) recordReferral(ctx context.Context, clientID int64, code string) {
	code, ok := normalizeReferralCode(code)
	if !ok {
		return
	}
	p, err := s.users.PartnerByCode(ctx, code)
	if err != nil || p.Status != partnerApproved || p.UserID == clientID {
		return
	}
	added, err := s.users.AddReferral(ctx, clientID, p.UserID)
	if err != nil {
		log.Printf("partners: referral of user %d: %v", clientID, err)
		return
	}
	if added {
		s.notify(ctx, p.UserID, "partners", say("A new client joined through your link"),
			say("Their trades on live accounts now earn you rebates."), "/partnership")
	}
}

// ── Rebates ─────────────────────────────────────────────────────────────────

// rebate books what a referred client's closing deal earned their partner.
func (s *partnerService) rebate(ctx context.Context, acc *Account, d deal) error {
	if s.rebatePerLot == 0 {
		return nil
	}
	partnerID, ok, err := s.users.ReferralOf(ctx, acc.UserID)
	if err != nil || !ok {
		return err
	}
	amount := int64(math.Round(lots(d.Volume) * float64(s.rebatePerLot)))
	if amount <= 0 {
		return nil
	}
	_, err = s.users.AddRebate(ctx, Rebate{PartnerID: partnerID, ClientID: acc.UserID, Deal: d.Ticket, Login: d.Login, Symbol: d.Symbol, Volume: d.Volume, Amount: amount})
	return err
}

// payOwed pays every partner whose unpaid rebates reached the minimum.
func (s *partnerService) payOwed(ctx context.Context) {
	ids, err := s.users.PartnersOwed(ctx)
	if err != nil {
		log.Printf("partners: owed: %v", err)
		return
	}
	for _, id := range ids {
		if err := s.pay(ctx, id); err != nil {
			log.Printf("partners: pay partner %d: %v", id, err)
		}
	}
}

// pay claims the partner's unpaid rebates and pays them as one operation.
// A batch claimed earlier but not marked paid (the process stopped in
// between) is paid under its own key, which the ledger takes only once.
func (s *partnerService) pay(ctx context.Context, partnerID int64) error {
	p, err := s.users.PartnerByUser(ctx, partnerID)
	if err != nil {
		return err
	}
	if p.Status != partnerApproved {
		return nil
	}
	key, total, err := s.users.ClaimRebates(ctx, partnerID, fmt.Sprintf("rebate:%d:%s", partnerID, randomToken()[:12]), minRebatePayout)
	if err != nil || key == "" {
		return err
	}
	op := MoneyOp{UserID: partnerID, Key: key, Kind: "rebate", Status: opApplied, Amount: total, Currency: "USD",
		Method: "rebate", Source: ledgerRebates, Target: ledgerWallet}
	entries := move(ledgerRebates, ledgerWallet, total)
	if login := loginOf(p.Payout); strings.HasPrefix(p.Payout, "login:") && s.c.pay != nil {
		if a, ok := s.users.AccountByLogin(ctx, login); ok && a.UserID == partnerID && a.Kind == accountKindReal {
			op.Status, op.Phase, op.Target = opPending, phaseBroker, p.Payout
			entries = move(ledgerRebates, ledgerHold, total)
		}
	}
	created, fresh, err := s.users.CreateOp(ctx, op, entries)
	if err != nil {
		return err
	}
	if created.Status == opPending && s.c.pay != nil {
		next, err := s.c.pay.proceed(ctx, created, true)
		if err != nil {
			// The payments settler picks the operation up again.
			log.Printf("partners: %s: %v", opRef(created.ID), err)
		} else if next != nil {
			created = next
		}
	}
	if err := s.users.SettleRebates(ctx, partnerID, key, created.ID); err != nil {
		return err
	}
	if fresh {
		s.notify(ctx, partnerID, "partners", say("Partner rebates paid"),
			say("{amount} USD in partner rebates was paid to your {endpoint} ({reference}).",
				"amount", money(total), "endpoint", endpointPhrase(landedIn(created)), "reference", opRef(created.ID)), "/partnership")
	}
	return nil
}

// ── Staff ───────────────────────────────────────────────────────────────────

func (s *partnerService) mountAdmin(mux *http.ServeMux, adminOnly func(http.HandlerFunc) http.HandlerFunc) {
	mux.HandleFunc("GET /admin/partners", adminOnly(func(w http.ResponseWriter, r *http.Request) {
		status := r.URL.Query().Get("status")
		if status != "" && status != partnerPending && status != partnerApproved && status != partnerRejected {
			s.fail(w, fmt.Errorf("%w: status", errInvalidInput), "admin partners")
			return
		}
		list, err := s.users.PartnersByStatus(r.Context(), status, 200)
		if err != nil {
			s.fail(w, err, "admin partners")
			return
		}
		out := make([]map[string]any, 0, len(list))
		for i := range list {
			row := s.partnerDTO(&list[i])
			row["userId"] = list[i].UserID
			if u, ok := s.users.UserByID(r.Context(), list[i].UserID); ok {
				row["client"] = map[string]any{"id": u.ID, "email": u.Email, "name": u.Name, "verificationLevel": verificationLevel(u)}
			}
			out = append(out, row)
		}
		s.write(w, http.StatusOK, out)
	}))
	mux.HandleFunc("POST /admin/partners/{userId}/decide", adminOnly(func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.ParseInt(r.PathValue("userId"), 10, 64)
		if err != nil {
			s.fail(w, errNotFound, "decide")
			return
		}
		var req struct {
			Decision string `json:"decision"`
			Reason   string `json:"reason"`
		}
		if !decode(w, r, &req) {
			return
		}
		reason, err := cleanText(req.Reason, "reason", maxPartnerText, req.Decision == "reject")
		if err != nil {
			s.fail(w, err, "decide")
			return
		}
		var p *Partner
		switch req.Decision {
		case "approve":
			// A fresh code is very unlikely to be taken; try a few.
			for i := 0; i < 5; i++ {
				if p, err = s.users.DecidePartner(r.Context(), id, partnerApproved, newReferralCode(), ""); !errors.Is(err, errDuplicate) {
					break
				}
			}
		case "reject":
			p, err = s.users.DecidePartner(r.Context(), id, partnerRejected, "", reason)
		default:
			s.fail(w, fmt.Errorf("%w: decision must be approve or reject", errInvalidInput), "decide")
			return
		}
		if err != nil {
			s.fail(w, err, "decide")
			return
		}
		if p.Status == partnerApproved {
			s.notify(r.Context(), id, "partners", say("You are now a partner"),
				say("Your referral link is ready on the Partnership page. Clients who register through it earn you rebates on every lot they trade."), "/partnership")
		} else {
			s.notify(r.Context(), id, "partners", say("Your partner application was not approved"), say("{reason}", "reason", reason), "/partnership")
		}
		s.write(w, http.StatusOK, s.partnerDTO(p))
	}))
}
