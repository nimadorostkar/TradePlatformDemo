package main

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

func TestMaskSensitive(t *testing.T) {
	for _, c := range []struct{ in, want string }{
		{"my card 4111 1111 1111 1111 was charged", "my card •••• 1111 was charged"},
		{"card 4111-1111-1111-1111", "card •••• 1111"},
		{"not a card 4111 1111 1111 1112", "not a card 4111 1111 1111 1112"}, // fails Luhn
		{"IBAN GB82 WEST 1234 5698 7654 32 please", "IBAN GB82 •••• 5432 please"},
		{"iban gb82west12345698765432", "iban GB82 •••• 5432"},
		{"ab12 this is a sentence about money", "ab12 this is a sentence about money"},
		{"call me on +44 20 7946 0958", "call me on +44 20 7946 0958"},
		{"order 12345678 and ticket T-000001", "order 12345678 and ticket T-000001"},
	} {
		if got := maskSensitive(c.in); got != c.want {
			t.Errorf("maskSensitive(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}

func TestSearchFAQ(t *testing.T) {
	hits := searchFAQ("why are my withdrawals paused?", 3)
	if len(hits) == 0 || hits[0].ID != "withdrawal-held" {
		t.Fatalf("hits = %+v", hits)
	}
	if hits := searchFAQ("the and how", 3); len(hits) != 0 {
		t.Fatalf("stop words only matched %+v", hits)
	}
}

func TestSupportTickets(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		e.admin()
		_, tok := e.newClient("help@example.com")
		_, otherTok := e.newClient("help-other@example.com")
		file := e.uploaded(tok, docSupport, pdfFile)
		strangers := e.uploaded(otherTok, docSupport, pdfFile)
		kycDoc := e.uploaded(tok, docProofOfAddress, pdfFile)

		code, cfg := e.do("GET", "/client-api/support", call{token: tok}, nil)
		if code != http.StatusOK || len(cfg["faq"].([]any)) == 0 || len(cfg["categories"].([]any)) == 0 {
			t.Fatalf("support config = %d %v", code, cfg)
		}

		open := func(body map[string]any) (int, map[string]any) {
			base := map[string]any{"subject": "Deposit missing", "category": "payments", "message": "I paid with 4111 1111 1111 1111 yesterday."}
			for k, v := range body {
				base[k] = v
			}
			return e.do("POST", "/client-api/support/tickets", call{token: tok}, base)
		}
		for _, bad := range []struct {
			body map[string]any
			code string
		}{
			{map[string]any{"subject": ""}, "invalid_input"},
			{map[string]any{"category": "nonsense"}, "invalid_input"},
			{map[string]any{"message": strings.Repeat("x", maxTicketBody+1)}, "invalid_input"},
			{map[string]any{"attachments": []float64{strangers}}, "attachment_invalid"},
			{map[string]any{"attachments": []float64{kycDoc}}, "attachment_invalid"},
		} {
			if code, out := open(bad.body); code != http.StatusBadRequest || out["code"] != bad.code {
				t.Fatalf("open %v = %d %v, want %s", bad.body, code, out, bad.code)
			}
		}
		code, ticket := open(map[string]any{"attachments": []float64{file}, "priority": "high"})
		if code != http.StatusCreated || ticket["status"] != ticketOpen || ticket["reference"] != ticketReference(int64(ticket["id"].(float64))) {
			t.Fatalf("open = %d %v", code, ticket)
		}
		path := fmt.Sprintf("/client-api/support/tickets/%v", ticket["id"])

		// The card number is masked before it is stored; the file is attached.
		code, shown := e.do("GET", path, call{token: tok}, nil)
		msgs := shown["messages"].([]any)
		first := msgs[0].(map[string]any)
		if code != http.StatusOK || !strings.Contains(first["body"].(string), "•••• 1111") || strings.Contains(first["body"].(string), "4111 1111") ||
			len(first["attachments"].([]any)) != 1 {
			t.Fatalf("show = %d %v", code, shown)
		}
		if code, _ := e.do("GET", path, call{token: otherTok}, nil); code != http.StatusNotFound {
			t.Fatal("another client read the ticket")
		}
		if list := e.list("GET", "/client-api/support/tickets", call{token: tok}); len(list) != 1 {
			t.Fatalf("list = %v", list)
		}
		// Support attachments stay out of the verification documents.
		for _, d := range e.list("GET", "/client-api/kyc/documents", call{token: tok}) {
			if d["kind"] == docSupport {
				t.Fatal("a support attachment was listed as a verification document")
			}
		}

		// Staff reply: the client is notified and the ticket is answered.
		admin := fmt.Sprintf("/admin/support/tickets/%v", ticket["id"])
		if code, _ := e.do("POST", admin+"/reply", call{token: tok}, map[string]any{"body": "x"}); code != http.StatusNotFound {
			t.Fatal("a client replied as staff")
		}
		code, staff := e.do("POST", admin+"/reply", call{token: adminTestToken}, map[string]any{"body": "Please send the receipt.", "name": "Ana", "awaitingClient": true})
		if code != http.StatusOK || staff["ticket"].(map[string]any)["status"] != ticketAwaitingClient {
			t.Fatalf("staff reply = %d %v", code, staff)
		}
		_, notes := e.do("GET", "/client-api/notifications?category=support", call{token: tok}, nil)
		if items := notes["items"].([]any); len(items) != 1 || items[0].(map[string]any)["link"] != fmt.Sprintf("/support?ticket=%v", ticket["id"]) {
			t.Fatalf("support notifications = %v", notes)
		}

		// Rating waits for the close; a closed ticket takes no replies.
		if code, out := e.do("POST", path+"/rating", call{token: tok}, map[string]any{"rating": 5}); code != http.StatusConflict || out["code"] != "ticket_open" {
			t.Fatalf("early rating = %d %v", code, out)
		}
		code, shown = e.do("POST", path+"/messages", call{token: tok}, map[string]any{"body": "Here it is."})
		if code != http.StatusOK || shown["ticket"].(map[string]any)["status"] != ticketOpen || len(shown["messages"].([]any)) != 3 {
			t.Fatalf("client reply = %d %v", code, shown)
		}
		if code, _ := e.do("POST", path+"/close", call{token: tok}, nil); code != http.StatusOK {
			t.Fatal("close")
		}
		if code, out := e.do("POST", path+"/messages", call{token: tok}, map[string]any{"body": "One more thing"}); code != http.StatusConflict || out["code"] != "ticket_closed" {
			t.Fatalf("reply after close = %d %v", code, out)
		}
		if code, _ := e.do("POST", path+"/rating", call{token: tok}, map[string]any{"rating": 9}); code != http.StatusBadRequest {
			t.Fatal("a rating of 9 was taken")
		}
		code, rated := e.do("POST", path+"/rating", call{token: tok}, map[string]any{"rating": 4, "comment": "Quick, thanks"})
		if code != http.StatusOK || rated["ticket"].(map[string]any)["rating"] != float64(4) {
			t.Fatalf("rating = %d %v", code, rated)
		}
		if code, out := e.do("POST", path+"/rating", call{token: tok}, map[string]any{"rating": 1}); code != http.StatusConflict || out["code"] != "already_rated" {
			t.Fatalf("second rating = %d %v", code, out)
		}
		if list := e.list("GET", "/admin/support/tickets?status=closed", call{token: adminTestToken}); len(list) != 1 {
			t.Fatalf("staff list = %v", list)
		}

		// A client can keep only so many requests open.
		for i := 0; i < maxOpenTickets; i++ {
			if code, out := open(nil); code != http.StatusCreated {
				t.Fatalf("open %d = %d %v", i, code, out)
			}
		}
		if code, out := open(nil); code != http.StatusConflict || out["code"] != "too_many_open" {
			t.Fatalf("over the limit = %d %v", code, out)
		}
	})
}

func TestNotificationPreferences(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		e.admin()
		id, tok := e.newClient("prefs@example.com")
		code, prefs := e.do("GET", "/client-api/notifications/preferences", call{token: tok}, nil)
		byID := map[string]map[string]any{}
		for _, c := range prefs["categories"].([]any) {
			byID[c.(map[string]any)["id"].(string)] = c.(map[string]any)
		}
		if code != http.StatusOK || byID["security"]["locked"] != true || byID["marketing"]["inApp"] != false || byID["support"]["inApp"] != true {
			t.Fatalf("defaults = %d %v", code, prefs)
		}
		for _, bad := range []map[string]any{
			{"security": map[string]any{"inApp": false, "email": true}},
			{"nonsense": map[string]any{"inApp": true}},
		} {
			if code, _ := e.do("PUT", "/client-api/notifications/preferences", call{token: tok}, map[string]any{"preferences": bad}); code != http.StatusBadRequest {
				t.Fatalf("accepted %v", bad)
			}
		}
		code, prefs = e.do("PUT", "/client-api/notifications/preferences", call{token: tok}, map[string]any{"preferences": map[string]any{
			"support": map[string]any{"inApp": false, "email": false}, "marketing": map[string]any{"inApp": true, "email": false},
		}})
		if code != http.StatusOK {
			t.Fatalf("set = %d %v", code, prefs)
		}

		// A category turned off is not kept; security always is.
		u, _ := e.users.UserByID(t0, id)
		e.sec.notify(t0, u, "support", "Reply", "…", "/support")
		e.sec.notify(t0, u, "security", "New sign-in", "…", "/security")
		e.sec.notify(t0, u, "marketing", "Offer", "…", "/")
		_, list := e.do("GET", "/client-api/notifications", call{token: tok}, nil)
		got := map[string]bool{}
		for _, n := range list["items"].([]any) {
			got[n.(map[string]any)["category"].(string)] = true
		}
		if got["support"] || !got["security"] || !got["marketing"] {
			t.Fatalf("kept %v", got)
		}

		// Filters and pages.
		_, only := e.do("GET", "/client-api/notifications?category=marketing", call{token: tok}, nil)
		if items := only["items"].([]any); len(items) != 1 || items[0].(map[string]any)["category"] != "marketing" {
			t.Fatalf("filtered = %v", only)
		}
		if code, _ := e.do("GET", "/client-api/notifications?category=nonsense", call{token: tok}, nil); code != http.StatusBadRequest {
			t.Fatal("an unknown category was accepted")
		}
		_, page := e.do("GET", "/client-api/notifications?limit=1", call{token: tok}, nil)
		if page["more"] != true || len(page["items"].([]any)) != 1 {
			t.Fatalf("page = %v", page)
		}
		next := page["items"].([]any)[0].(map[string]any)["id"]
		_, rest := e.do("GET", fmt.Sprintf("/client-api/notifications?before=%v", next), call{token: tok}, nil)
		for _, n := range rest["items"].([]any) {
			if n.(map[string]any)["id"].(float64) >= next.(float64) {
				t.Fatalf("page two repeats %v", n)
			}
		}
		unread := page["unread"].(float64)
		if code, _ := e.do("POST", "/client-api/notifications/read", call{token: tok}, map[string]any{"ids": []any{next}}); code != http.StatusOK {
			t.Fatal("mark read")
		}
		_, after := e.do("GET", "/client-api/notifications?unread=1", call{token: tok}, nil)
		if after["unread"].(float64) != unread-1 || len(after["items"].([]any)) != int(unread-1) {
			t.Fatalf("after reading one: %v (was %v unread)", after, unread)
		}
	})
}
