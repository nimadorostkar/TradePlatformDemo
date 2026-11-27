package main

// Monthly account statements: the wallet and each live account, with the
// balance at both ends of the month and every movement in between. The
// wallet comes from the ledger; a trading account from its deals on the
// trading server. Served as JSON (for the page), CSV and printable HTML.

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"html/template"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type statementLine struct {
	Date        time.Time `json:"date"`
	Reference   string    `json:"reference"`
	Description string    `json:"description"`
	Amount      float64   `json:"amount"`
}

type statementSection struct {
	Kind    string          `json:"kind"` // wallet | account
	Login   string          `json:"login,omitempty"`
	Title   string          `json:"title"`
	Opening float64         `json:"opening"`
	Closing float64         `json:"closing"`
	Credits float64         `json:"credits"`
	Debits  float64         `json:"debits"`
	Lines   []statementLine `json:"lines"`
}

type statement struct {
	Period    string             `json:"period"`
	Label     string             `json:"label"`
	From      time.Time          `json:"from"`
	To        time.Time          `json:"to"`
	Generated time.Time          `json:"generatedAt"`
	Currency  string             `json:"currency"`
	Client    map[string]any     `json:"client"`
	Sections  []statementSection `json:"sections"`
	Brand     string             `json:"-"`
}

var periodPattern = regexp.MustCompile(`^\d{4}-(0[1-9]|1[0-2])$`)

func monthStart(t time.Time) time.Time {
	t = t.UTC()
	return time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, time.UTC)
}

// statementPeriods: every month since the client signed up, newest first,
// at most two years.
func statementPeriods(created, now time.Time) []map[string]string {
	out := []map[string]string{}
	first := monthStart(created)
	for m := monthStart(now); !m.Before(first) && len(out) < 24; m = m.AddDate(0, -1, 0) {
		out = append(out, map[string]string{"period": m.Format("2006-01"), "label": m.Format("January 2006")})
	}
	return out
}

func (k *kycService) mountStatements(mux *http.ServeMux) {
	authed := func(h func(http.ResponseWriter, *http.Request, *User)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if u, ok := k.c.auth(w, r); ok {
				h(w, r, u)
			}
		}
	}
	mux.HandleFunc("GET /client-api/statements", authed(func(w http.ResponseWriter, r *http.Request, u *User) {
		k.write(w, http.StatusOK, map[string]any{"periods": statementPeriods(u.CreatedAt, k.now())})
	}))
	mux.HandleFunc("GET /client-api/statements/{period}", authed(k.statement))
}

var opInComment = regexp.MustCompile(`\bop:(\d+)(:[a-z:]+)?`)

func dealDescription(d deal) string {
	if d.Action == 2 {
		c := strings.TrimSpace(opInComment.ReplaceAllStringFunc(d.Comment, func(m string) string {
			id, _ := strconv.ParseInt(opInComment.FindStringSubmatch(m)[1], 10, 64)
			return "(" + opRef(id) + ")"
		}))
		if c == "" {
			return "Balance adjustment"
		}
		return c
	}
	return fmt.Sprintf("Closed %s %s %.2f lots, position #%d", sideName(d.Action), d.Symbol, lots(d.Volume), d.PositionID)
}

func (k *kycService) buildStatement(r *http.Request, u *User, period string) (*statement, error) {
	from, err := time.Parse("2006-01", period)
	if err != nil || !periodPattern.MatchString(period) {
		return nil, errNotFound
	}
	now := k.now()
	if from.After(monthStart(now)) || from.Before(monthStart(u.CreatedAt).AddDate(-1, 0, 0)) {
		return nil, errNotFound
	}
	to := from.AddDate(0, 1, 0)
	ctx := r.Context()
	st := &statement{
		Period: period, Label: from.Format("January 2006"), From: from, To: to, Generated: now.UTC(), Currency: "USD", Brand: k.brand(),
		Client: map[string]any{"id": u.ID, "name": u.Name, "email": u.Email, "address": u.Address, "city": u.City, "postalCode": u.PostalCode, "country": u.Country},
	}

	// The wallet: each operation's net movement on the wallet and its hold.
	opening, entries, err := k.users.LedgerStatement(ctx, u.ID, "USD", from, to)
	if err != nil {
		return nil, err
	}
	wallet := statementSection{Kind: "wallet", Title: "Wallet", Opening: major(opening), Lines: []statementLine{}}
	net, first, order := map[int64]int64{}, map[int64]time.Time{}, []int64{}
	for _, e := range entries {
		if _, seen := first[e.OpID]; !seen {
			first[e.OpID] = e.Created
			order = append(order, e.OpID)
		}
		net[e.OpID] += e.Amount
	}
	closing := opening
	for _, id := range order {
		if net[id] == 0 {
			continue
		}
		desc := "Wallet movement"
		if op, ok := k.users.OpByID(ctx, id); ok {
			desc = opTitle(op)
		}
		amt := major(net[id])
		wallet.Lines = append(wallet.Lines, statementLine{Date: first[id], Reference: opRef(id), Description: desc, Amount: amt})
		closing += net[id]
		if amt > 0 {
			wallet.Credits += amt
		} else {
			wallet.Debits += -amt
		}
	}
	wallet.Closing = major(closing)
	st.Sections = append(st.Sections, wallet)

	// Each live account, from its deals.
	accounts, err := k.users.Accounts(ctx, u.ID)
	if err != nil {
		return nil, err
	}
	for _, a := range accounts {
		if a.Kind != accountKindReal || k.c.broker == nil {
			continue
		}
		opened, closed, deals, ok := k.c.broker.StatementDeals(a.Login, from, to)
		if !ok {
			continue
		}
		title := fmt.Sprintf("Account #%d", a.Login)
		if t, ok := accountTypeByID(a.TypeID); ok {
			title += " · " + t.Platform + " " + t.Title
		}
		sec := statementSection{Kind: "account", Login: strconv.FormatInt(a.Login, 10), Title: title, Opening: opened, Closing: closed, Lines: []statementLine{}}
		for _, d := range deals {
			amt := round2(d.Profit + d.Storage + d.Commission)
			if amt == 0 {
				continue
			}
			sec.Lines = append(sec.Lines, statementLine{Date: time.UnixMilli(d.TimeMsc).UTC(), Reference: "#" + strconv.FormatInt(d.Ticket, 10), Description: dealDescription(d), Amount: amt})
			if amt > 0 {
				sec.Credits = round2(sec.Credits + amt)
			} else {
				sec.Debits = round2(sec.Debits - amt)
			}
		}
		st.Sections = append(st.Sections, sec)
	}
	return st, nil
}

func (k *kycService) statement(w http.ResponseWriter, r *http.Request, u *User) {
	st, err := k.buildStatement(r, u, r.PathValue("period"))
	if err != nil {
		k.fail(w, err, "statement")
		return
	}
	name := "statement-" + st.Period
	format := r.URL.Query().Get("format")
	switch format {
	case "csv":
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Content-Disposition", `attachment; filename="`+name+`.csv"`)
		w.Header().Set("Cache-Control", "private, no-store")
		_, _ = w.Write(statementCSV(st))
	case "html":
		var buf bytes.Buffer
		if err := statementPage.Execute(&buf, st); err != nil {
			k.fail(w, err, "statement")
			return
		}
		h := w.Header()
		h.Set("Content-Type", "text/html; charset=utf-8")
		h.Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'")
		h.Set("Cache-Control", "private, no-store")
		h.Set("X-Content-Type-Options", "nosniff")
		_, _ = w.Write(buf.Bytes())
	default:
		// The summary on the Documents page: shown, not downloaded.
		k.write(w, http.StatusOK, st)
		return
	}
	k.c.audit(r, u.ID, "statement_downloaded", map[string]any{"period": st.Period, "format": format})
}

// cell keeps a text cell from being read as a formula by a spreadsheet.
func cell(s string) string {
	if s != "" && strings.ContainsRune("=+-@\t\r", rune(s[0])) {
		return "'" + s
	}
	return s
}

func statementCSV(st *statement) []byte {
	var buf bytes.Buffer
	w := csv.NewWriter(&buf)
	_ = w.Write([]string{"Section", "Date", "Reference", "Description", "Amount (" + st.Currency + ")"})
	day := func(t time.Time) string { return t.UTC().Format("2006-01-02") }
	for _, s := range st.Sections {
		_ = w.Write([]string{cell(s.Title), day(st.From), "", "Opening balance", strconv.FormatFloat(s.Opening, 'f', 2, 64)})
		for _, l := range s.Lines {
			_ = w.Write([]string{cell(s.Title), l.Date.UTC().Format("2006-01-02 15:04:05"), cell(l.Reference), cell(l.Description), strconv.FormatFloat(l.Amount, 'f', 2, 64)})
		}
		_ = w.Write([]string{cell(s.Title), day(st.To.Add(-time.Second)), "", "Closing balance", strconv.FormatFloat(s.Closing, 'f', 2, 64)})
	}
	w.Flush()
	return buf.Bytes()
}

var statementPage = template.Must(template.New("statement").Funcs(template.FuncMap{
	"money": func(v float64) string { return formatAmount(v) },
	"when":  func(t time.Time) string { return t.UTC().Format("02 Jan 2006 15:04") },
	"day":   func(t time.Time) string { return t.UTC().Format("02 Jan 2006") },
	"last":  func(t time.Time) string { return t.Add(-time.Second).UTC().Format("02 Jan 2006") },
}).Parse(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>{{.Brand}} statement {{.Label}}</title>
<style>
body{font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#111;margin:32px auto;max-width:860px;padding:0 16px}
h1{font-size:22px;margin:0}h2{font-size:15px;margin:28px 0 6px}
.muted{color:#666}.head{display:flex;justify-content:space-between;gap:24px;border-bottom:2px solid #111;padding-bottom:12px}
table{width:100%;border-collapse:collapse;margin-top:6px}th,td{padding:5px 6px;border-bottom:1px solid #ddd;text-align:left;vertical-align:top}
th{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#555}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
tr.total td{font-weight:600;border-bottom:none}.note{margin-top:32px;font-size:11px;color:#666}
@media print{body{margin:0}@page{margin:16mm}}
</style></head><body>
<div class="head"><div><h1>{{.Brand}}</h1><div class="muted">Account statement · {{.Label}}</div></div>
<div><strong>{{index .Client "name"}}</strong><br>Client {{index .Client "id"}} · {{index .Client "email"}}<br>
{{with index .Client "address"}}{{.}}<br>{{end}}{{index .Client "postalCode"}} {{index .Client "city"}} {{index .Client "country"}}</div></div>
<p class="muted">Period {{day .From}} – {{last .To}} (UTC) · amounts in {{.Currency}} · generated {{when .Generated}} UTC</p>
{{range .Sections}}<h2>{{.Title}}</h2>
<table><thead><tr><th>Date</th><th>Reference</th><th>Description</th><th class="n">Amount</th></tr></thead><tbody>
<tr><td>{{day $.From}}</td><td></td><td>Opening balance</td><td class="n">{{money .Opening}}</td></tr>
{{range .Lines}}<tr><td>{{when .Date}}</td><td>{{.Reference}}</td><td>{{.Description}}</td><td class="n">{{money .Amount}}</td></tr>
{{else}}<tr><td colspan="4" class="muted">No movements this month.</td></tr>{{end}}
<tr class="total"><td>{{last $.To}}</td><td></td><td>Closing balance</td><td class="n">{{money .Closing}}</td></tr>
</tbody></table>
<div class="muted">Money in {{money .Credits}} · money out {{money .Debits}}</div>
{{end}}
<p class="note">This statement is produced from the records of a demonstration platform. Keep it for your own records. If anything in it looks wrong, contact support and quote the reference.</p>
</body></html>`))

// formatAmount: 1234.5 → "1,234.50", with a minus sign for money out.
func formatAmount(v float64) string {
	s := strconv.FormatFloat(v, 'f', 2, 64)
	neg := strings.HasPrefix(s, "-")
	s = strings.TrimPrefix(s, "-")
	whole, frac, _ := strings.Cut(s, ".")
	var b strings.Builder
	for i, c := range whole {
		if i > 0 && (len(whole)-i)%3 == 0 {
			b.WriteByte(',')
		}
		b.WriteRune(c)
	}
	out := b.String() + "." + frac
	if neg {
		return "−" + out
	}
	return out
}
