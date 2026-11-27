package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestRequestIDs(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("/client-api/ok", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"fine":true}`))
	})
	mux.HandleFunc("/client-api/bad", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(`{"error":"amount must be positive","code":"amount"}`))
	})
	mux.HandleFunc("/client-api/bare", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
	})
	mux.HandleFunc("/api/symbol/list", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusTeapot)
	})
	h := withRequestIDs(mux)

	serve := func(path, sentID string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodGet, path, nil)
		if sentID != "" {
			r.Header.Set(requestIDHeader, sentID)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}

	ok := serve("/client-api/ok", "")
	if ok.Code != 200 || ok.Body.String() != `{"fine":true}` || len(ok.Header().Get(requestIDHeader)) != 16 {
		t.Fatalf("success: %d %q id=%q", ok.Code, ok.Body.String(), ok.Header().Get(requestIDHeader))
	}

	bad := serve("/client-api/bad", "attacker-chosen")
	id := bad.Header().Get(requestIDHeader)
	if id == "attacker-chosen" || len(id) != 16 {
		t.Fatalf("a client-sent request ID was echoed: %q", id)
	}
	var body map[string]string
	if err := json.Unmarshal(bad.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if bad.Code != 400 || body["error"] != "amount must be positive" || body["code"] != "amount" || body["correlationId"] != id {
		t.Fatalf("error body = %d %v (id %s)", bad.Code, body, id)
	}

	bare := serve("/client-api/bare", "")
	body = nil
	_ = json.Unmarshal(bare.Body.Bytes(), &body)
	if bare.Code != 401 || body["correlationId"] != bare.Header().Get(requestIDHeader) {
		t.Fatalf("empty error body: %d %q", bare.Code, bare.Body.String())
	}

	mt5 := serve("/api/symbol/list", "")
	if mt5.Code != http.StatusTeapot || mt5.Header().Get(requestIDHeader) != "" {
		t.Fatalf("MT5 emulation route was wrapped: %d %q", mt5.Code, mt5.Header().Get(requestIDHeader))
	}
}
