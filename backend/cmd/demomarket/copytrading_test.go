package main

import (
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"testing"
)

// demoAccount opens a demo account (10 000 USD of virtual money).
func (e *secEnv) demoAccount(tok string) int64 {
	e.t.Helper()
	code, acc := e.do("POST", "/client-api/accounts/open", call{token: tok}, map[string]any{"typeId": 57, "kind": "demo"})
	if code != http.StatusCreated {
		e.t.Fatalf("open demo account = %d %v", code, acc)
	}
	login, _ := strconv.ParseInt(fmt.Sprint(acc["login"]), 10, 64)
	return login
}

// positionsOf lists an account's open positions, oldest first.
func (e *secEnv) positionsOf(login int64) []position {
	e.t.Helper()
	e.broker.mu.Lock()
	defer e.broker.mu.Unlock()
	var out []position
	if a := e.broker.accounts[login]; a != nil {
		for _, p := range sortedPositions(a) {
			out = append(out, *p)
		}
	}
	return out
}

// trade sends a dealer request on an account and wants it done.
func (e *secEnv) trade(req map[string]any) map[string]any {
	e.t.Helper()
	an := submit(e.t, e.broker, req)
	wantRetcode(e.t, an, "10009")
	return an
}

func (e *secEnv) notificationTitles(tok, category string) []string {
	e.t.Helper()
	_, body := e.do("GET", "/client-api/notifications?category="+category, call{token: tok}, nil)
	var out []string
	items, _ := body["items"].([]any)
	for _, it := range items {
		out = append(out, it.(map[string]any)["title"].(string))
	}
	return out
}

func contains(list []string, want string) bool {
	for _, s := range list {
		if s == want {
			return true
		}
	}
	return false
}

func TestScaleVolume(t *testing.T) {
	for _, c := range []struct {
		units  int64
		factor float64
		want   int64
	}{
		{10000, 1, 10000},
		{10000, 0.5, 5000},
		{10000, 10000.0 / 9990, 10000}, // rounds down to the step
		{1000, 0.5, 0},                 // below the step
		{3000, 0.5, 1000},
		{10000, 3.0 / 7, 4000},
		{volumeMax, 10, volumeMax},
		{10000, 0, 0},
		{10000, -1, 0},
	} {
		if got := scaleVolume(c.units, c.factor); got != c.want {
			t.Errorf("scaleVolume(%d, %v) = %d, want %d", c.units, c.factor, got, c.want)
		}
	}
}

func TestCopyTrading(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		pid, ptok := e.newClient("provider@example.com")
		_, ftok := e.newClient("follower@example.com")
		pLogin := e.demoAccount(ptok)
		pRich := e.demoAccount(ptok)

		// Offering a strategy.
		if code, out := e.do("POST", "/client-api/copy-trading/strategies", call{token: ptok}, map[string]any{"login": strconv.FormatInt(pLogin, 10), "name": "ab"}); code != http.StatusBadRequest {
			t.Fatalf("short name = %d %v", code, out)
		}
		if code, out := e.do("POST", "/client-api/copy-trading/strategies", call{token: ftok}, map[string]any{"login": strconv.FormatInt(pLogin, 10), "name": "Not mine"}); code != http.StatusBadRequest || out["code"] != "invalid_account" {
			t.Fatalf("someone else's account = %d %v", code, out)
		}
		code, st := e.do("POST", "/client-api/copy-trading/strategies", call{token: ptok}, map[string]any{"login": strconv.FormatInt(pLogin, 10), "name": "Calm EURUSD", "description": "Swing trades on the euro.", "minFollow": 5000})
		if code != http.StatusCreated || st["kind"] != "demo" || st["minFollow"] != 5000.0 {
			t.Fatalf("create = %d %v", code, st)
		}
		sid := int64(st["id"].(float64))
		if code, out := e.do("POST", "/client-api/copy-trading/strategies", call{token: ptok}, map[string]any{"login": strconv.FormatInt(pLogin, 10), "name": "Again"}); code != http.StatusConflict || out["code"] != "already_provider" {
			t.Fatalf("second strategy on one account = %d %v", code, out)
		}
		code, rich := e.do("POST", "/client-api/copy-trading/strategies", call{token: ptok}, map[string]any{"login": strconv.FormatInt(pRich, 10), "name": "High stakes", "minFollow": 50000})
		if code != http.StatusCreated {
			t.Fatalf("second strategy = %d %v", code, rich)
		}

		// Following.
		acc1, acc2, acc3 := e.demoAccount(ftok), e.demoAccount(ftok), e.demoAccount(ftok)
		live := e.liveAccount(ftok, 0)
		follow := func(tok string, body map[string]any) (int, map[string]any) {
			base := map[string]any{"strategyId": sid, "acceptRisk": true, "mode": "proportional", "multiplier": 1}
			for k, v := range body {
				base[k] = v
			}
			return e.do("POST", "/client-api/copy-trading/follow", call{token: tok}, base)
		}
		login := func(n int64) string { return strconv.FormatInt(n, 10) }
		for _, c := range []struct {
			tok    string
			body   map[string]any
			status int
			code   string
		}{
			{ftok, map[string]any{"login": login(acc1), "acceptRisk": false}, http.StatusBadRequest, "risk_ack_required"},
			{ftok, map[string]any{"login": login(live)}, http.StatusConflict, "wrong_environment"},
			{ptok, map[string]any{"login": login(pRich)}, http.StatusConflict, "own_strategy"},
			{ftok, map[string]any{"login": login(pLogin)}, http.StatusBadRequest, "invalid_account"},
			{ftok, map[string]any{"login": login(acc1), "multiplier": 50}, http.StatusBadRequest, "invalid_multiplier"},
			{ftok, map[string]any{"login": login(acc1), "mode": "fixed", "lots": 0.05}, http.StatusBadRequest, "invalid_lots"},
			{ftok, map[string]any{"login": login(acc1), "maxDrawdown": 2}, http.StatusBadRequest, "invalid_drawdown"},
			{ftok, map[string]any{"login": login(acc1), "strategyId": int64(rich["id"].(float64))}, http.StatusConflict, "below_minimum"},
		} {
			if code, out := follow(c.tok, c.body); code != c.status || out["code"] != c.code {
				t.Fatalf("follow %v = %d %v, want %d %s", c.body, code, out, c.status, c.code)
			}
		}
		code, l1 := follow(ftok, map[string]any{"login": login(acc1), "multiplier": 0.5, "maxDrawdown": 10})
		if code != http.StatusCreated || l1["status"] != "active" || l1["startEquity"] != 10000.0 {
			t.Fatalf("follow = %d %v", code, l1)
		}
		if code, out := follow(ftok, map[string]any{"login": login(acc1)}); code != http.StatusConflict || out["code"] != "already_copying" {
			t.Fatalf("second link on one account = %d %v", code, out)
		}
		if code, out := e.do("POST", "/client-api/copy-trading/strategies", call{token: ftok}, map[string]any{"login": login(acc1), "name": "Chain"}); code != http.StatusConflict || out["code"] != "account_following" {
			t.Fatalf("offering a copying account = %d %v", code, out)
		}
		_, l2 := follow(ftok, map[string]any{"login": login(acc2), "mode": "fixed", "lots": 0.3})
		_, l3 := follow(ftok, map[string]any{"login": login(acc3), "mode": "fixed", "lots": 50})
		if titles := e.notificationTitles(ptok, "trading"); len(titles) != 3 || titles[0] != "New follower" {
			t.Fatalf("provider notifications = %v", titles)
		}

		// The provider opens 1 lot: acc1 copies half, acc2 a fixed 0.3, acc3
		// cannot carry 50 lots.
		an := e.trade(map[string]any{"Action": "200", "Login": login(pLogin), "Symbol": "EURUSD", "Type": 0, "Volume": 10000, "PriceSL": 1.09, "PriceTP": 1.12})
		pos := int64(num(an["Order"]))
		comment := copyComment(sid, pos)
		c1, c2 := e.positionsOf(acc1), e.positionsOf(acc2)
		if len(c1) != 1 || c1[0].Volume != 5000 || c1[0].Comment != comment || c1[0].PriceSL != 1.09 || c1[0].PriceTP != 1.12 || c1[0].Action != typeBuy {
			t.Fatalf("acc1 copy = %+v", c1)
		}
		if len(c2) != 1 || c2[0].Volume != 3000 || c2[0].PriceOpen != 1.10010 {
			t.Fatalf("acc2 copy = %+v", c2)
		}
		if len(e.positionsOf(acc3)) != 0 {
			t.Fatal("acc3 copied without the margin for it")
		}

		// Stops follow the provider's.
		e.trade(map[string]any{"Action": "202", "Login": login(pLogin), "Symbol": "EURUSD", "Position": pos, "PriceSL": 1.095, "PriceTP": 1.115})
		if c := e.positionsOf(acc1)[0]; c.PriceSL != 1.095 || c.PriceTP != 1.115 {
			t.Fatalf("modified copy = %+v", c)
		}

		// Half closed: acc1 closes 0.2 of its 0.5 (rounded down to the
		// step), acc2 0.1 of its 0.3.
		e.trade(map[string]any{"Action": "200", "Login": login(pLogin), "Symbol": "EURUSD", "Type": 1, "Volume": 5000, "Position": pos})
		if c := e.positionsOf(acc1); c[0].Volume != 3000 {
			t.Fatalf("acc1 after the partial close = %+v", c)
		}
		if c := e.positionsOf(acc2); c[0].Volume != 2000 {
			t.Fatalf("acc2 after the partial close = %+v", c)
		}

		// Paused: acc2 copies nothing new but its copy still follows.
		l2id := int64(l2["id"].(float64))
		if code, out := e.do("POST", fmt.Sprintf("/client-api/copy-trading/links/%d/pause", l2id), call{token: ptok}, nil); code != http.StatusNotFound {
			t.Fatalf("someone else pausing = %d %v", code, out)
		}
		if code, out := e.do("POST", fmt.Sprintf("/client-api/copy-trading/links/%d/pause", l2id), call{token: ftok}, nil); code != http.StatusOK || out["status"] != "paused" {
			t.Fatalf("pause = %d %v", code, out)
		}
		an = e.trade(map[string]any{"Action": "200", "Login": login(pLogin), "Symbol": "XAUUSD", "Type": 1, "Volume": 1000})
		gold := int64(num(an["Order"]))
		// 0.1 lot × 0.5 is below the minimum: acc1 skips it.
		if len(e.positionsOf(acc1)) != 1 || len(e.positionsOf(acc2)) != 1 {
			t.Fatalf("copies after a paused/too-small trade: acc1 %+v acc2 %+v", e.positionsOf(acc1), e.positionsOf(acc2))
		}
		e.trade(map[string]any{"Action": "200", "Login": login(pLogin), "Symbol": "EURUSD", "Type": 1, "Volume": 5000, "Position": pos})
		if len(e.positionsOf(acc1)) != 0 || len(e.positionsOf(acc2)) != 0 {
			t.Fatalf("copies left after the provider closed: acc1 %+v acc2 %+v", e.positionsOf(acc1), e.positionsOf(acc2))
		}
		e.trade(map[string]any{"Action": "200", "Login": login(pLogin), "Symbol": "XAUUSD", "Type": 0, "Volume": 1000, "Position": gold})

		// What the engine skipped reaches the follower, once per link and reason.
		e.copy.drain(t0)
		skips := 0
		for _, title := range e.notificationTitles(ftok, "trading") {
			if title == "Trade not copied" {
				skips++
			}
		}
		if skips != 2 { // acc3 (no margin) and acc1 (too small)
			t.Fatalf("skip notifications = %d", skips)
		}

		// The loss limit: acc1 may lose 10 % of 10 000.
		if code, out := e.do("POST", fmt.Sprintf("/client-api/copy-trading/links/%d/resume", l2id), call{token: ftok}, nil); code != http.StatusOK || out["status"] != "active" {
			t.Fatalf("resume = %d %v", code, out)
		}
		an = e.trade(map[string]any{"Action": "200", "Login": login(pLogin), "Symbol": "EURUSD", "Type": 0, "Volume": 50000})
		big := int64(num(an["Order"]))
		if c := e.positionsOf(acc1); len(c) != 1 || c[0].Volume != 25000 {
			t.Fatalf("acc1 copy of 5 lots = %+v", c)
		}
		e.ticks.set("EURUSD", 1.09500, 1.09510)
		e.broker.evaluate()
		if len(e.positionsOf(acc1)) != 0 || e.broker.HasCopyRule(acc1) {
			t.Fatal("the loss limit did not stop acc1")
		}
		if len(e.positionsOf(acc2)) != 1 {
			t.Fatal("acc2 lost its copy to acc1's limit")
		}
		e.copy.drain(t0)
		stopped, _ := e.users.CopyLink(t0, int64(l1["id"].(float64)))
		if stopped.Status != copyStopped || stopped.Reason != copyStopMaxLoss {
			t.Fatalf("acc1 link after its limit = %+v", stopped)
		}
		if titles := e.notificationTitles(ftok, "trading"); !contains(titles, "Copying stopped at your loss limit") {
			t.Fatalf("follower notifications = %v", titles)
		}

		// Stopping and closing the copies; a stopped link stays stopped.
		code, out := e.do("POST", fmt.Sprintf("/client-api/copy-trading/links/%d/stop", l2id), call{token: ftok}, map[string]any{"closePositions": true})
		if code != http.StatusOK || out["status"] != "stopped" || out["closed"] != 1.0 || len(e.positionsOf(acc2)) != 0 {
			t.Fatalf("stop = %d %v", code, out)
		}
		if code, _ := e.do("POST", fmt.Sprintf("/client-api/copy-trading/links/%d/resume", l2id), call{token: ftok}, nil); code != http.StatusConflict {
			t.Fatal("a stopped link resumed")
		}
		e.trade(map[string]any{"Action": "200", "Login": login(pLogin), "Symbol": "EURUSD", "Type": 1, "Volume": 50000, "Position": big})

		// What anyone sees: results, never the account or its owner.
		_, view := e.do("GET", "/client-api/copy-trading", call{token: ftok}, nil)
		strategies := view["strategies"].([]any)
		if len(strategies) != 2 {
			t.Fatalf("public strategies = %v", strategies)
		}
		for _, s := range strategies {
			m := s.(map[string]any)
			if _, leaked := m["login"]; leaked || m["mine"] != false {
				t.Fatalf("public strategy shows %v", m)
			}
			if m["id"] == float64(sid) && (m["trades"] != 4.0 || m["followers"] != 1.0 || m["return"].(float64) >= 0) {
				t.Fatalf("strategy figures = %v", m)
			}
		}
		if links := view["links"].([]any); len(links) != 3 {
			t.Fatalf("links = %v", links)
		}
		roles := map[string]string{}
		for _, a := range view["accounts"].([]any) {
			m := a.(map[string]any)
			roles[m["login"].(string)] = m["role"].(string)
		}
		if roles[login(acc3)] != "following" || roles[login(acc1)] != "" {
			t.Fatalf("account roles = %v", roles)
		}
		_, pview := e.do("GET", "/client-api/copy-trading", call{token: ptok}, nil)
		if mine := pview["mine"].([]any); len(mine) != 2 || mine[1].(map[string]any)["login"] != login(pLogin) {
			t.Fatalf("own strategies = %v", mine)
		}

		// After a restart the engine gets its rules back.
		fresh := newDemoBroker(e.ticks, e.users, nil)
		restored := &copyService{c: &clientArea{}, users: e.users, broker: fresh}
		if err := restored.restore(t0); err != nil {
			t.Fatal(err)
		}
		if !fresh.HasCopyRule(acc3) || fresh.HasCopyRule(acc1) || fresh.HasCopyRule(acc2) {
			t.Fatal("restore brought back the wrong rules")
		}

		// The provider ends the strategy: acc3 stops copying.
		if code, _ := e.do("POST", fmt.Sprintf("/client-api/copy-trading/strategies/%d/close", sid), call{token: ftok}, nil); code != http.StatusNotFound {
			t.Fatal("someone else closed the strategy")
		}
		if code, out := e.do("POST", fmt.Sprintf("/client-api/copy-trading/strategies/%d/close", sid), call{token: ptok}, nil); code != http.StatusOK || out["status"] != "closed" {
			t.Fatalf("close = %d %v", code, out)
		}
		if l, _ := e.users.CopyLink(t0, int64(l3["id"].(float64))); l.Status != copyStopped || l.Reason != "strategy_closed" || e.broker.HasCopyRule(acc3) {
			t.Fatalf("acc3 link after the strategy closed = %+v", l)
		}
		if code, out := follow(ftok, map[string]any{"login": login(acc1)}); code != http.StatusConflict || out["code"] != "strategy_closed" {
			t.Fatalf("following a closed strategy = %d %v", code, out)
		}
		if titles := e.notificationTitles(ftok, "trading"); titles[0] != "A strategy you copy has ended" {
			t.Fatalf("follower notifications = %v", titles)
		}
		_ = pid
	})
}

// A rule restored after a restart counts what its copies already lost.
func TestCopyRuleRestoresRealised(t *testing.T) {
	b, p, users := newTestBroker(t)
	u, _ := users.Register(t0, "f@example.com", "a-long-test-password", Profile{})
	prov, _ := users.OpenAccount(t0, u.ID, 57, accountKindDemo, "USD", 10000)
	fol, _ := users.OpenAccount(t0, u.ID, 57, accountKindDemo, "USD", 10000)
	b.Reset(prov.Login, 10000)
	b.Reset(fol.Login, 10000)
	rule := copyRule{LinkID: 1, StrategyID: 7, Provider: prov.Login, Follower: fol.Login, Multiplier: 1, Since: 0}
	b.SetCopyRule(rule)
	an := submit(t, b, map[string]any{"Action": "200", "Login": strconv.FormatInt(prov.Login, 10), "Symbol": "EURUSD", "Type": 0, "Volume": 10000})
	p.set("EURUSD", 1.09900, 1.09910)
	submit(t, b, map[string]any{"Action": "200", "Login": strconv.FormatInt(prov.Login, 10), "Symbol": "EURUSD", "Type": 1, "Volume": 10000, "Position": int64(num(an["Order"]))})
	f1, _ := b.CopyFigures(fol.Login)
	if f1.Realised >= 0 || f1.Open != 0 {
		t.Fatalf("figures = %+v", f1)
	}
	b.SetCopyRule(rule) // as at boot
	if f2, _ := b.CopyFigures(fol.Login); f2.Realised != f1.Realised {
		t.Fatalf("restored realised = %v, want %v", f2.Realised, f1.Realised)
	}
	deals := 0
	b.mu.Lock()
	for _, d := range b.accounts[fol.Login].Deals {
		if strings.HasPrefix(d.Comment, "copy:7:") {
			deals++
		}
	}
	b.mu.Unlock()
	if deals != 2 {
		t.Fatalf("copied deals = %d", deals)
	}
}
