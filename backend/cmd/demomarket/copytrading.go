package main

// Copy trading in the client area. A client offers one of their accounts as
// a strategy (a name, a description, the equity a follower needs); another
// client copies it onto an account of their own in the same environment,
// demo with demo and live with live. The copying itself happens in the
// broker (copyengine.go); this service keeps the strategies and links,
// starts and stops the engine's rules, restores them at boot, and tells
// followers what the engine did on its own.
//
// Only a strategy's name, description and results are public: who offers
// it, the account behind it and its balance are not, and providers see how
// many follow them, not who. No performance fee is charged.

import (
	"context"
	"errors"
	"fmt"
	"log"
	"math"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	copyMultiplierMin = 0.1
	copyMultiplierMax = 10.0
	copyLotsMin       = 0.1
	copyLotsMax       = 100.0
	copyDrawdownMin   = 5.0
	copyDrawdownMax   = 95.0
	copyMinFollowMax  = 1_000_000 // USD
	copyEventInterval = 2 * time.Second
)

type copyService struct {
	c      *clientArea
	users  UserStore
	broker *demoBroker
	write  func(w http.ResponseWriter, status int, v any)
}

func newCopyTrading(c *clientArea) *copyService {
	return &copyService{c: c, users: c.users, broker: c.broker, write: c.write}
}

func (s *copyService) fail(w http.ResponseWriter, err error, what string) {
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
		log.Printf("copy trading: %s: %v", what, err)
		s.write(w, http.StatusInternalServerError, map[string]string{"error": "copy trading is unavailable right now; please try again"})
	}
}

func (s *copyService) notify(ctx context.Context, userID int64, title, body phrase) {
	if s.c.sec == nil {
		return
	}
	if u, ok := s.users.UserByID(ctx, userID); ok {
		s.c.sec.notifyPhrase(ctx, u, "trading", title, body, "/copy-trading")
	}
}

// ── The engine's rules ──────────────────────────────────────────────────────

func ruleOf(l *CopyLink, st *Strategy) copyRule {
	r := copyRule{LinkID: l.ID, StrategyID: st.ID, Provider: st.Login, Follower: l.Login, Since: l.Created.Unix(), Paused: l.Status == copyPaused}
	if l.Mode == copyFixed {
		r.Fixed = l.FixedVolume
	} else {
		r.Multiplier = l.Multiplier
	}
	if l.MaxDrawdown > 0 {
		r.MaxLoss = round2(l.StartEquity * l.MaxDrawdown / 100)
	}
	return r
}

// restore gives the engine back the rules of every live link.
func (s *copyService) restore(ctx context.Context) error {
	links, err := s.users.LiveCopyLinks(ctx, 0)
	if err != nil {
		return err
	}
	for i := range links {
		st, err := s.users.Strategy(ctx, links[i].StrategyID)
		if err != nil {
			return err
		}
		s.broker.SetCopyRule(ruleOf(&links[i], st))
	}
	if len(links) > 0 {
		log.Printf("copy trading: %d link(s) restored", len(links))
	}
	return nil
}

func (s *copyService) run(ctx context.Context) {
	t := time.NewTicker(copyEventInterval)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			s.drain(ctx)
		}
	}
}

// drain turns what the engine did on its own into stored state and
// notifications. Skipped copies are told once per link and reason for each
// batch, with how many there were.
func (s *copyService) drain(ctx context.Context) {
	type key struct {
		link   int64
		reason string
	}
	skipped := map[key][]copyEvent{}
	var order []key
	for _, e := range s.broker.CopyEvents() {
		switch e.Kind {
		case copyEventStopped:
			s.stoppedByEngine(ctx, e)
		case copyEventSkipped:
			k := key{e.LinkID, e.Reason}
			if _, seen := skipped[k]; !seen {
				order = append(order, k)
			}
			skipped[k] = append(skipped[k], e)
		}
	}
	for _, k := range order {
		events := skipped[k]
		l, st, err := s.linkAndStrategy(ctx, k.link)
		if err != nil {
			log.Printf("copy trading: skipped copies of link %d: %v", k.link, err)
			continue
		}
		symbols := map[string]bool{}
		var names []string
		for _, e := range events {
			if !symbols[e.Symbol] {
				symbols[e.Symbol] = true
				names = append(names, e.Symbol)
			}
		}
		s.notify(ctx, l.UserID, say("Trade not copied"), notCopiedPhrase(len(events), names, st.Name, l.Login, k.reason))
	}
}

// notCopiedPhrase says which trades were not copied to an account, and why.
func notCopiedPhrase(count int, symbols []string, strategy string, login int64, reason string) phrase {
	template := map[[2]bool]string{
		{false, false}: "A {symbol} trade of {strategy} was not copied to account {login}: the copy would have been smaller than 0.1 lot. Raise the multiplier or switch to a fixed size.",
		{false, true}:  "A {symbol} trade of {strategy} was not copied to account {login}: the account did not have enough free margin for it.",
		{true, false}:  "{n} trades ({symbols}) of {strategy} was not copied to account {login}: the copy would have been smaller than 0.1 lot. Raise the multiplier or switch to a fixed size.",
		{true, true}:   "{n} trades ({symbols}) of {strategy} was not copied to account {login}: the account did not have enough free margin for it.",
	}[[2]bool{count > 1, reason == copySkipNoMoney}]
	return say(template, "symbol", symbols[0], "n", count, "symbols", strings.Join(symbols, ", "), "strategy", strategy, "login", login)
}

func (s *copyService) stoppedByEngine(ctx context.Context, e copyEvent) {
	l, st, err := s.linkAndStrategy(ctx, e.LinkID)
	if err != nil {
		log.Printf("copy trading: link %d stopped by its loss limit: %v", e.LinkID, err)
		return
	}
	if _, err := s.users.SetCopyLinkStatus(ctx, l.ID, []string{copyActive, copyPaused}, copyStopped, copyStopMaxLoss); err != nil && !errors.Is(err, errStateChanged) {
		log.Printf("copy trading: link %d stopped by its loss limit not stored: %v", l.ID, err)
	}
	s.c.audit(nil, l.UserID, "copy_stopped", map[string]any{"link": l.ID, "strategy": st.ID, "login": l.Login, "reason": copyStopMaxLoss})
	template := "Account {login} stopped copying {strategy}: the copied trades lost {loss} USD, which reached your {limit}% limit. They were closed."
	if e.Left > 0 {
		template += " {left} could not be closed because their market is closed; close them yourself when it opens."
	}
	s.notify(ctx, l.UserID, say("Copying stopped at your loss limit"), say(template,
		"login", l.Login, "strategy", st.Name, "loss", money(int64(math.Round(e.Loss*100))), "limit", fmt.Sprintf("%.0f", l.MaxDrawdown), "left", e.Left))
}

func (s *copyService) linkAndStrategy(ctx context.Context, id int64) (*CopyLink, *Strategy, error) {
	l, err := s.users.CopyLink(ctx, id)
	if err != nil {
		return nil, nil, err
	}
	st, err := s.users.Strategy(ctx, l.StrategyID)
	if err != nil {
		return nil, nil, err
	}
	return l, st, nil
}

// ── DTOs ────────────────────────────────────────────────────────────────────

func kindLabel(kind string) string {
	if kind == accountKindDemo {
		return "Demo"
	}
	return "Live"
}

// strategyPublic is what anyone signed in may see of a strategy.
func (s *copyService) strategyPublic(st *Strategy, followers int, mine bool) map[string]any {
	f := s.broker.StrategyFigures(st.Login, st.Created)
	winRate := 0.0
	if f.Trades > 0 {
		winRate = round2(float64(f.Wins) / float64(f.Trades) * 100)
	}
	growth := f.Growth
	if growth == nil {
		growth = []float64{}
	}
	return map[string]any{
		"id": st.ID, "name": st.Name, "description": st.Description, "kind": st.Kind, "kindLabel": kindLabel(st.Kind),
		"minFollow": major(st.MinFollow), "currency": "USD", "since": st.Created, "status": st.Status,
		"followers": followers, "return": f.Return, "maxDrawdown": f.MaxDrawdown, "trades": f.Trades, "winRate": winRate,
		"growth": growth, "mine": mine,
	}
}

func (s *copyService) linkDTO(l *CopyLink, st *Strategy) map[string]any {
	m := map[string]any{
		"id": l.ID, "strategyId": l.StrategyID, "strategyName": st.Name, "kind": st.Kind, "login": strconv.FormatInt(l.Login, 10),
		"mode": l.Mode, "multiplier": l.Multiplier, "lots": lots(l.FixedVolume), "maxDrawdown": l.MaxDrawdown,
		"startEquity": l.StartEquity, "status": l.Status, "reason": l.Reason, "since": l.Created, "updatedAt": l.Updated,
		"profit": nil, "openCopies": 0,
	}
	if l.Status != copyStopped {
		if f, ok := s.broker.CopyFigures(l.Login); ok {
			m["profit"], m["openCopies"] = round2(f.Realised+f.Floating), f.Open
		}
	}
	return m
}

// ── Client routes ───────────────────────────────────────────────────────────

func (s *copyService) mount(mux *http.ServeMux) {
	authed := func(h func(http.ResponseWriter, *http.Request, *User)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if u, ok := s.c.auth(w, r); ok {
				h(w, r, u)
			}
		}
	}
	mux.HandleFunc("GET /client-api/copy-trading", authed(s.show))
	mux.HandleFunc("POST /client-api/copy-trading/strategies", authed(s.createStrategy))
	mux.HandleFunc("POST /client-api/copy-trading/strategies/{id}/close", authed(s.closeStrategy))
	mux.HandleFunc("POST /client-api/copy-trading/follow", authed(s.follow))
	mux.HandleFunc("POST /client-api/copy-trading/links/{id}/{action}", authed(s.changeLink))
}

func (s *copyService) show(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	counts, err := s.users.FollowerCounts(ctx)
	if err != nil {
		s.fail(w, err, "follower counts")
		return
	}
	public, err := s.users.Strategies(ctx, 0)
	if err != nil {
		s.fail(w, err, "strategies")
		return
	}
	mine, err := s.users.Strategies(ctx, u.ID)
	if err != nil {
		s.fail(w, err, "own strategies")
		return
	}
	links, err := s.users.CopyLinks(ctx, u.ID)
	if err != nil {
		s.fail(w, err, "links")
		return
	}
	accounts, err := s.users.Accounts(ctx, u.ID)
	if err != nil {
		s.fail(w, err, "accounts")
		return
	}

	strategies := make([]map[string]any, 0, len(public))
	for i := range public {
		strategies = append(strategies, s.strategyPublic(&public[i], counts[public[i].ID], public[i].UserID == u.ID))
	}
	// Best results first; a strategy with no closed trade yet goes last.
	sort.SliceStable(strategies, func(i, j int) bool {
		ti, tj := strategies[i]["trades"].(int) > 0, strategies[j]["trades"].(int) > 0
		if ti != tj {
			return ti
		}
		return strategies[i]["return"].(float64) > strategies[j]["return"].(float64)
	})

	providing := map[int64]bool{}
	own := make([]map[string]any, 0, len(mine))
	for i := range mine {
		m := s.strategyPublic(&mine[i], counts[mine[i].ID], true)
		m["login"] = strconv.FormatInt(mine[i].Login, 10)
		m["closedAt"] = mine[i].Closed
		own = append(own, m)
		if mine[i].Status == strategyActive {
			providing[mine[i].Login] = true
		}
	}

	following := map[int64]bool{}
	linkOut := make([]map[string]any, 0, len(links))
	names := map[int64]*Strategy{}
	for i := range links {
		st := names[links[i].StrategyID]
		if st == nil {
			if st, err = s.users.Strategy(ctx, links[i].StrategyID); err != nil {
				s.fail(w, err, "strategy of a link")
				return
			}
			names[st.ID] = st
		}
		linkOut = append(linkOut, s.linkDTO(&links[i], st))
		if links[i].Status != copyStopped {
			following[links[i].Login] = true
		}
	}

	accts := make([]map[string]any, 0, len(accounts))
	for _, a := range accounts {
		role := ""
		switch {
		case providing[a.Login]:
			role = "provider"
		case following[a.Login]:
			role = "following"
		}
		accts = append(accts, map[string]any{
			"login": strconv.FormatInt(a.Login, 10), "kind": a.Kind, "kindLabel": kindLabel(a.Kind),
			"equity": s.broker.Summary(a.Login).Equity, "currency": a.Currency, "role": role,
		})
	}

	s.write(w, http.StatusOK, map[string]any{
		"strategies": strategies, "mine": own, "links": linkOut, "accounts": accts,
		"limits": map[string]any{
			"multiplierMin": copyMultiplierMin, "multiplierMax": copyMultiplierMax,
			"lotsMin": copyLotsMin, "lotsMax": copyLotsMax,
			"drawdownMin": copyDrawdownMin, "drawdownMax": copyDrawdownMax,
			"minFollowMax": copyMinFollowMax,
		},
	})
}

// ownAccount is one of the user's accounts, or a 400.
func (s *copyService) ownAccount(ctx context.Context, u *User, login string) (*Account, error) {
	n, err := strconv.ParseInt(strings.TrimSpace(login), 10, 64)
	if err != nil || n <= 0 {
		return nil, refuse(http.StatusBadRequest, "invalid_account", "Choose one of your accounts.")
	}
	a, ok := s.users.AccountByLogin(ctx, n)
	if !ok || a.UserID != u.ID {
		return nil, refuse(http.StatusBadRequest, "invalid_account", "Choose one of your accounts.")
	}
	return a, nil
}

// following reports whether the login copies a strategy now.
func (s *copyService) following(ctx context.Context, login int64) (bool, error) {
	links, err := s.users.LiveCopyLinks(ctx, 0)
	if err != nil {
		return false, err
	}
	for _, l := range links {
		if l.Login == login {
			return true, nil
		}
	}
	return false, nil
}

// providing is the active strategy a login offers, if any.
func (s *copyService) providing(ctx context.Context, login int64) (*Strategy, error) {
	active, err := s.users.Strategies(ctx, 0)
	if err != nil {
		return nil, err
	}
	for i := range active {
		if active[i].Login == login {
			return &active[i], nil
		}
	}
	return nil, nil
}

func (s *copyService) createStrategy(w http.ResponseWriter, r *http.Request, u *User) {
	var req struct {
		Login       string  `json:"login"`
		Name        string  `json:"name"`
		Description string  `json:"description"`
		MinFollow   float64 `json:"minFollow"`
	}
	if !decode(w, r, &req) {
		return
	}
	ctx := r.Context()
	a, err := s.ownAccount(ctx, u, req.Login)
	if err != nil {
		s.fail(w, err, "provider account")
		return
	}
	name, err := cleanText(req.Name, "strategy name", 40, true)
	if err == nil && utf8.RuneCountInString(name) < 3 {
		err = fmt.Errorf("%w: the strategy name needs at least 3 characters", errInvalidInput)
	}
	if err == nil && strings.ContainsRune(name, '\n') {
		err = fmt.Errorf("%w: the strategy name must be one line", errInvalidInput)
	}
	if err != nil {
		s.fail(w, err, "strategy name")
		return
	}
	desc, err := cleanText(req.Description, "description", 500, false)
	if err != nil {
		s.fail(w, err, "strategy description")
		return
	}
	if math.IsNaN(req.MinFollow) || req.MinFollow < 0 || req.MinFollow > copyMinFollowMax {
		s.fail(w, refuse(http.StatusBadRequest, "invalid_minimum", fmt.Sprintf("The minimum to follow must be 0 to %d USD.", copyMinFollowMax)), "minimum")
		return
	}
	if busy, err := s.following(ctx, a.Login); err != nil || busy {
		if err == nil {
			err = refuse(http.StatusConflict, "account_following", "This account copies a strategy. Stop copying first, or offer a different account.")
		}
		s.fail(w, err, "provider account following")
		return
	}
	st, err := s.users.CreateStrategy(ctx, Strategy{UserID: u.ID, Login: a.Login, Kind: a.Kind, Name: name, Description: desc, MinFollow: int64(math.Round(req.MinFollow * 100))})
	if errors.Is(err, errDuplicate) {
		err = refuse(http.StatusConflict, "already_provider", "This account already offers a strategy.")
	}
	if err != nil {
		s.fail(w, err, "create strategy")
		return
	}
	s.c.audit(r, u.ID, "strategy_created", map[string]any{"strategy": st.ID, "login": st.Login, "name": st.Name})
	m := s.strategyPublic(st, 0, true)
	m["login"] = strconv.FormatInt(st.Login, 10)
	s.write(w, http.StatusCreated, m)
}

func (s *copyService) closeStrategy(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	st, err := s.users.Strategy(ctx, id)
	if err != nil || st.UserID != u.ID {
		s.fail(w, errNotFound, "strategy")
		return
	}
	st, err = s.users.CloseStrategy(ctx, id)
	if err != nil {
		s.fail(w, err, "close strategy")
		return
	}
	links, err := s.users.LiveCopyLinks(ctx, st.ID)
	if err != nil {
		s.fail(w, err, "links of a closed strategy")
		return
	}
	for _, l := range links {
		if _, err := s.users.SetCopyLinkStatus(ctx, l.ID, []string{copyActive, copyPaused}, copyStopped, "strategy_closed"); err != nil && !errors.Is(err, errStateChanged) {
			log.Printf("copy trading: link %d of closed strategy %d: %v", l.ID, st.ID, err)
			continue
		}
		s.broker.DropCopyRule(l.Login, false)
		s.notify(ctx, l.UserID, say("A strategy you copy has ended"),
			say("{strategy} is no longer offered, so account {login} stopped copying it. Positions it copied stay open; manage or close them yourself.", "strategy", st.Name, "login", l.Login))
	}
	s.c.audit(r, u.ID, "strategy_closed", map[string]any{"strategy": st.ID, "followers": len(links)})
	m := s.strategyPublic(st, 0, true)
	m["login"], m["closedAt"] = strconv.FormatInt(st.Login, 10), st.Closed
	s.write(w, http.StatusOK, m)
}

func (s *copyService) follow(w http.ResponseWriter, r *http.Request, u *User) {
	var req struct {
		StrategyID  int64   `json:"strategyId"`
		Login       string  `json:"login"`
		Mode        string  `json:"mode"`
		Multiplier  float64 `json:"multiplier"`
		Lots        float64 `json:"lots"`
		MaxDrawdown float64 `json:"maxDrawdown"`
		AcceptRisk  bool    `json:"acceptRisk"`
	}
	if !decode(w, r, &req) {
		return
	}
	ctx := r.Context()
	if !req.AcceptRisk {
		s.fail(w, refuse(http.StatusBadRequest, "risk_ack_required", "Confirm that you understand the risk of copying trades."), "risk")
		return
	}
	st, err := s.users.Strategy(ctx, req.StrategyID)
	if err != nil {
		s.fail(w, err, "strategy")
		return
	}
	if st.Status != strategyActive {
		s.fail(w, refuse(http.StatusConflict, "strategy_closed", "This strategy is no longer offered."), "strategy")
		return
	}
	if st.UserID == u.ID {
		s.fail(w, refuse(http.StatusConflict, "own_strategy", "You cannot copy your own strategy."), "strategy")
		return
	}
	a, err := s.ownAccount(ctx, u, req.Login)
	if err != nil {
		s.fail(w, err, "follower account")
		return
	}
	if a.Kind != st.Kind {
		s.fail(w, refuse(http.StatusConflict, "wrong_environment",
			fmt.Sprintf("This is a %s strategy: copy it to one of your %s accounts.", strings.ToLower(kindLabel(st.Kind)), strings.ToLower(kindLabel(st.Kind)))), "environment")
		return
	}
	if p, err := s.providing(ctx, a.Login); err != nil || p != nil {
		if err == nil {
			err = refuse(http.StatusConflict, "account_is_provider", "This account offers a strategy of its own. Choose another account to copy with.")
		}
		s.fail(w, err, "follower account providing")
		return
	}

	link := CopyLink{UserID: u.ID, StrategyID: st.ID, Login: a.Login}
	switch req.Mode {
	case copyProportional:
		if math.IsNaN(req.Multiplier) || req.Multiplier < copyMultiplierMin || req.Multiplier > copyMultiplierMax {
			s.fail(w, refuse(http.StatusBadRequest, "invalid_multiplier", fmt.Sprintf("The multiplier must be %.1f to %.0f.", copyMultiplierMin, copyMultiplierMax)), "multiplier")
			return
		}
		link.Mode, link.Multiplier = copyProportional, math.Round(req.Multiplier*100)/100
	case copyFixed:
		units := int64(math.Round(req.Lots * volumeUnitsPerLot))
		if math.IsNaN(req.Lots) || req.Lots < copyLotsMin || req.Lots > copyLotsMax || !validVolume(units) {
			s.fail(w, refuse(http.StatusBadRequest, "invalid_lots", fmt.Sprintf("The fixed size must be %.1f to %.0f lots, in steps of 0.1.", copyLotsMin, copyLotsMax)), "lots")
			return
		}
		link.Mode, link.FixedVolume, link.Multiplier = copyFixed, units, 0
	default:
		s.fail(w, refuse(http.StatusBadRequest, "invalid_mode", "Choose proportional or fixed sizing."), "mode")
		return
	}
	if req.MaxDrawdown != 0 && (math.IsNaN(req.MaxDrawdown) || req.MaxDrawdown < copyDrawdownMin || req.MaxDrawdown > copyDrawdownMax) {
		s.fail(w, refuse(http.StatusBadRequest, "invalid_drawdown", fmt.Sprintf("The loss limit must be %.0f%% to %.0f%%, or off.", copyDrawdownMin, copyDrawdownMax)), "drawdown")
		return
	}
	link.MaxDrawdown = math.Round(req.MaxDrawdown*10) / 10

	equity := s.broker.Summary(a.Login).Equity
	if equity < major(st.MinFollow) || equity <= 0 {
		ae := refuse(http.StatusConflict, "below_minimum", fmt.Sprintf("%s needs at least %s USD of equity on the copying account; account %d has %s USD.", st.Name, money(st.MinFollow), a.Login, money(int64(math.Round(equity*100)))))
		ae.extra = map[string]any{"minimum": major(st.MinFollow), "equity": equity}
		s.fail(w, ae, "minimum")
		return
	}
	link.StartEquity = equity

	l, err := s.users.CreateCopyLink(ctx, link)
	if errors.Is(err, errDuplicate) {
		err = refuse(http.StatusConflict, "already_copying", "This account already copies a strategy. Stop that first, or use another account.")
	}
	if err != nil {
		s.fail(w, err, "create link")
		return
	}
	s.broker.SetCopyRule(ruleOf(l, st))
	s.c.audit(r, u.ID, "copy_started", map[string]any{"link": l.ID, "strategy": st.ID, "login": l.Login, "mode": l.Mode, "multiplier": l.Multiplier, "lots": lots(l.FixedVolume), "maxDrawdown": l.MaxDrawdown})
	s.notify(ctx, st.UserID, say("New follower"), say("Someone started copying {strategy}.", "strategy", st.Name))
	s.write(w, http.StatusCreated, s.linkDTO(l, st))
}

// changeLink pauses, resumes or stops one of the user's links.
func (s *copyService) changeLink(w http.ResponseWriter, r *http.Request, u *User) {
	ctx := r.Context()
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	l, st, err := s.linkAndStrategy(ctx, id)
	if err != nil || l.UserID != u.ID {
		s.fail(w, errNotFound, "link")
		return
	}
	switch r.PathValue("action") {
	case "pause", "resume":
		pause := r.PathValue("action") == "pause"
		from, to := copyActive, copyPaused
		if !pause {
			from, to = copyPaused, copyActive
		}
		if !s.broker.HasCopyRule(l.Login) {
			s.fail(w, errStateChanged, "link not running")
			return
		}
		if l, err = s.users.SetCopyLinkStatus(ctx, l.ID, []string{from}, to, ""); err != nil {
			s.fail(w, err, "pause link")
			return
		}
		s.broker.PauseCopy(l.Login, pause)
		kind := "copy_resumed"
		if pause {
			kind = "copy_paused"
		}
		s.c.audit(r, u.ID, kind, map[string]any{"link": l.ID, "strategy": st.ID, "login": l.Login})
		s.write(w, http.StatusOK, s.linkDTO(l, st))
	case "stop":
		var req struct {
			ClosePositions bool `json:"closePositions"`
		}
		if !decode(w, r, &req) {
			return
		}
		if l, err = s.users.SetCopyLinkStatus(ctx, l.ID, []string{copyActive, copyPaused}, copyStopped, "client"); err != nil {
			s.fail(w, err, "stop link")
			return
		}
		closed, left := s.broker.DropCopyRule(l.Login, req.ClosePositions)
		s.c.audit(r, u.ID, "copy_stopped", map[string]any{"link": l.ID, "strategy": st.ID, "login": l.Login, "reason": "client", "closed": closed, "left": left})
		out := s.linkDTO(l, st)
		out["closed"], out["left"] = closed, left
		s.write(w, http.StatusOK, out)
	default:
		s.fail(w, errNotFound, "link action")
	}
}
