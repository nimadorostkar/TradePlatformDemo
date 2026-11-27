package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/anthropics/anthropic-sdk-go/v2/option"
)

// fakeClaude stands in for the Messages API. Asked a question, it calls
// get_account_summary; given the tool's result, it answers with that
// result quoted back (and a card number, to check the answer is masked).
type fakeClaude struct {
	mu       sync.Mutex
	requests []map[string]any
	headers  []http.Header
}

func newFakeClaude(t *testing.T) (*fakeClaude, *httptest.Server) {
	f := &fakeClaude{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Errorf("fake claude: %v", err)
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		f.mu.Lock()
		f.requests = append(f.requests, body)
		f.headers = append(f.headers, r.Header.Clone())
		n := len(f.requests)
		f.mu.Unlock()

		msgs := body["messages"].([]any)
		result := toolResultText(msgs[len(msgs)-1].(map[string]any))
		var content []map[string]any
		stop := "end_turn"
		if result == "" {
			content = []map[string]any{{"type": "tool_use", "id": fmt.Sprintf("toolu_%d", n), "name": "get_account_summary", "input": map[string]any{}}}
			stop = "tool_use"
		} else {
			content = []map[string]any{{"type": "text", "text": "From your account: " + result + " The card 4111 1111 1111 1111 is on file. See /wallet."}}
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"id": fmt.Sprintf("msg_%d", n), "type": "message", "role": "assistant", "model": body["model"],
			"content": content, "stop_reason": stop, "stop_sequence": nil,
			"usage": map[string]any{"input_tokens": 10, "output_tokens": 5},
		})
	}))
	return f, srv
}

// toolResultText is the text of the tool results in a message, if any.
func toolResultText(msg map[string]any) string {
	blocks, _ := msg["content"].([]any)
	var out []string
	for _, b := range blocks {
		block := b.(map[string]any)
		if block["type"] != "tool_result" {
			continue
		}
		switch c := block["content"].(type) {
		case string:
			out = append(out, c)
		case []any:
			for _, part := range c {
				if text, ok := part.(map[string]any)["text"].(string); ok {
					out = append(out, text)
				}
			}
		}
	}
	return strings.Join(out, " ")
}

func TestAssistant(t *testing.T) {
	eachStore(t, func(t *testing.T, e *secEnv) {
		e.admin()
		uid, tok := e.newClient("chat@example.com")
		_, otherTok := e.newClient("chat-other@example.com")
		_, mine := e.do("POST", "/client-api/accounts/open", call{token: tok}, map[string]any{"typeId": 57, "kind": "demo"})
		_, theirs := e.do("POST", "/client-api/accounts/open", call{token: otherTok}, map[string]any{"typeId": 57, "kind": "demo"})
		myLogin, theirLogin := mine["login"].(string), theirs["login"].(string)

		// Off until a key is set.
		if _, cfg := e.do("GET", "/client-api/support", call{token: tok}, nil); cfg["assistant"] != false {
			t.Fatalf("assistant on without a key: %v", cfg)
		}
		if code, out := e.do("POST", "/client-api/support/assistant/messages", call{token: tok}, map[string]any{"message": "hi"}); code != http.StatusServiceUnavailable || out["code"] != "assistant_unavailable" {
			t.Fatalf("unconfigured = %d %v", code, out)
		}

		fake, srv := newFakeClaude(t)
		defer srv.Close()
		e.support.assistant.configure("test-key", "", option.WithBaseURL(srv.URL))
		if _, st := e.do("GET", "/client-api/support/assistant", call{token: tok}, nil); st["available"] != true || st["conversation"] != nil {
			t.Fatalf("state = %v", st)
		}

		code, out := e.do("POST", "/client-api/support/assistant/messages", call{token: tok},
			map[string]any{"message": "What is my balance? I paid with 4111 1111 1111 1111."})
		if code != http.StatusOK {
			t.Fatalf("ask = %d %v", code, out)
		}
		msgs := out["conversation"].(map[string]any)["messages"].([]any)
		question, reply := msgs[0].(map[string]any)["body"].(string), msgs[1].(map[string]any)["body"].(string)
		if len(msgs) != 2 || strings.Contains(question, "4111 1111") || !strings.Contains(question, "•••• 1111") {
			t.Fatalf("stored question = %v", msgs)
		}
		// The tool read this client's account and no one else's; the card
		// number in the answer was masked.
		if !strings.Contains(reply, myLogin) || strings.Contains(reply, theirLogin) || strings.Contains(reply, "4111 1111") {
			t.Fatalf("reply = %q (mine %s, theirs %s)", reply, myLogin, theirLogin)
		}

		// What went to the API: the model, the read-only tools, an opaque
		// user id, the refusal fallback, and the masked question.
		if len(fake.requests) != 2 {
			t.Fatalf("%d requests", len(fake.requests))
		}
		first, header := fake.requests[0], fake.headers[0]
		tools := map[string]bool{}
		for _, tool := range first["tools"].([]any) {
			tools[tool.(map[string]any)["name"].(string)] = true
		}
		meta, _ := first["metadata"].(map[string]any)
		sent, _ := json.Marshal(first["messages"])
		switch {
		case first["model"] != defaultAssistantModel:
			t.Fatalf("model = %v", first["model"])
		case len(tools) != 4 || !tools["get_account_summary"] || !tools["get_recent_payments"] || !tools["get_verification_status"] || !tools["search_help_centre"]:
			t.Fatalf("tools = %v", tools)
		case meta == nil || meta["user_id"] == "" || strings.Contains(fmt.Sprint(meta["user_id"]), "chat@"):
			t.Fatalf("metadata = %v", first["metadata"])
		case first["fallbacks"] != "default" || !strings.Contains(header.Get("Anthropic-Beta"), "server-side-fallback-2026-07-01"):
			t.Fatalf("fallbacks = %v, beta %q", first["fallbacks"], header.Get("Anthropic-Beta"))
		case header.Get("Authorization") != "Bearer test-key":
			t.Fatal("api key not sent")
		case strings.Contains(string(sent), "4111 1111"):
			t.Fatalf("unmasked card sent: %s", sent)
		}
		if result := toolResultText(lastMessage(fake.requests[1])); !strings.Contains(result, myLogin) || strings.Contains(result, theirLogin) {
			t.Fatalf("tool result = %s", result)
		}

		// The next question carries the conversation as text.
		if code, out := e.do("POST", "/client-api/support/assistant/messages", call{token: tok}, map[string]any{"message": "Thanks"}); code != http.StatusOK {
			t.Fatalf("second = %d %v", code, out)
		}
		third := fake.requests[2]["messages"].([]any)
		if len(third) != 3 || third[1].(map[string]any)["role"] != "assistant" {
			t.Fatalf("history = %v", third)
		}
		if _, st := e.do("GET", "/client-api/support/assistant", call{token: otherTok}, nil); st["conversation"] != nil {
			t.Fatal("another client saw the conversation")
		}

		// Talk to a person: a support request with the transcript.
		code, ticket := e.do("POST", "/client-api/support/assistant/handoff", call{token: tok}, map[string]any{"category": "payments", "note": "Please check"})
		if code != http.StatusCreated || ticket["source"] != "chat" || ticket["category"] != "payments" {
			t.Fatalf("handoff = %d %v", code, ticket)
		}
		_, shown := e.do("GET", fmt.Sprintf("/client-api/support/tickets/%v", ticket["id"]), call{token: tok}, nil)
		body := shown["messages"].([]any)[0].(map[string]any)["body"].(string)
		if !strings.Contains(body, "Client: What is my balance?") || !strings.Contains(body, "Assistant: From your account") || !strings.Contains(body, "Client's note: Please check") {
			t.Fatalf("transcript = %q", body)
		}
		if _, st := e.do("GET", "/client-api/support/assistant", call{token: tok}, nil); st["conversation"] != nil {
			t.Fatal("conversation still open after the handoff")
		}
		if code, out := e.do("POST", "/client-api/support/assistant/handoff", call{token: tok}, map[string]any{}); code != http.StatusConflict || out["code"] != "no_conversation" {
			t.Fatalf("second handoff = %d %v", code, out)
		}

		// A conversation holds so many questions; New starts over.
		if code, _ := e.do("POST", "/client-api/support/assistant/messages", call{token: tok}, map[string]any{"message": "Hello again"}); code != http.StatusOK {
			t.Fatal("new conversation")
		}
		conv, err := e.users.OpenConversation(t0, uid)
		if err != nil {
			t.Fatal(err)
		}
		filler := make([]ChatMessage, 0, 2*(maxAssistantTurns-1))
		for i := 1; i < maxAssistantTurns; i++ {
			filler = append(filler, ChatMessage{Role: chatRoleUser, Body: "q"}, ChatMessage{Role: chatRoleAssistant, Body: "a"})
		}
		if _, err := e.users.AddChatMessages(t0, conv.ID, filler); err != nil {
			t.Fatal(err)
		}
		if code, out := e.do("POST", "/client-api/support/assistant/messages", call{token: tok}, map[string]any{"message": "One more"}); code != http.StatusConflict || out["code"] != "conversation_full" {
			t.Fatalf("full = %d %v", code, out)
		}
		if code, _ := e.do("POST", "/client-api/support/assistant/new", call{token: tok}, nil); code != http.StatusOK {
			t.Fatal("new")
		}
		if _, st := e.do("GET", "/client-api/support/assistant", call{token: tok}, nil); st["conversation"] != nil {
			t.Fatal("conversation still open after New")
		}
		if _, err := e.users.AddChatMessages(t0, conv.ID, filler[:1]); err != errStateChanged {
			t.Fatalf("an ended conversation took a message: %v", err)
		}
	})
}

func lastMessage(req map[string]any) map[string]any {
	msgs := req["messages"].([]any)
	return msgs[len(msgs)-1].(map[string]any)
}

func TestAssistantAdmit(t *testing.T) {
	a := newAssistant(nil)
	for i := 0; i < assistantPerHour; i++ {
		done, err := a.admit(1)
		if err != nil {
			t.Fatalf("message %d refused: %v", i, err)
		}
		done()
	}
	_, err := a.admit(1)
	if ae, ok := err.(*apiError); !ok || ae.code != "assistant_rate_limited" || ae.status != http.StatusTooManyRequests {
		t.Fatalf("over the hourly limit: %v", err)
	}
	done, err := a.admit(2)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := a.admit(2); err == nil || err.(*apiError).code != "assistant_busy" {
		t.Fatalf("second message while answering: %v", err)
	}
	done()
	if _, err := a.admit(2); err != nil {
		t.Fatalf("after the answer: %v", err)
	}
}

func TestTranscript(t *testing.T) {
	msgs := []ChatMessage{{Role: chatRoleUser, Body: "Hi"}, {Role: chatRoleAssistant, Body: "Hello"}}
	if got := transcript(msgs, ""); !strings.Contains(got, "Client: Hi\n\nAssistant: Hello") {
		t.Fatalf("transcript = %q", got)
	}
	long := []ChatMessage{}
	for i := 0; i < 40; i++ {
		long = append(long, ChatMessage{Role: chatRoleUser, Body: strings.Repeat("x", 300)})
	}
	long = append(long, ChatMessage{Role: chatRoleAssistant, Body: "the last answer"})
	got := transcript(long, "note")
	if n := len([]rune(got)); n > maxTicketBody || !strings.Contains(got, "(earlier messages left out)") || !strings.Contains(got, "the last answer") {
		t.Fatalf("long transcript: %d runes", n)
	}
}
