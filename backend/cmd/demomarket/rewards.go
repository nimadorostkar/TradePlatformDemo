package main

// Rewards: loyalty points for every lot traded on a live account
// (REWARDS_POINTS_PER_LOT, 10 by default), a tier by lifetime points, and
// promotion codes that credit a bonus to the client's separate bonus
// balance under the Bonus and Promotion Terms, at the version the client
// accepted. REWARDS_ENABLED=false turns rewards off; the partner programme
// keeps running.
//
// One job reads the trading server's closing deals in ticket order and
// books both the points and the partner rebates each deal earns, then pays
// partners what they are owed. Its place in the deal stream is stored, and
// it starts from the deals made after its first run.

import (
	"context"
	"fmt"
	"log"
	"math"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

const (
	rewardsInterval  = 30 * time.Second
	rewardsBatch     = 500
	bonusTermsDoc    = "bonus_terms"
	maxPromoCodeLen  = 32
	maxPointsHistory = 100
)

type rewardTier struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Min  int64  `json:"min"` // lifetime points
}

var rewardTiers = []rewardTier{
	{"bronze", "Bronze", 0},
	{"silver", "Silver", 500},
	{"gold", "Gold", 2500},
	{"platinum", "Platinum", 10000},
}

// tierOf is the tier a lifetime points total reaches, and its place in the
// list.
func tierOf(points int64) (rewardTier, int) {
	at := 0
	for i, t := range rewardTiers {
		if points >= t.Min {
			at = i
		}
	}
	return rewardTiers[at], at
}

func tierRank(id string) int {
	for i, t := range rewardTiers {
		if t.ID == id {
			return i
		}
	}
	return 0
}

type promotion struct {
	Code         string
	Title        string
	Description  string
	Bonus        int64  // minor units, to the bonus balance
	MinTier      string // "" for everyone
	NeedsDeposit bool
}

var promotions = []promotion{
	{"WELCOME50", "Welcome bonus", "50 USD bonus credit once you have made your first deposit.", 5000, "", true},
	{"LOYAL25", "Silver loyalty bonus", "25 USD bonus credit for clients at Silver tier or above.", 2500, "silver", false},
	{"GOLD100", "Gold loyalty bonus", "100 USD bonus credit for clients at Gold tier or above.", 10000, "gold", false},
}

func promotionByCode(code string) (promotion, bool) {
	code = strings.ToUpper(strings.TrimSpace(code))
	for _, p := range promotions {
		if p.Code == code {
			return p, true
		}
	}
	return promotion{}, false
}

type rewardsService struct {
	c            *clientArea
	users        UserStore
	broker       *demoBroker
	partners     *partnerService
	write        func(w http.ResponseWriter, status int, v any)
	enabled      bool
	pointsPerLot float64
}

func newRewards(c *clientArea, partners *partnerService) (*rewardsService, error) {
	s := &rewardsService{c: c, users: c.users, broker: c.broker, partners: partners, write: c.write, enabled: true, pointsPerLot: 10}
	if v := strings.TrimSpace(os.Getenv("REWARDS_ENABLED")); v != "" {
		on, err := strconv.ParseBool(v)
		if err != nil {
			return nil, fmt.Errorf("REWARDS_ENABLED must be true or false, got %q", v)
		}
		s.enabled = on
	}
	if v := strings.TrimSpace(os.Getenv("REWARDS_POINTS_PER_LOT")); v != "" {
		f, err := strconv.ParseFloat(v, 64)
		if err != nil || f < 0 || f > 10000 {
			return nil, fmt.Errorf("REWARDS_POINTS_PER_LOT must be 0–10000, got %q", v)
		}
		s.pointsPerLot = f
	}
	return s, nil
}

func (s *rewardsService) fail(w http.ResponseWriter, err error, what string) {
	s.partners.fail(w, err, what)
}

// ── The job ─────────────────────────────────────────────────────────────────

func (s *rewardsService) run(ctx context.Context) {
	t := time.NewTicker(rewardsInterval)
	defer t.Stop()
	for {
		if err := s.sweep(ctx); err != nil {
			log.Printf("rewards: %v", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

// sweep books every closing deal since the last one it read, then pays
// partners what they are owed.
func (s *rewardsService) sweep(ctx context.Context) error {
	cursor, ok, err := s.users.RewardCursor(ctx)
	if err != nil {
		return err
	}
	last := s.broker.LastTicket()
	if !ok || cursor > last {
		// The first run, or a trading server that started its tickets over:
		// count from here on.
		if ok {
			log.Printf("rewards: deal tickets restarted (%d after %d); reading from %d", last, cursor, last)
		}
		return s.users.SetRewardCursor(ctx, last)
	}
	for {
		deals := s.broker.ClosingDealsAfter(cursor, rewardsBatch)
		for _, d := range deals {
			if err := s.book(ctx, d); err != nil {
				// Keep what was booked; this deal is tried again next time.
				_ = s.users.SetRewardCursor(ctx, cursor)
				return fmt.Errorf("deal %d: %w", d.Ticket, err)
			}
			cursor = d.Ticket
		}
		if len(deals) > 0 {
			if err := s.users.SetRewardCursor(ctx, cursor); err != nil {
				return err
			}
		}
		if len(deals) < rewardsBatch {
			break
		}
	}
	s.partners.payOwed(ctx)
	return nil
}

// book gives the points and the partner rebate one closing deal earned.
// Each is unique per deal, so a deal booked twice counts once.
func (s *rewardsService) book(ctx context.Context, d deal) error {
	acc, ok := s.users.AccountByLogin(ctx, d.Login)
	if !ok || acc.Kind != accountKindReal {
		return nil
	}
	if s.enabled {
		if points := int64(math.Round(lots(d.Volume) * s.pointsPerLot)); points > 0 {
			before, err := s.users.PointsTotal(ctx, acc.UserID)
			if err != nil {
				return err
			}
			detail := say("{symbol} {lots} lot on account {login}", "symbol", d.Symbol, "lots", strconv.FormatFloat(lots(d.Volume), 'f', -1, 64), "login", d.Login)
			added, err := s.users.AddPoints(ctx, PointsEntry{UserID: acc.UserID, Points: points, Reason: "trade", Deal: d.Ticket,
				Detail: detail.String(), DetailTemplate: detail.Template, Vars: detail.Vars})
			if err != nil {
				return err
			}
			if was, now := tierOfID(before), tierOfID(before+points); added && now.ID != was.ID {
				if u, ok := s.users.UserByID(ctx, acc.UserID); ok && s.c.sec != nil {
					s.c.sec.notifyPhrase(ctx, u, "rewards", say("You reached {tier} tier", "tier", say(now.Name)),
						say("You have {points} lifetime points. See what your tier unlocks on the Rewards page.", "points", before+points), "/rewards")
				}
			}
		}
	}
	return s.partners.rebate(ctx, acc, d)
}

func tierOfID(points int64) rewardTier {
	t, _ := tierOf(points)
	return t
}

// ── Client routes ───────────────────────────────────────────────────────────

func (s *rewardsService) mount(mux *http.ServeMux) {
	authed := func(h func(http.ResponseWriter, *http.Request, *User)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if u, ok := s.c.auth(w, r); ok {
				h(w, r, u)
			}
		}
	}
	mux.HandleFunc("GET /client-api/rewards", authed(s.show))
	mux.HandleFunc("POST /client-api/rewards/promotions", authed(s.redeem))
}

func acceptedVersion(list []AgreementAcceptance, doc string) string {
	v := ""
	for _, a := range list {
		if a.Doc == doc {
			v = a.Version // oldest first: the last is the latest
		}
	}
	return v
}

// eligibility says whether the client may take a promotion, and why not.
func (s *rewardsService) eligibility(ctx context.Context, u *User, p promotion, points int64) (bool, phrase, error) {
	if p.MinTier != "" {
		if _, at := tierOf(points); at < tierRank(p.MinTier) {
			return false, say("Reach {tier} tier to take this.", "tier", say(rewardTiers[tierRank(p.MinTier)].Name)), nil
		}
	}
	if p.NeedsDeposit {
		deposited, err := s.users.DepositedTotal(ctx, u.ID)
		if err != nil {
			return false, phrase{}, err
		}
		if deposited <= 0 {
			return false, say("Make your first deposit to take this."), nil
		}
	}
	return true, phrase{}, nil
}

func (s *rewardsService) show(w http.ResponseWriter, r *http.Request, u *User) {
	if !s.enabled {
		s.write(w, http.StatusOK, map[string]any{"enabled": false})
		return
	}
	ctx := r.Context()
	points, err := s.users.PointsTotal(ctx, u.ID)
	if err != nil {
		s.fail(w, err, "rewards")
		return
	}
	history, err := s.users.PointsHistory(ctx, u.ID, maxPointsHistory)
	if err != nil {
		s.fail(w, err, "rewards")
		return
	}
	taken, err := s.users.Redemptions(ctx, u.ID)
	if err != nil {
		s.fail(w, err, "rewards")
		return
	}
	accepts, err := s.users.AgreementAcceptances(ctx, u.ID)
	if err != nil {
		s.fail(w, err, "rewards")
		return
	}
	tier, at := tierOf(points)
	var next any
	if at+1 < len(rewardTiers) {
		n := rewardTiers[at+1]
		next = map[string]any{"id": n.ID, "name": n.Name, "min": n.Min, "remaining": n.Min - points}
	}
	rows := make([]map[string]any, 0, len(history))
	for _, e := range history {
		row := map[string]any{"id": e.ID, "points": e.Points, "reason": e.Reason, "detail": e.Detail, "deal": e.Deal, "createdAt": e.Created}
		templateFields(row, "detail", e.DetailTemplate, e.Vars)
		rows = append(rows, row)
	}
	byCode := map[string]PromoRedemption{}
	for _, t := range taken {
		byCode[t.Code] = t
	}
	promos := make([]map[string]any, 0, len(promotions))
	for _, p := range promotions {
		row := map[string]any{"code": p.Code, "title": p.Title, "description": p.Description, "bonus": major(p.Bonus), "minTier": p.MinTier, "needsDeposit": p.NeedsDeposit}
		if t, ok := byCode[p.Code]; ok {
			row["redeemed"], row["redeemedAt"], row["termsVersion"], row["reference"] = true, t.Created, t.TermsVersion, opRef(t.OpID)
		} else {
			ok, why, err := s.eligibility(ctx, u, p, points)
			if err != nil {
				s.fail(w, err, "rewards")
				return
			}
			row["redeemed"], row["eligible"], row["reason"] = false, ok, why.String()
			templateFields(row, "reason", why.Template, why.Vars)
		}
		promos = append(promos, row)
	}
	terms, _ := agreementByID(bonusTermsDoc)
	s.write(w, http.StatusOK, map[string]any{
		"enabled": true, "pointsPerLot": s.pointsPerLot, "points": points,
		"tier": tier, "next": next, "tiers": rewardTiers, "history": rows, "promotions": promos,
		"terms": map[string]any{"id": terms.ID, "title": terms.Title, "version": terms.Version, "accepted": acceptedVersion(accepts, bonusTermsDoc)},
	})
}

// redeem takes a promotion: the client must accept the Bonus and Promotion
// Terms at their current version, which is recorded with the redemption.
// The bonus is one ledger operation keyed by the code, so a repeated
// request credits it once.
func (s *rewardsService) redeem(w http.ResponseWriter, r *http.Request, u *User) {
	if !s.enabled {
		s.fail(w, refuse(http.StatusServiceUnavailable, "rewards_unavailable", "Rewards are not available right now."), "redeem")
		return
	}
	var req struct {
		Code         string `json:"code"`
		TermsVersion string `json:"termsVersion"`
	}
	if !decode(w, r, &req) {
		return
	}
	ctx := r.Context()
	p, ok := promotionByCode(req.Code)
	if !ok || len(req.Code) > maxPromoCodeLen {
		s.fail(w, refuse(http.StatusNotFound, "unknown_code", "That code is not valid. Check it and try again."), "redeem")
		return
	}
	terms, _ := agreementByID(bonusTermsDoc)
	switch strings.TrimSpace(req.TermsVersion) {
	case "":
		s.fail(w, refuse(http.StatusBadRequest, "terms_required", "Accept the Bonus and Promotion Terms to take a promotion."), "redeem")
		return
	case terms.Version:
	default:
		e := refuse(http.StatusConflict, "terms_changed", "The Bonus and Promotion Terms have changed. Read the current version and accept it to continue.")
		e.extra = map[string]any{"currentVersion": terms.Version}
		s.fail(w, e, "redeem")
		return
	}
	taken, err := s.users.Redemptions(ctx, u.ID)
	if err != nil {
		s.fail(w, err, "redeem")
		return
	}
	for _, t := range taken {
		if t.Code == p.Code {
			s.fail(w, refuse(http.StatusConflict, "already_redeemed", "You have already taken this promotion."), "redeem")
			return
		}
	}
	points, err := s.users.PointsTotal(ctx, u.ID)
	if err != nil {
		s.fail(w, err, "redeem")
		return
	}
	eligible, why, err := s.eligibility(ctx, u, p, points)
	if err != nil {
		s.fail(w, err, "redeem")
		return
	}
	if !eligible {
		s.fail(w, refuse(http.StatusConflict, "not_eligible", why.String()), "redeem")
		return
	}
	if _, err := s.users.AcceptAgreement(ctx, AgreementAcceptance{UserID: u.ID, Doc: bonusTermsDoc, Version: terms.Version, IP: clientIP(r)}); err != nil {
		s.fail(w, err, "redeem")
		return
	}
	op, fresh, err := s.users.CreateOp(ctx, MoneyOp{UserID: u.ID, Key: "promo:" + p.Code, Kind: "bonus", Status: opApplied, Amount: p.Bonus, Currency: "USD",
		Method: "promotion", Source: ledgerPromotions, Target: ledgerBonus, Detail: map[string]any{"promo": p.Code, "termsVersion": terms.Version}},
		move(ledgerPromotions, ledgerBonus, p.Bonus))
	if err != nil {
		s.fail(w, err, "redeem")
		return
	}
	if _, err := s.users.AddRedemption(ctx, PromoRedemption{UserID: u.ID, Code: p.Code, TermsVersion: terms.Version, OpID: op.ID, Amount: p.Bonus}); err != nil {
		s.fail(w, err, "redeem")
		return
	}
	if fresh {
		s.c.audit(r, u.ID, "promotion_taken", map[string]any{"code": p.Code, "termsVersion": terms.Version})
		if s.c.sec != nil {
			s.c.sec.notifyPhrase(ctx, u, "rewards", say("{promotion} added", "promotion", say(p.Title)),
				say("{amount} USD bonus credit was added to your bonus balance ({reference}), under the Bonus and Promotion Terms version {version}.",
					"amount", money(p.Bonus), "reference", opRef(op.ID), "version", terms.Version), "/wallet")
		}
	}
	s.write(w, http.StatusCreated, map[string]any{
		"code": p.Code, "bonus": major(p.Bonus), "termsVersion": terms.Version, "reference": opRef(op.ID), "redeemedAt": op.Created,
	})
}
