package main

// Versioned agreements. Each client's acceptance is kept per version, so
// publishing a new version asks everyone again and the record shows what
// each client agreed to and when. The texts in legal/ are templates, to be
// replaced with the firm's own legal text before going live.

import (
	"embed"
	"net/http"
	"strings"
)

//go:embed legal/*.txt
var legalTexts embed.FS

type agreement struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Version   string `json:"version"`
	Effective string `json:"effective"`
	Required  bool   `json:"required"`
	Summary   string `json:"summary"`
}

var agreements = []agreement{
	{"client_agreement", "Client Agreement", "1.0", "2026-11-01", true,
		"The terms of your relationship with us: your accounts, orders, fees, and how either side can end it."},
	{"risk_disclosure", "Risk Disclosure", "1.0", "2026-11-01", true,
		"What can go wrong when trading leveraged products, and how much you can lose."},
	{"privacy_policy", "Privacy Policy", "1.0", "2026-11-01", true,
		"The personal data we keep, why, for how long, and your rights over it."},
	{"bonus_terms", "Bonus and Promotion Terms", "1.0", "2026-11-01", false,
		"The conditions that apply when you take part in a bonus, promotion or rewards programme."},
}

func agreementByID(id string) (agreement, bool) {
	for _, a := range agreements {
		if a.ID == id {
			return a, true
		}
	}
	return agreement{}, false
}

func (k *kycService) brand() string {
	if k.c.sec != nil && k.c.sec.brand != "" {
		return k.c.sec.brand
	}
	return "XFIV"
}

func (k *kycService) agreementText(a agreement) (string, error) {
	raw, err := legalTexts.ReadFile("legal/" + a.ID + ".txt")
	if err != nil {
		return "", err
	}
	return strings.ReplaceAll(string(raw), "{{brand}}", k.brand()), nil
}

func (k *kycService) mountAgreements(mux *http.ServeMux) {
	authed := func(h func(http.ResponseWriter, *http.Request, *User)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if u, ok := k.c.auth(w, r); ok {
				h(w, r, u)
			}
		}
	}
	mux.HandleFunc("GET /client-api/agreements", authed(k.listAgreements))
	mux.HandleFunc("GET /client-api/agreements/{id}", authed(func(w http.ResponseWriter, r *http.Request, u *User) {
		a, ok := agreementByID(r.PathValue("id"))
		if !ok {
			k.fail(w, errNotFound, "agreement")
			return
		}
		text, err := k.agreementText(a)
		if err != nil {
			k.fail(w, err, "agreement")
			return
		}
		k.write(w, http.StatusOK, map[string]any{"agreement": a, "text": text, "template": true})
	}))
	mux.HandleFunc("POST /client-api/agreements/{id}/accept", authed(func(w http.ResponseWriter, r *http.Request, u *User) {
		a, ok := agreementByID(r.PathValue("id"))
		if !ok {
			k.fail(w, errNotFound, "accept")
			return
		}
		var req struct {
			Version string `json:"version"`
		}
		if !decode(w, r, &req) {
			return
		}
		if req.Version != a.Version {
			k.fail(w, &apiError{status: http.StatusConflict, code: "version_changed",
				msg: "A newer version was published. Read it before accepting.", extra: map[string]any{"version": a.Version}}, "accept")
			return
		}
		added, err := k.users.AcceptAgreement(r.Context(), AgreementAcceptance{UserID: u.ID, Doc: a.ID, Version: a.Version, IP: clientIP(r)})
		if err != nil {
			k.fail(w, err, "accept")
			return
		}
		if added {
			k.c.audit(r, u.ID, "agreement_accepted", map[string]any{"agreement": a.ID, "version": a.Version})
		}
		k.listAgreements(w, r, u)
	}))
}

// listAgreements: every agreement with the version the client accepted.
func (k *kycService) listAgreements(w http.ResponseWriter, r *http.Request, u *User) {
	accepted, err := k.users.AgreementAcceptances(r.Context(), u.ID)
	if err != nil {
		k.fail(w, err, "agreements")
		return
	}
	latest := map[string]AgreementAcceptance{}
	for _, a := range accepted {
		if cur, ok := latest[a.Doc]; !ok || a.Accepted.After(cur.Accepted) {
			latest[a.Doc] = a
		}
	}
	out := make([]map[string]any, 0, len(agreements))
	for _, a := range agreements {
		row := map[string]any{"id": a.ID, "title": a.Title, "version": a.Version, "effective": a.Effective,
			"required": a.Required, "summary": a.Summary, "accepted": nil, "upToDate": false}
		if acc, ok := latest[a.ID]; ok {
			row["accepted"] = map[string]any{"version": acc.Version, "acceptedAt": acc.Accepted}
			row["upToDate"] = acc.Version == a.Version
		}
		out = append(out, row)
	}
	k.write(w, http.StatusOK, out)
}
