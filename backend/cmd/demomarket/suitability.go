package main

// The full verification level: the economic profile, the appropriateness
// questionnaire and the CRS/FATCA tax self-certification. It is decided
// at once: a client whose answers suggest leveraged trading may not suit
// them is told so and may go on only after acknowledging the warning, as
// the rules for appropriateness tests allow.

import (
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"
)

type choice struct {
	Value string `json:"value"`
	Label string `json:"label"`
}

type profileField struct {
	ID      string   `json:"id"`
	Label   string   `json:"label"`
	Choices []choice `json:"choices"`
}

type knowledgeQuestion struct {
	ID      string   `json:"id"`
	Text    string   `json:"text"`
	Choices []choice `json:"choices"`
	correct string
}

var moneyBands = []choice{
	{"under_25k", "Under 25,000"}, {"25k_100k", "25,000 – 100,000"}, {"100k_250k", "100,000 – 250,000"}, {"over_250k", "Over 250,000"},
}

var economicProfile = []profileField{
	{"employment", "Employment status", []choice{
		{"employed", "Employed"}, {"self_employed", "Self-employed"}, {"retired", "Retired"}, {"student", "Student"}, {"not_employed", "Not employed"},
	}},
	{"annualIncome", "Annual income (USD)", moneyBands},
	{"netWorth", "Net worth, not counting your home (USD)", moneyBands},
	{"sourceOfFunds", "Where the money you will trade with comes from", []choice{
		{"salary", "Salary or pension"}, {"savings", "Savings"}, {"business", "Business income"},
		{"investments", "Investments"}, {"inheritance", "Inheritance or gift"}, {"other", "Other"},
	}},
	{"expectedDeposit", "How much you expect to deposit in a year (USD)", []choice{
		{"under_5k", "Under 5,000"}, {"5k_25k", "5,000 – 25,000"}, {"25k_100k", "25,000 – 100,000"}, {"over_100k", "Over 100,000"},
	}},
	{"experience", "How long you have traded leveraged products (CFDs, forex, futures)", []choice{
		{"none", "Never"}, {"under_1y", "Less than a year"}, {"1_3y", "1 to 3 years"}, {"over_3y", "More than 3 years"},
	}},
	{"tradeCount", "Leveraged trades you made in the past 12 months", []choice{
		{"none", "None"}, {"1_10", "1 to 10"}, {"11_50", "11 to 50"}, {"over_50", "More than 50"},
	}},
}

var knowledgeQuestions = []knowledgeQuestion{
	{ID: "leverage", Text: "With leverage of 1:100, a price move of 1% against your position costs about how much of the margin it uses?",
		Choices: []choice{{"1", "1%"}, {"10", "10%"}, {"100", "All of it"}}, correct: "100"},
	{ID: "stopOut", Text: "What happens when your margin level falls to the stop-out level?",
		Choices: []choice{{"nothing", "Nothing, until you act"}, {"closed", "Positions are closed automatically"}, {"topup", "The broker adds money to your account"}}, correct: "closed"},
	{ID: "loss", Text: "Can a leveraged position lose more than the margin set aside for it?",
		Choices: []choice{{"no", "No, never"}, {"yes", "Yes"}}, correct: "yes"},
}

var noTINReasons = []choice{
	{"not_issued", "My country of tax residence does not issue tax numbers"},
	{"not_required", "My country does not require the number to be disclosed"},
	{"pending", "I have applied for a number and do not have it yet"},
}

const riskWarning = "Based on your answers, trading leveraged products may not be appropriate for you. " +
	"Leveraged trading carries a high risk of losing money quickly, and you may lose all the money you deposit."

func suitabilityForm() map[string]any {
	return map[string]any{
		"profile": economicProfile, "questions": knowledgeQuestions, "noTinReasons": noTINReasons, "riskWarning": riskWarning,
	}
}

func validChoice(list []choice, v string) bool {
	for _, c := range list {
		if c.Value == v {
			return true
		}
	}
	return false
}

var (
	tinPattern   = regexp.MustCompile(`^[A-Za-z0-9 ./-]{4,30}$`)
	usTINPattern = regexp.MustCompile(`^\d{3}-?\d{2}-?\d{4}$`)
)

// scoreKnowledge: how many questions were answered right, and whether the
// product looks appropriate (all right, or two right with some experience).
func scoreKnowledge(answers map[string]string, experience string) (int, bool) {
	score := 0
	for _, q := range knowledgeQuestions {
		if answers[q.ID] == q.correct {
			score++
		}
	}
	return score, score == len(knowledgeQuestions) || (score >= 2 && experience != "none")
}

func (k *kycService) submitSuitability(w http.ResponseWriter, r *http.Request, u *User) {
	var req struct {
		Profile      map[string]string `json:"profile"`
		Answers      map[string]string `json:"answers"`
		TaxResidence string            `json:"taxResidence"`
		TIN          string            `json:"tin"`
		NoTINReason  string            `json:"noTinReason"`
		USPerson     bool              `json:"usPerson"`
		Declaration  bool              `json:"declaration"`
		AcceptRisk   bool              `json:"acceptRisk"`
	}
	if !decode(w, r, &req) {
		return
	}
	if u.KYCStatus != kycVerified || u.AddressStatus != kycVerified {
		k.fail(w, refuse(http.StatusConflict, "address_first", "Verify your identity and address first."), "suitability")
		return
	}
	data := map[string]any{}
	for _, f := range economicProfile {
		v := strings.TrimSpace(req.Profile[f.ID])
		if !validChoice(f.Choices, v) {
			k.fail(w, fmt.Errorf("%w: answer “%s”", errInvalidInput, f.Label), "suitability")
			return
		}
		data[f.ID] = v
	}
	for _, q := range knowledgeQuestions {
		if !validChoice(q.Choices, req.Answers[q.ID]) {
			k.fail(w, fmt.Errorf("%w: answer every question", errInvalidInput), "suitability")
			return
		}
	}
	country := strings.ToUpper(strings.TrimSpace(req.TaxResidence))
	tin := strings.TrimSpace(req.TIN)
	switch {
	case !countryPattern.MatchString(country):
		k.fail(w, fmt.Errorf("%w: choose your country of tax residence", errInvalidInput), "suitability")
		return
	case req.USPerson && !usTINPattern.MatchString(tin):
		k.fail(w, fmt.Errorf("%w: a US person gives their 9-digit SSN or ITIN", errInvalidInput), "suitability")
		return
	case tin != "" && !tinPattern.MatchString(tin):
		k.fail(w, fmt.Errorf("%w: tax identification number", errInvalidInput), "suitability")
		return
	case tin == "" && !validChoice(noTINReasons, req.NoTINReason):
		k.fail(w, fmt.Errorf("%w: give your tax identification number or say why there is none", errInvalidInput), "suitability")
		return
	case !req.Declaration:
		k.fail(w, fmt.Errorf("%w: confirm the tax declaration", errInvalidInput), "suitability")
		return
	}
	score, appropriate := scoreKnowledge(req.Answers, data["experience"].(string))
	if !appropriate && !req.AcceptRisk {
		k.fail(w, &apiError{status: http.StatusConflict, code: "risk_ack_required", msg: riskWarning,
			extra: map[string]any{"appropriate": false, "score": score}}, "suitability")
		return
	}
	data["score"], data["appropriate"], data["riskAcknowledged"] = score, appropriate, !appropriate
	data["taxResidence"], data["usPerson"] = country, req.USPerson
	if tin != "" {
		sealed, err := k.tinKey.seal("tax-tin", []byte(tin))
		if err != nil {
			k.fail(w, err, "suitability")
			return
		}
		digits := strings.Map(func(r rune) rune {
			if r == ' ' || r == '-' || r == '.' || r == '/' {
				return -1
			}
			return r
		}, tin)
		data["tinSealed"], data["tinLast4"] = sealed, digits[max(0, len(digits)-4):]
	} else {
		data["noTinReason"] = req.NoTINReason
	}
	now := k.now()
	k.submitted(w, r, u, KYCReview{
		UserID: u.ID, Step: stepSuitability, Status: reviewApproved, Data: data, DecidedAt: &now, DecidedBy: "automatic",
	}, "suitability_submitted", map[string]any{"appropriate": appropriate, "at": now.UTC().Format(time.RFC3339)})
}
