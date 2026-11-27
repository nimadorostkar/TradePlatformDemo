package main

// The help centre's questions and answers. The support page lists them and
// the assistant searches them, so a client gets the same answer from both.

import (
	"sort"
	"strings"
	"unicode"
)

type faqEntry struct {
	ID       string `json:"id"`
	Topic    string `json:"topic"`
	Question string `json:"question"`
	Answer   string `json:"answer"`
	Link     string `json:"link,omitempty"`
	keywords string
}

var faqTopics = []choice{
	{"getting_started", "Getting started"}, {"verification", "Verification"}, {"payments", "Deposits and withdrawals"},
	{"trading", "Trading"}, {"security", "Security"}, {"partners", "Partners and rewards"},
}

var faq = []faqEntry{
	{ID: "open-account", Topic: "getting_started", Link: "/accounts",
		Question: "How do I open a trading account?",
		Answer:   "Go to My accounts and choose Open account. Pick a live or demo account, the account type, the currency and the leverage. A demo account comes with virtual money; a live account is funded from your wallet.",
		keywords: "new account create live demo leverage type"},
	{ID: "demo-vs-live", Topic: "getting_started", Link: "/accounts",
		Question: "What is the difference between a demo and a live account?",
		Answer:   "A demo account trades the same prices with virtual money, so nothing you do there costs anything. A live account uses real money from your wallet, and its profits and losses are real.",
		keywords: "practice virtual real money difference"},
	{ID: "verification-levels", Topic: "verification", Link: "/verification",
		Question: "Why do I need to verify my account, and what does each level unlock?",
		Answer:   "We are required to know who our clients are. Completing your profile allows deposits up to 2,000 USD and withdrawals. Verifying your identity raises the limit to 20,000 USD, and verifying your address lifts deposit limits. The last level, your experience and tax details, opens the partner programme and becoming a strategy provider.",
		keywords: "kyc limit level identity address unlock why documents"},
	{ID: "verification-time", Topic: "verification", Link: "/verification",
		Question: "How long does verification take?",
		Answer:   "Most documents are checked within one working day; you get a notification when it is done. If a document is not accepted, the notification says why and you can send a new one from the Verification page.",
		keywords: "how long review pending waiting approved rejected"},
	{ID: "documents-accepted", Topic: "verification", Link: "/verification",
		Question: "Which documents can I send?",
		Answer:   "For identity: a passport, national ID card or driving licence that is still valid, plus a selfie holding it. For address: a utility bill or bank statement from the last three months in your name. Files can be JPEG, PNG or PDF up to 10 MB; the selfie must be a photo.",
		keywords: "passport id card licence selfie utility bill bank statement file format size pdf jpeg png"},
	{ID: "deposit-methods", Topic: "payments", Link: "/payments/deposit",
		Question: "How do I deposit money?",
		Answer:   "Go to Deposit, choose a method and the amount, and send it to your wallet or straight to a live account. Card payments arrive at once; bank wires arrive when our team confirms them. Your verification level sets how much you can deposit.",
		keywords: "deposit fund add money card wire bank top up"},
	{ID: "withdrawal-time", Topic: "payments", Link: "/payments/withdrawal",
		Question: "How do withdrawals work and how long do they take?",
		Answer:   "Withdrawals go back to the methods you deposited with first, then to a bank account in your name. The money is held as soon as you ask, reviewed, and then paid out; you can follow each stage on the Wallet page. Most are paid within one working day of approval.",
		keywords: "withdraw cash out payout how long pending held return to source bank"},
	{ID: "withdrawal-held", Topic: "payments", Link: "/security",
		Question: "Why are my withdrawals paused?",
		Answer:   "After you change your password, email, phone, two-step verification or bank account, withdrawals pause for a short time. This protects you if someone else got into your account. The Withdrawal page shows when they resume.",
		keywords: "paused blocked hold withdrawals disabled cannot withdraw security change"},
	{ID: "transfer", Topic: "payments", Link: "/payments/transfer",
		Question: "Can I move money between my accounts?",
		Answer:   "Yes. Transfer moves money between your wallet and your live accounts, or between two live accounts, and it is instant. Money on a demo account cannot be moved.",
		keywords: "transfer move internal between accounts wallet"},
	{ID: "margin-call", Topic: "trading",
		Question: "What are margin, margin level and stop-out?",
		Answer:   "Margin is the money set aside to keep your positions open. Margin level is your equity divided by that margin. If it falls to the stop-out level, positions are closed automatically, starting with the one losing most, to stop the losses growing.",
		keywords: "margin level stop out call equity free margin closed automatically liquidation"},
	{ID: "platforms", Topic: "trading", Link: "/trading",
		Question: "Where do I trade?",
		Answer:   "Open the trading terminal from Trading or from any account card. The terminal runs in your browser; your accounts, balances and history are shared with this portal.",
		keywords: "terminal platform mt5 trade open where web"},
	{ID: "two-step", Topic: "security", Link: "/security",
		Question: "How do I protect my account?",
		Answer:   "Turn on two-step verification with an authenticator app or a passkey under Security, use a password you do not use anywhere else, and sign out devices you no longer use. We will never ask for your password or codes.",
		keywords: "security mfa 2fa authenticator passkey password protect hacked phishing"},
	{ID: "lost-authenticator", Topic: "security", Link: "/security",
		Question: "I lost my phone with the authenticator app. What now?",
		Answer:   "Sign in with one of your recovery codes, then set up the authenticator again under Security. If you have no recovery codes left, open a support request: we will check your identity before resetting it.",
		keywords: "lost phone authenticator recovery codes locked out reset"},
	{ID: "partner-programme", Topic: "partners", Link: "/partnership",
		Question: "How does the partner programme work?",
		Answer:   "Once fully verified you can apply on the Partnership page. When approved you get a referral link; clients who register through it are linked to you, and you earn a rebate for each lot they trade, paid into your wallet.",
		keywords: "partner ib introducing broker referral affiliate rebate commission link"},
	{ID: "rewards", Topic: "partners", Link: "/rewards",
		Question: "How do I earn reward points?",
		Answer:   "You earn points for each lot traded on your live accounts. Points raise your tier, and some promotions add bonus credit. Bonus credit is kept apart from your own money and follows the promotion's terms.",
		keywords: "points loyalty tier bonus promotion promo code"},
}

// searchFAQ: the entries that best match a question, best first.
func searchFAQ(query string, limit int) []faqEntry {
	words := faqWords(query)
	if len(words) == 0 {
		return nil
	}
	type scored struct {
		e     faqEntry
		score int
	}
	var hits []scored
	for _, e := range faq {
		text := " " + strings.Join(faqWordsList(e.Question+" "+e.keywords), " ") + " "
		body := " " + strings.Join(faqWordsList(e.Answer), " ") + " "
		score := 0
		for w := range words {
			if strings.Contains(text, " "+w) {
				score += 3
			} else if strings.Contains(body, " "+w) {
				score++
			}
		}
		if score > 0 {
			hits = append(hits, scored{e, score})
		}
	}
	sort.SliceStable(hits, func(i, j int) bool { return hits[i].score > hits[j].score })
	out := make([]faqEntry, 0, min(limit, len(hits)))
	for _, h := range hits[:min(limit, len(hits))] {
		out = append(out, h.e)
	}
	return out
}

var faqStopWords = map[string]bool{
	"the": true, "and": true, "how": true, "what": true, "why": true, "can": true, "do": true, "does": true, "my": true,
	"is": true, "are": true, "to": true, "a": true, "an": true, "of": true, "in": true, "on": true, "for": true, "it": true,
	"i": true, "me": true, "you": true, "your": true, "with": true, "when": true, "where": true, "be": true,
}

func faqWordsList(s string) []string {
	return strings.FieldsFunc(strings.ToLower(s), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
}

func faqWords(s string) map[string]bool {
	out := map[string]bool{}
	for _, w := range faqWordsList(s) {
		if len(w) > 1 && !faqStopWords[w] {
			out[w] = true
		}
	}
	return out
}
