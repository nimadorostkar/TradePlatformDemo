package main

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"log"
	"net/http"
	"strings"
)

// Correlation IDs for the client and admin APIs.
//
// Every answer carries X-Request-Id, and every error body (status >= 400)
// carries the same value as "correlationId", so a client can quote the
// reference shown under an error message and support can find the request in
// the log. The ID is always minted here: a value a client sends is never
// echoed back, so the log cannot be polluted with chosen strings.

const requestIDHeader = "X-Request-Id"

func newRequestID() string {
	var b [8]byte
	_, _ = rand.Read(b[:])
	return hex.EncodeToString(b[:])
}

// withRequestIDs wraps the API routes; MT5 emulation traffic passes untouched.
func withRequestIDs(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/client-api/") && !strings.HasPrefix(r.URL.Path, "/admin/") {
			next.ServeHTTP(w, r)
			return
		}
		id := newRequestID()
		w.Header().Set(requestIDHeader, id)
		rw := &correlatedWriter{ResponseWriter: w, id: id}
		next.ServeHTTP(rw, r)
		rw.finish()
		if rw.status >= 500 {
			log.Printf("api: %s %s → %d (ref %s)", r.Method, r.URL.Path, rw.status, id)
		}
	})
}

// correlatedWriter passes successful answers straight through and holds an
// error body back until the handler returns, to add the correlation ID.
type correlatedWriter struct {
	http.ResponseWriter
	id     string
	status int
	held   bytes.Buffer
}

func (w *correlatedWriter) WriteHeader(code int) {
	if w.status != 0 {
		return
	}
	w.status = code
	if code < 400 {
		w.ResponseWriter.WriteHeader(code)
	}
}

func (w *correlatedWriter) Write(b []byte) (int, error) {
	if w.status == 0 {
		w.WriteHeader(http.StatusOK)
	}
	if w.status >= 400 {
		return w.held.Write(b)
	}
	return w.ResponseWriter.Write(b)
}

func (w *correlatedWriter) finish() {
	if w.status < 400 {
		return
	}
	body := w.held.Bytes()
	var obj map[string]any
	switch {
	case len(bytes.TrimSpace(body)) == 0:
		body, _ = json.Marshal(map[string]string{"correlationId": w.id})
		w.Header().Set("Content-Type", "application/json")
	case json.Unmarshal(body, &obj) == nil && obj != nil:
		obj["correlationId"] = w.id
		body, _ = json.Marshal(obj)
		w.Header().Set("Content-Type", "application/json")
	}
	w.Header().Del("Content-Length")
	w.ResponseWriter.WriteHeader(w.status)
	_, _ = w.ResponseWriter.Write(body)
}
