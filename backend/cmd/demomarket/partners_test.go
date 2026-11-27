package main

import (
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"testing"
)

// fullyVerify marks a client verified at every level, as if staff had
// approved each step.
func (e *secEnv) fullyVerify(uid int64) {
	e.t.Helper()
	switch s := e.users.(type) {
	case *memStore:
		s.mu.Lock()
		u := s.users[uid]
		u.KYCStatus, u.AddressStatus, u.SuitabilityStatus = kycVerified, kycVerified, kycVerified
		s.mu.Unlock()
	case *pgStore:
		if _, err := s.pool.Exec(t0, `UPDATE users SET kyc_status = 'verified', address_status = 'verified', suitability_status = 'verified' WHERE id = $1`, uid); err != nil {
			e.t.Fatal(err)
		}
	}
}

// liveAccount opens a live account and funds it by card.
func (e *secEnv) liveAccount(tok string, amount float64) int64 {
	e.t.Helper()
	code, acc := e.do("POST", "/client-api/accounts/open", call{token: tok}, map[string]any{"typeId": 57, "kind": "real"})
	if code != http.StatusOK && code != http.StatusCreated {
		e.t.Fatalf("open live account = %d %v", code, acc)
	}
	login, _ := strconv.ParseInt(fmt.Sprint(acc["login"]), 10, 64)
	if amount > 0 {
		if op := e.cardDeposit(tok, loginRef(login), amount, true); op["status"] != "applied" {
			e.t.Fatalf("deposit = %v", op)
		}
	}
	return login
}

// roundTrip opens and closes a position of the given units on an account.
func (e *secEnv) roundTrip(login, units int64) {
	e.t.Helper()
	an := submit(e.t, e.broker, map[string]any{"Action": "200", "Login": strconv.FormatInt(login, 10), "Symbol": "EURUSD", "Type": 0, "Volume": units})
	wantRetcode(e.t, an, "10009")
	an = submit(e.t, e.broker, map[string]any{"Action": "200", "Login": strconv.FormatInt(login, 10), "Symbol": "EURUSD", "Type": 1, "Volume": units, "Position": int64(num(an["Order"]))})
	wantRetcode(e.t, an, "10009")
}

func (e *secEnv) sweepRewards() {
	e.t.Helper()
	if err := e.rewards.sweep(t0); err != nil {
		e.t.Fatal(err)
	}
}

func TestPartnerProgramme(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		e.admin()
		pid, ptok := e.newClient("ib@example.com")
		apply := map[string]any{"website": "https://fx-school.example.com", "promotion": "Trading lessons and a newsletter", "audience": "Beginners in the UK"}

		// Only a fully verified client may apply.
		if code, out := e.do("POST", "/client-api/partners/apply", call{token: ptok}, apply); code != http.StatusForbidden || out["code"] != "verification_required" {
			t.Fatalf("unverified apply = %d %v", code, out)
		}
		e.fullyVerify(pid)
		if code, out := e.do("POST", "/client-api/partners/apply", call{token: ptok}, map[string]any{"website": "javascript:alert(1)", "promotion": "x", "audience": "y"}); code != http.StatusBadRequest {
			t.Fatalf("bad website = %d %v", code, out)
		}
		if code, out := e.do("POST", "/client-api/partners/apply", call{token: ptok}, apply); code != http.StatusCreated || out["status"] != "pending" || out["code"] != nil {
			t.Fatalf("apply = %d %v", code, out)
		}
		if code, out := e.do("POST", "/client-api/partners/apply", call{token: ptok}, apply); code != http.StatusConflict || out["code"] != "already_applied" {
			t.Fatalf("second apply = %d %v", code, out)
		}

		// Staff decide.
		if code, _ := e.do("GET", "/admin/partners?status=pending", call{token: "wrong"}, nil); code != http.StatusNotFound {
			t.Fatal("admin route open without the token")
		}
		if list := e.list("GET", "/admin/partners?status=pending", call{token: adminTestToken}); len(list) != 1 || list[0]["client"].(map[string]any)["email"] != "ib@example.com" {
			t.Fatalf("pending = %v", list)
		}
		decide := fmt.Sprintf("/admin/partners/%d/decide", pid)
		if code, _ := e.do("POST", decide, call{token: adminTestToken}, map[string]any{"decision": "reject"}); code != http.StatusBadRequest {
			t.Fatal("a rejection needs a reason")
		}
		code, approved := e.do("POST", decide, call{token: adminTestToken}, map[string]any{"decision": "approve"})
		ref, _ := approved["code"].(string)
		if code != http.StatusOK || approved["status"] != "approved" || len(ref) != referralCodeLen || !strings.HasSuffix(approved["link"].(string), "/?ref="+ref) {
			t.Fatalf("approve = %d %v", code, approved)
		}
		if code, out := e.do("POST", decide, call{token: adminTestToken}, map[string]any{"decision": "reject", "reason": "late"}); code != http.StatusConflict {
			t.Fatalf("deciding twice = %d %v", code, out)
		}

		// Referral: the first code a client registers with counts; never
		// their own, never an unknown one.
		cid, ctok := e.newClient("referred@example.com")
		e.partners.recordReferral(t0, cid, " "+strings.ToLower(ref)+" ")
		e.partners.recordReferral(t0, pid, ref)
		if got, ok, _ := e.users.ReferralOf(t0, cid); !ok || got != pid {
			t.Fatalf("referral = %d %v", got, ok)
		}
		if _, ok, _ := e.users.ReferralOf(t0, pid); ok {
			t.Fatal("a partner referred themself")
		}
		otherID, _ := e.newClient("other-ib@example.com")
		e.fullyVerify(otherID)
		_, _ = e.users.ApplyPartner(t0, Partner{UserID: otherID, Promotion: "p", Audience: "a"})
		other, _ := e.users.DecidePartner(t0, otherID, partnerApproved, "OTHERCODE", "")
		e.partners.recordReferral(t0, cid, other.Code)
		if got, _, _ := e.users.ReferralOf(t0, cid); got != pid {
			t.Fatal("a second code took the client over")
		}

		// Trades on the referred client's live account earn the partner a
		// rebate (5 USD a lot) paid to their wallet; demo trades do not.
		e.sweepRewards() // the first run starts from here
		live := e.liveAccount(ctok, 1500)
		_, demo := e.do("POST", "/client-api/accounts/open", call{token: ctok}, map[string]any{"typeId": 57, "kind": "demo"})
		demoLogin, _ := strconv.ParseInt(fmt.Sprint(demo["login"]), 10, 64)
		e.roundTrip(live, 5000)
		e.roundTrip(demoLogin, 10000)
		e.sweepRewards()
		e.sweepRewards() // nothing more the second time
		if w := e.wallet(ptok); w["available"] != 2.5 {
			t.Fatalf("partner wallet = %v", w["available"])
		}
		code, view := e.do("GET", "/client-api/partners", call{token: ptok}, nil)
		stats, _ := view["stats"].(map[string]any)
		refs, _ := view["referrals"].([]any)
		if code != http.StatusOK || stats["referred"] != 1.0 || stats["lots"] != 0.5 || stats["earned"] != 2.5 || stats["paid"] != 2.5 || stats["unpaid"] != 0.0 || len(refs) != 1 {
			t.Fatalf("partner view = %d %v", code, view)
		}
		shown := refs[0].(map[string]any)
		if shown["email"] != "r•••@e•••.com" || shown["client"] != "K. T." || strings.Contains(fmt.Sprint(view), "referred@") {
			t.Fatalf("referred client not masked: %v", shown)
		}
		if rows := view["rebates"].([]any); len(rows) != 1 || rows[0].(map[string]any)["status"] != "paid" {
			t.Fatalf("rebates = %v", rows)
		}
		if _, out := e.do("GET", "/client-api/partners", call{token: ctok}, nil); out["partner"] != nil || out["stats"] != nil {
			t.Fatalf("a client sees partner data: %v", out)
		}

		// Changing where rebates go needs a step-up, and only the partner's
		// own live accounts qualify.
		pLive := e.liveAccount(ptok, 0)
		if code, out := e.do("POST", "/client-api/partners/payout", call{token: ptok}, map[string]any{"payout": loginRef(live)}); code != http.StatusBadRequest || out["code"] != "invalid_payout" {
			t.Fatalf("someone else's account = %d %v", code, out)
		}
		if code, out := e.do("POST", "/client-api/partners/payout", call{token: ptok}, map[string]any{"payout": loginRef(pLive)}); code != http.StatusForbidden || out["code"] != "step_up_required" {
			t.Fatalf("no step-up = %d %v", code, out)
		}
		up := e.stepUpWith(call{token: ptok}, "partner_payout", map[string]any{"method": "password", "password": "a-long-test-password"})
		if code, out := e.do("POST", "/client-api/partners/payout", call{token: ptok, stepUp: up}, map[string]any{"payout": loginRef(pLive)}); code != http.StatusOK || out["payout"] != loginRef(pLive) {
			t.Fatalf("payout change = %d %v", code, out)
		}
		before := e.broker.Summary(pLive)
		e.roundTrip(live, 10000)
		e.sweepRewards()
		if after := e.broker.Summary(pLive); after.MarginFree-before.MarginFree != 5 {
			t.Fatalf("rebate to the live account: %v → %v", before.MarginFree, after.MarginFree)
		}
		ops, _ := e.users.Ops(t0, pid, 10)
		if ops[0].Kind != "rebate" || ops[0].Status != opApplied || ops[0].Target != loginRef(pLive) || ops[0].Amount != 500 {
			t.Fatalf("rebate op = %+v", ops[0])
		}
		if unpaid, _ := e.users.UnpaidRebates(t0, pid); unpaid != 0 {
			t.Fatalf("unpaid = %d", unpaid)
		}
	})
}

// A batch claimed but not marked paid (the process stopped in between) is
// paid once, under its own key.
func TestRebatePayoutResumes(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		pid, ptok := e.newClient("resume-ib@example.com")
		cid, _ := e.newClient("resume-client@example.com")
		e.fullyVerify(pid)
		_, _ = e.users.ApplyPartner(t0, Partner{UserID: pid, Promotion: "p", Audience: "a"})
		if _, err := e.users.DecidePartner(t0, pid, partnerApproved, "RESUME01", ""); err != nil {
			t.Fatal(err)
		}
		for i, amount := range []int64{60, 70} {
			if added, err := e.users.AddRebate(t0, Rebate{PartnerID: pid, ClientID: cid, Deal: int64(900001 + i), Login: 1, Symbol: "EURUSD", Volume: 1000, Amount: amount}); err != nil || !added {
				t.Fatal(added, err)
			}
		}
		if added, _ := e.users.AddRebate(t0, Rebate{PartnerID: pid, ClientID: cid, Deal: 900001, Amount: 60}); added {
			t.Fatal("a deal earned a second rebate")
		}
		key, total, err := e.users.ClaimRebates(t0, pid, "rebate:test:first", minRebatePayout)
		if err != nil || key != "rebate:test:first" || total != 130 {
			t.Fatalf("claim = %q %d %v", key, total, err)
		}
		// A rebate that arrives after the claim waits for the next batch.
		_, _ = e.users.AddRebate(t0, Rebate{PartnerID: pid, ClientID: cid, Deal: 900003, Amount: 40})
		e.partners.payOwed(t0)
		if w := e.wallet(ptok); w["available"] != 1.3 {
			t.Fatalf("wallet after resume = %v", w["available"])
		}
		e.partners.payOwed(t0) // 0.40 is under the minimum
		if w := e.wallet(ptok); w["available"] != 1.3 {
			t.Fatalf("wallet = %v", w["available"])
		}
		if unpaid, _ := e.users.UnpaidRebates(t0, pid); unpaid != 40 {
			t.Fatalf("unpaid = %d", unpaid)
		}
	})
}

func TestRewardsPointsTiersAndPromotions(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		uid, tok := e.newClient("loyal@example.com")
		promo := func(code, version string) (int, map[string]any) {
			return e.do("POST", "/client-api/rewards/promotions", call{token: tok}, map[string]any{"code": code, "termsVersion": version})
		}
		_, view := e.do("GET", "/client-api/rewards", call{token: tok}, nil)
		if view["enabled"] != true || view["points"] != 0.0 || view["tier"].(map[string]any)["id"] != "bronze" || view["next"].(map[string]any)["remaining"] != 500.0 {
			t.Fatalf("rewards = %v", view)
		}
		if code, out := promo("WELCOME50", "1.0"); code != http.StatusConflict || out["code"] != "not_eligible" {
			t.Fatalf("before a deposit = %d %v", code, out)
		}

		e.sweepRewards()
		live := e.liveAccount(tok, 1900)
		e.roundTrip(live, 15000)
		e.sweepRewards()
		_, view = e.do("GET", "/client-api/rewards", call{token: tok}, nil)
		if history := view["history"].([]any); view["points"] != 15.0 || len(history) != 1 || !strings.Contains(history[0].(map[string]any)["detail"].(string), "EURUSD 1.5 lot") {
			t.Fatalf("after a 1.5 lot trade = %v", view)
		}

		// Promotions take the current terms, once.
		if code, out := promo("NOPE", "1.0"); code != http.StatusNotFound || out["code"] != "unknown_code" {
			t.Fatalf("unknown = %d %v", code, out)
		}
		if code, out := promo("welcome50", ""); code != http.StatusBadRequest || out["code"] != "terms_required" {
			t.Fatalf("no terms = %d %v", code, out)
		}
		if code, out := promo("welcome50", "0.9"); code != http.StatusConflict || out["code"] != "terms_changed" || out["currentVersion"] != "1.0" {
			t.Fatalf("old terms = %d %v", code, out)
		}
		if code, out := promo("welcome50", "1.0"); code != http.StatusCreated || out["bonus"] != 50.0 || out["termsVersion"] != "1.0" {
			t.Fatalf("redeem = %d %v", code, out)
		}
		if code, out := promo("WELCOME50", "1.0"); code != http.StatusConflict || out["code"] != "already_redeemed" {
			t.Fatalf("again = %d %v", code, out)
		}
		if w := e.wallet(tok); w["bonus"] != 50.0 || w["available"] != 0.0 {
			t.Fatalf("wallet = %v", w)
		}
		accepts, _ := e.users.AgreementAcceptances(t0, uid)
		if acceptedVersion(accepts, bonusTermsDoc) != "1.0" {
			t.Fatalf("acceptance = %v", accepts)
		}
		if code, out := promo("LOYAL25", "1.0"); code != http.StatusConflict || out["code"] != "not_eligible" || !strings.Contains(out["error"].(string), "Silver") {
			t.Fatalf("below the tier = %d %v", code, out)
		}
		// Reaching Silver opens it.
		if _, err := e.users.AddPoints(t0, PointsEntry{UserID: uid, Points: 500, Reason: "trade", Deal: 777777}); err != nil {
			t.Fatal(err)
		}
		if code, out := promo("LOYAL25", "1.0"); code != http.StatusCreated {
			t.Fatalf("at Silver = %d %v", code, out)
		}
		_, view = e.do("GET", "/client-api/rewards", call{token: tok}, nil)
		if view["tier"].(map[string]any)["id"] != "silver" || view["terms"].(map[string]any)["accepted"] != "1.0" {
			t.Fatalf("view = %v", view)
		}

		// Off: nothing to see or take.
		e.rewards.enabled = false
		if _, out := e.do("GET", "/client-api/rewards", call{token: tok}, nil); out["enabled"] != false || out["points"] != nil {
			t.Fatalf("off = %v", out)
		}
		if code, out := promo("GOLD100", "1.0"); code != http.StatusServiceUnavailable || out["code"] != "rewards_unavailable" {
			t.Fatalf("off redeem = %d %v", code, out)
		}
	})
}

func TestMaskingAndCodes(t *testing.T) {
	for in, want := range map[string]string{"kim@example.com": "k•••@e•••.com", "a@b": "a•••@•••", "nope": "•••"} {
		if got := maskEmail(in); got != want {
			t.Errorf("maskEmail(%q) = %q, want %q", in, got, want)
		}
	}
	if initials("Kim van Tester") != "K. V. T." || initials("") != "Client" {
		t.Fatal(initials("Kim van Tester"))
	}
	code := newReferralCode()
	if n, ok := normalizeReferralCode(strings.ToLower(code)); !ok || n != code {
		t.Fatalf("code %q", code)
	}
	for _, bad := range []string{"", "abc", "AB-CD-EF", "ABCDEFGHIJKLM", "ÄBCDEFG"} {
		if _, ok := normalizeReferralCode(bad); ok {
			t.Errorf("accepted %q", bad)
		}
	}
	if !validWebsite("https://example.com/x") || validWebsite("javascript:alert(1)") || validWebsite("https://user:pw@example.com") || validWebsite("http://localhost") {
		t.Fatal("validWebsite")
	}
	if tier, at := tierOf(2499); tier.ID != "silver" || at != 1 {
		t.Fatal(tier)
	}
}
