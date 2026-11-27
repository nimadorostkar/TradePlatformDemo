package main

// Sentences the server builds with values in them (notifications, the
// titles of money operations and wallet entries, the points history) keep
// their English template beside the English text, so the client area can
// show them in the client's language: it looks the template up in its
// dictionary (frontend/src/client-area/i18n/*/messages.ts) and fills in the
// values. The English text is still what is stored, emailed and sent as
// before; old rows without a template keep showing their English text.
//
// A value is plain text the client shows as it is (an amount, a symbol, an
// account number, a name, a message someone wrote), or a phrase of its own
// that the client translates before filling it in: a tier name, "wallet",
// "account {login}", a duration such as "{n} hours". In JSON such a value
// is {"template": "...", "vars": {...}}, and a plain value is a string.

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

type phrase struct {
	Template string         `json:"template"`
	Vars     map[string]any `json:"vars,omitempty"` // string or phrase
}

// say makes a phrase from its template and name, value pairs. A value is a
// string, a whole number or a phrase; anything else is written with
// fmt.Sprint. Values the template does not use are left out, so one call
// can serve several wordings.
func say(template string, pairs ...any) phrase {
	p := phrase{Template: template}
	for i := 0; i+1 < len(pairs); i += 2 {
		name, _ := pairs[i].(string)
		if !strings.Contains(template, "{"+name+"}") {
			continue // a value this wording does not use
		}
		if p.Vars == nil {
			p.Vars = make(map[string]any, len(pairs)/2)
		}
		switch v := pairs[i+1].(type) {
		case string, phrase:
			p.Vars[name] = v
		case int:
			p.Vars[name] = strconv.Itoa(v)
		case int64:
			p.Vars[name] = strconv.FormatInt(v, 10)
		default:
			p.Vars[name] = fmt.Sprint(v)
		}
	}
	return p
}

var phrasePlaceholder = regexp.MustCompile(`\{(\w+)\}`)

// String is the English text: the template with its values filled in. A
// placeholder without a value stays as it is, as in the client.
func (p phrase) String() string {
	return phrasePlaceholder.ReplaceAllStringFunc(p.Template, func(m string) string {
		v, ok := p.Vars[m[1:len(m)-1]]
		if !ok {
			return m
		}
		switch v := v.(type) {
		case string:
			return v
		case phrase:
			return v.String()
		}
		return fmt.Sprint(v)
	})
}

// mergeVars puts the values of several phrases in one map, as a
// notification's title and body share one. The phrases must not give one
// name two different values.
func mergeVars(phrases ...phrase) map[string]any {
	var out map[string]any
	for _, p := range phrases {
		for k, v := range p.Vars {
			if out == nil {
				out = make(map[string]any, len(p.Vars))
			}
			out[k] = v
		}
	}
	return out
}

// templateFields are the DTO fields of a phrase stored as text, template
// and values: "<name>Template" and "vars", left out when there is no
// template (an old row, or text the client shows as it is).
func templateFields(m map[string]any, name, template string, vars map[string]any) {
	if template == "" {
		return
	}
	m[name+"Template"] = template
	if len(vars) > 0 {
		m["vars"] = vars
	}
}
