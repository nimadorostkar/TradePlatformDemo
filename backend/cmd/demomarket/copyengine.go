package main

// The copy-trading engine, inside the demo broker so a copy happens in the
// same instant, at the same quote, as the trade it copies.
//
// A copy rule ties a follower's account to a strategy provider's account.
// When the provider opens a position (a market order or a pending order
// that fills), each active follower opens the same side of the same symbol
// with the same stop loss and take profit. The size is either fixed or the
// provider's size scaled by the two accounts' equity and the follower's
// multiplier, rounded down to the volume step. A copy that comes out below
// the minimum volume, or that the follower's free margin cannot carry, is
// skipped and reported. When the provider closes all or part of a
// position, or changes its stop loss or take profit, the followers' copies
// follow. A paused rule copies no new trades but keeps managing the copies
// it made. Copies carry the comment copy:<strategy>:<provider position>,
// which is also how they are found again after a restart.
//
// A follower may set a loss limit: once the copies the rule made have lost
// that much, closed and open together, the rule closes them and ends.
//
// The engine reports what happened (a skipped copy, a rule ended by its
// loss limit) as events the copy-trading service reads and turns into
// notifications and stored state.

import (
	"log"
	"math"
	"strconv"
	"strings"
	"time"
)

type copyRule struct {
	LinkID     int64
	StrategyID int64
	Provider   int64   // the login copied
	Follower   int64   // the login the copies are opened on
	Fixed      int64   // units per copy; 0 sizes in proportion
	Multiplier float64 // proportional sizing: × follower equity / provider equity × this
	MaxLoss    float64 // USD the copies may lose before the rule ends; 0 for no limit
	Since      int64   // unix seconds: copies opened earlier belong to an earlier rule
	Paused     bool

	realised float64 // closed copies' profit, storage and commission
}

const (
	copyEventSkipped = "skipped"
	copyEventStopped = "stopped"

	copySkipTooSmall = "too_small"
	copySkipNoMoney  = "no_money"
	copyStopMaxLoss  = "max_loss"

	maxCopyEvents = 1000
)

// copyEvent is something the engine did on its own that the follower should
// hear about.
type copyEvent struct {
	LinkID   int64
	Follower int64
	Kind     string // skipped | stopped
	Reason   string // too_small | no_money | max_loss
	Symbol   string
	Ticket   int64   // the provider's position
	Loss     float64 // for a stop: what the copies lost
	Left     int     // for a stop: copies left open because their market is closed
}

func copyComment(strategy, ticket int64) string {
	return "copy:" + strconv.FormatInt(strategy, 10) + ":" + strconv.FormatInt(ticket, 10)
}

func copyPrefix(strategy int64) string {
	return "copy:" + strconv.FormatInt(strategy, 10) + ":"
}

// owns reports whether a position on the follower's account is a copy this
// rule made.
func (r *copyRule) owns(p *position) bool {
	return strings.HasPrefix(p.Comment, copyPrefix(r.StrategyID)) && p.TimeCreate >= r.Since
}

// scaleVolume multiplies a volume and rounds it down to the volume step,
// capped at the maximum. A result below the minimum is the caller's to
// refuse.
func scaleVolume(units int64, factor float64) int64 {
	if factor <= 0 || math.IsNaN(factor) || math.IsInf(factor, 0) {
		return 0
	}
	steps := math.Floor(float64(units)*factor/volumeStep + 1e-9)
	if steps*volumeStep > volumeMax {
		return volumeMax
	}
	return int64(steps) * volumeStep
}

// book opens a position at price and records its filled order and entry
// deal. Caller holds b.mu.
func (b *demoBroker) book(a *account, ins *instrument, side int, vol int64, price, sl, tp float64, comment string, now time.Time) *position {
	ticket := b.ticket()
	p := &position{Ticket: ticket, Login: a.Login, Symbol: ins.Symbol, Action: side, TimeCreate: now.Unix(),
		PriceOpen: price, PriceSL: sl, PriceTP: tp, Volume: vol, Comment: comment}
	a.Positions[ticket] = p
	b.record(a, &order{Ticket: ticket, Login: a.Login, Symbol: ins.Symbol, Type: side, State: stateFilled,
		TimeSetup: now.Unix(), TimeDone: now.Unix(), PriceOrder: price, PriceSL: sl, PriceTP: tp,
		VolumeInitial: vol, PositionID: ticket, Comment: comment})
	b.deal(a, &deal{Order: ticket, Symbol: ins.Symbol, Action: side, Entry: 0, Price: price, Volume: vol,
		TimeMsc: now.UnixMilli(), PositionID: ticket, Comment: comment})
	return p
}

// rulesOf lists the rules copying a provider's login. Caller holds b.mu.
func (b *demoBroker) rulesOf(provider int64) []*copyRule {
	var out []*copyRule
	for _, r := range b.copyRules {
		if r.Provider == provider {
			out = append(out, r)
		}
	}
	return out
}

// copiesOf finds the rule's copies of one provider position on the
// follower's account.
func copiesOf(f *account, r *copyRule, ticket int64) []*position {
	comment := copyComment(r.StrategyID, ticket)
	var out []*position
	for _, p := range sortedPositions(f) {
		if p.Comment == comment && p.TimeCreate >= r.Since {
			out = append(out, p)
		}
	}
	return out
}

func (b *demoBroker) emit(e copyEvent) {
	if len(b.copyEvents) >= maxCopyEvents {
		b.copyEvents = b.copyEvents[1:]
	}
	b.copyEvents = append(b.copyEvents, e)
}

// mirrorOpen copies a provider's new position to the active followers.
// Caller holds b.mu.
func (b *demoBroker) mirrorOpen(a *account, p *position, ins *instrument, t Tick) {
	if b.copying || len(b.copyRules) == 0 {
		return
	}
	rules := b.rulesOf(a.Login)
	if len(rules) == 0 {
		return
	}
	b.copying = true
	defer func() { b.copying = false }()
	price := t.Ask
	if p.Action == typeSell {
		price = t.Bid
	}
	providerEquity := b.summarize(a).Equity
	now := time.Now()
	for _, r := range rules {
		if r.Paused {
			continue
		}
		f, ok := b.acct(r.Follower)
		if !ok {
			continue
		}
		skip := copyEvent{LinkID: r.LinkID, Follower: r.Follower, Kind: copyEventSkipped, Symbol: p.Symbol, Ticket: p.Ticket}
		vol := r.Fixed
		if vol == 0 && providerEquity > 0 {
			vol = scaleVolume(p.Volume, b.summarize(f).Equity/providerEquity*r.Multiplier)
		}
		if vol < volumeMin {
			skip.Reason = copySkipTooSmall
			b.emit(skip)
			continue
		}
		if b.summarize(f).MarginFree < b.marginFor(f, ins, vol, price) {
			skip.Reason = copySkipNoMoney
			b.emit(skip)
			continue
		}
		c := b.book(f, ins, p.Action, vol, price, p.PriceSL, p.PriceTP, copyComment(r.StrategyID, p.Ticket), now)
		log.Printf("broker: login %d copied position %d of login %d as %d: %s %s %.2f lots at %s", f.Login, p.Ticket, a.Login, c.Ticket, sideName(p.Action), p.Symbol, lots(vol), ftoa(price, ins.Digits))
	}
}

// mirrorModify gives the copies of a provider position its new stop loss
// and take profit. Caller holds b.mu.
func (b *demoBroker) mirrorModify(a *account, p *position) {
	if b.copying {
		return
	}
	for _, r := range b.rulesOf(a.Login) {
		f := b.accounts[r.Follower]
		if f == nil {
			continue
		}
		for _, c := range copiesOf(f, r, p.Ticket) {
			c.PriceSL, c.PriceTP = p.PriceSL, p.PriceTP
			b.dirty = true
		}
	}
}

// mirrorClose closes the copies of a provider position in the same share
// the provider is closing, at the same quote. Called by settle before the
// provider's position changes. Caller holds b.mu.
func (b *demoBroker) mirrorClose(a *account, p *position, vol int64, t Tick) {
	if b.copying || len(b.copyRules) == 0 {
		return
	}
	rules := b.rulesOf(a.Login)
	if len(rules) == 0 {
		return
	}
	b.copying = true
	defer func() { b.copying = false }()
	full := vol >= p.Volume
	for _, r := range rules {
		f := b.accounts[r.Follower]
		if f == nil {
			continue
		}
		for _, c := range copiesOf(f, r, p.Ticket) {
			part := c.Volume
			if !full {
				part = scaleVolume(c.Volume, float64(vol)/float64(p.Volume))
				if part < volumeMin {
					continue
				}
				if c.Volume-part < volumeMin {
					part = c.Volume
				}
			}
			b.settle(f, c, part, t, c.Comment)
		}
	}
}

// trackCopied adds a closed copy's result to the rule that made it.
// Caller holds b.mu.
func (b *demoBroker) trackCopied(a *account, p *position, result float64) {
	if r := b.copyRules[a.Login]; r != nil && r.owns(p) {
		r.realised = round2(r.realised + result)
	}
}

// copiedFloating is what the rule's open copies would make if closed now,
// and how many there are.
func (b *demoBroker) copiedFloating(f *account, r *copyRule) (float64, int) {
	var pl float64
	n := 0
	for _, p := range f.Positions {
		if !r.owns(p) {
			continue
		}
		n++
		if t, ok := b.quote(bySymbol[p.Symbol]); ok {
			pl += b.floatingProfit(p, t) + p.Storage + p.Commission
		}
	}
	return round2(pl), n
}

// closeCopies closes every open copy the rule made at the market. A copy
// whose market is closed stays open; the count of those comes back.
func (b *demoBroker) closeCopies(f *account, r *copyRule) (closed, left int) {
	b.copying = true
	defer func() { b.copying = false }()
	for _, p := range sortedPositions(f) {
		if !r.owns(p) {
			continue
		}
		if _, t, rc := b.market(p.Symbol); rc == "" {
			b.settle(f, p, p.Volume, t, p.Comment)
			closed++
		} else {
			left++
		}
	}
	return closed, left
}

// checkCopyLoss ends the rules whose copies lost their limit. Called by
// evaluate. Caller holds b.mu.
func (b *demoBroker) checkCopyLoss() {
	for login, r := range b.copyRules {
		if r.MaxLoss <= 0 {
			continue
		}
		f := b.accounts[login]
		if f == nil {
			continue
		}
		floating, _ := b.copiedFloating(f, r)
		loss := -(r.realised + floating)
		if loss < r.MaxLoss {
			continue
		}
		_, left := b.closeCopies(f, r)
		loss = -r.realised
		delete(b.copyRules, login)
		b.dirty = true
		b.emit(copyEvent{LinkID: r.LinkID, Follower: login, Kind: copyEventStopped, Reason: copyStopMaxLoss, Loss: round2(loss), Left: left})
		log.Printf("broker: login %d stopped copying strategy %d: copies lost %.2f (limit %.2f)", login, r.StrategyID, loss, r.MaxLoss)
	}
}

// ── What the copy-trading service calls ────────────────────────────────────

// SetCopyRule starts (or replaces) the follower's rule. What the rule's
// copies already made is read back from the follower's deals, so a rule
// restored after a restart keeps counting towards its loss limit.
func (b *demoBroker) SetCopyRule(r copyRule) {
	b.mu.Lock()
	defer b.mu.Unlock()
	rule := r
	rule.realised = 0
	if f, ok := b.acct(r.Follower); ok {
		mine := map[int64]bool{}
		prefix, since := copyPrefix(r.StrategyID), r.Since*1000
		for _, d := range f.Deals {
			if d.Action > 1 || d.TimeMsc < since {
				continue
			}
			if d.Entry == 0 && strings.HasPrefix(d.Comment, prefix) {
				mine[d.PositionID] = true
			} else if d.Entry == 1 && mine[d.PositionID] {
				rule.realised += d.Profit + d.Storage + d.Commission
			}
		}
		rule.realised = round2(rule.realised)
	}
	if b.copyRules == nil {
		b.copyRules = map[int64]*copyRule{}
	}
	b.copyRules[r.Follower] = &rule
}

// HasCopyRule reports whether the follower's rule is running.
func (b *demoBroker) HasCopyRule(follower int64) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.copyRules[follower] != nil
}

// PauseCopy pauses or resumes the follower's rule; false when there is none.
func (b *demoBroker) PauseCopy(follower int64, paused bool) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	r := b.copyRules[follower]
	if r == nil {
		return false
	}
	r.Paused = paused
	return true
}

// DropCopyRule ends the follower's rule. With closeCopies its open copies
// are closed at the market (those whose market is closed are left).
// Without, they stay open as the follower's own positions.
func (b *demoBroker) DropCopyRule(follower int64, closeCopies bool) (closed, left int) {
	b.mu.Lock()
	defer b.mu.Unlock()
	r := b.copyRules[follower]
	if r == nil {
		return 0, 0
	}
	delete(b.copyRules, follower)
	if f := b.accounts[follower]; f != nil && closeCopies {
		closed, left = b.closeCopies(f, r)
	}
	return closed, left
}

// CopyEvents hands over (and forgets) what the engine reported since the
// last call.
func (b *demoBroker) CopyEvents() []copyEvent {
	b.mu.Lock()
	defer b.mu.Unlock()
	out := b.copyEvents
	b.copyEvents = nil
	return out
}

// copyFigures is how a follower's rule is doing.
type copyFigures struct {
	Realised, Floating float64
	Open               int
}

func (b *demoBroker) CopyFigures(follower int64) (copyFigures, bool) {
	b.mu.Lock()
	defer b.mu.Unlock()
	r := b.copyRules[follower]
	f := b.accounts[follower]
	if r == nil || f == nil {
		return copyFigures{}, false
	}
	floating, n := b.copiedFloating(f, r)
	return copyFigures{Realised: r.realised, Floating: floating, Open: n}, true
}

// strategyFigures are a provider account's results since its strategy
// started, from closed trades only: the return compounds each trade's
// result over the balance it was made on, so deposits and withdrawals do
// not count as performance.
type strategyFigures struct {
	Return      float64   // percent
	MaxDrawdown float64   // percent, peak to trough of that return
	Trades      int       // closing deals
	Wins        int       // closing deals that made money
	Growth      []float64 // the return after each trade, the last 60
}

func (b *demoBroker) StrategyFigures(login int64, since time.Time) strategyFigures {
	b.mu.Lock()
	defer b.mu.Unlock()
	var out strategyFigures
	a := b.accounts[login]
	if a == nil {
		return out
	}
	// The balance before each deal, walking back from today's.
	before := make([]float64, len(a.Deals))
	bal := a.Balance
	for i := len(a.Deals) - 1; i >= 0; i-- {
		d := a.Deals[i]
		bal -= d.Profit + d.Storage + d.Commission
		before[i] = bal
	}
	from := since.UnixMilli()
	index, peak := 1.0, 1.0
	for i, d := range a.Deals {
		if d.TimeMsc < from || d.Action > 1 || d.Entry != 1 {
			continue
		}
		result := d.Profit + d.Storage + d.Commission
		if before[i] > 0 {
			index *= 1 + result/before[i]
		}
		if index < 0 {
			index = 0
		}
		out.Trades++
		if result > 0 {
			out.Wins++
		}
		peak = math.Max(peak, index)
		if peak > 0 {
			out.MaxDrawdown = math.Max(out.MaxDrawdown, (peak-index)/peak*100)
		}
		out.Growth = append(out.Growth, round2((index-1)*100))
	}
	if len(out.Growth) > 60 {
		out.Growth = out.Growth[len(out.Growth)-60:]
	}
	out.Return = round2((index - 1) * 100)
	out.MaxDrawdown = round2(out.MaxDrawdown)
	return out
}
