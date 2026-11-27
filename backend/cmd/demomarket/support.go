package main

// Support requests: a client opens a ticket, staff reply through the admin
// API, either side can close it, and the client may rate the help once it
// is closed. Card and bank numbers typed into a ticket are masked before
// they are stored, so they never sit in the support history in full.

import (
	"context"
	"errors"
	"fmt"
	"log"
	"math/big"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"
)

const (
	maxOpenTickets     = 10
	maxTicketSubject   = 120
	maxTicketBody      = 5000
	maxTicketFiles     = 5
	maxRatingComment   = 1000
	ticketReferenceFmt = "T-%06d"
)

var ticketCategories = []choice{
	{"account", "Account and profile"}, {"verification", "Verification"}, {"payments", "Deposits and withdrawals"},
	{"trading", "Trading and platforms"}, {"partners", "Partners and rewards"}, {"other", "Something else"},
}

var ticketPriorities = []choice{{"low", "Low"}, {"normal", "Normal"}, {"high", "High"}}

type supportService struct {
	c     *clientArea
	users UserStore
	write func(w http.ResponseWriter, status int, v any)
	// assistant answers the chat (ai_agent.go); off until configured.
	assistant *assistantService
}

func newSupport(c *clientArea) *supportService {
	s := &supportService{c: c, users: c.users, write: c.write}
	s.assistant = newAssistant(s)
	return s
}

func ticketReference(id int64) string { return fmt.Sprintf(ticketReferenceFmt, id) }

func (s *supportService) fail(w http.ResponseWriter, err error, what string) {
	var ae *apiError
	switch {
	case errors.As(err, &ae):
		body := map[string]any{"error": ae.msg}
		if ae.code != "" {
			body["code"] = ae.code
		}
		s.write(w, ae.status, body)
	case errors.Is(err, errInvalidInput):
		s.write(w, http.StatusBadRequest, map[string]string{"error": strings.TrimPrefix(err.Error(), "invalid input: "), "code": "invalid_input"})
	case errors.Is(err, errNotFound):
		s.write(w, http.StatusNotFound, map[string]string{"error": "not found", "code": "not_found"})
	case errors.Is(err, errStateChanged):
		s.write(w, http.StatusConflict, map[string]string{"error": "This request is closed. Open a new one if you still need help.", "code": "ticket_closed"})
	default:
		log.Printf("support: %s: %v", what, err)
		s.write(w, http.StatusInternalServerError, map[string]string{"error": "support is unavailable right now; please try again"})
	}
}

// ── Masking ─────────────────────────────────────────────────────────────────

var (
	cardPattern = regexp.MustCompile(`\b(?:\d[ -]?){12,18}\d\b`)
	// An IBAN is written whole or in groups of four: matching by group keeps
	// the words after it out of the match.
	ibanPattern = regexp.MustCompile(`(?i)\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b`)
)

func luhnValid(digits string) bool {
	sum, double := 0, false
	for i := len(digits) - 1; i >= 0; i-- {
		d := int(digits[i] - '0')
		if double {
			if d *= 2; d > 9 {
				d -= 9
			}
		}
		sum, double = sum+d, !double
	}
	return sum%10 == 0
}

// ibanValid checks the ISO 13616 mod-97 checksum.
func ibanValid(iban string) bool {
	if len(iban) < 15 || len(iban) > 34 {
		return false
	}
	var b strings.Builder
	for _, r := range iban[4:] + iban[:4] {
		switch {
		case r >= '0' && r <= '9':
			b.WriteRune(r)
		case r >= 'A' && r <= 'Z':
			b.WriteString(strconv.Itoa(int(r-'A') + 10))
		default:
			return false
		}
	}
	n, ok := new(big.Int).SetString(b.String(), 10)
	return ok && new(big.Int).Mod(n, big.NewInt(97)).Int64() == 1
}

// maskSensitive replaces card numbers and IBANs with their last four
// characters. A card must pass the Luhn check; an IBAN its checksum, or
// look like one (country, check digits, and mostly digits).
func maskSensitive(text string) string {
	text = cardPattern.ReplaceAllStringFunc(text, func(m string) string {
		digits := strings.Map(func(r rune) rune {
			if r >= '0' && r <= '9' {
				return r
			}
			return -1
		}, m)
		if len(digits) < 13 || len(digits) > 19 || !luhnValid(digits) {
			return m
		}
		return "•••• " + digits[len(digits)-4:]
	})
	return ibanPattern.ReplaceAllStringFunc(text, func(m string) string {
		compact := strings.ToUpper(strings.ReplaceAll(m, " ", ""))
		digits := 0
		for _, r := range compact {
			if r >= '0' && r <= '9' {
				digits++
			}
		}
		if !ibanValid(compact) && digits < 10 {
			return m
		}
		return compact[:4] + " •••• " + compact[len(compact)-4:]
	})
}

// cleanText: trimmed, masked, and within its limit.
func cleanText(text, field string, limit int, required bool) (string, error) {
	text = strings.TrimSpace(strings.ReplaceAll(text, "\r\n", "\n"))
	switch {
	case text == "" && required:
		return "", fmt.Errorf("%w: write the %s", errInvalidInput, field)
	case utf8.RuneCountInString(text) > limit:
		return "", fmt.Errorf("%w: the %s is longer than %d characters", errInvalidInput, field, limit)
	case strings.ContainsRune(text, 0):
		return "", fmt.Errorf("%w: %s", errInvalidInput, field)
	}
	return maskSensitive(text), nil
}

// ── DTOs ────────────────────────────────────────────────────────────────────

func ticketDTO(t SupportTicket) map[string]any {
	return map[string]any{
		"id": t.ID, "reference": ticketReference(t.ID), "subject": t.Subject, "category": t.Category, "priority": t.Priority,
		"status": t.Status, "source": t.Source, "rating": t.Rating, "ratingComment": t.RatingComment, "messages": t.Messages,
		"createdAt": t.Created, "updatedAt": t.Updated, "closedAt": t.Closed,
	}
}

func (s *supportService) messagesDTO(ctx context.Context, t *SupportTicket) ([]map[string]any, error) {
	msgs, err := s.users.TicketMessages(ctx, t.ID)
	if err != nil {
		return nil, err
	}
	docs, err := s.users.KYCDocuments(ctx, t.UserID)
	if err != nil {
		return nil, err
	}
	byID := make(map[int64]KYCDocument, len(docs))
	for _, d := range docs {
		byID[d.ID] = d
	}
	out := make([]map[string]any, 0, len(msgs))
	for _, m := range msgs {
		files := []map[string]any{}
		for _, id := range m.Attachments {
			if d, ok := byID[id]; ok {
				files = append(files, documentDTO(d))
			}
		}
		out = append(out, map[string]any{
			"id": m.ID, "author": m.Author, "authorName": m.AuthorName, "body": m.Body, "attachments": files, "createdAt": m.Created,
		})
	}
	return out, nil
}

// ownTicket: the client's ticket, or not found (for someone else's too).
func (s *supportService) ownTicket(r *http.Request, u *User) (*SupportTicket, error) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		return nil, errNotFound
	}
	t, err := s.users.TicketByID(r.Context(), id)
	if err != nil {
		return nil, err
	}
	if t.UserID != u.ID {
		return nil, errNotFound
	}
	return t, nil
}

// attachments checks that every file is the client's own support upload.
func (s *supportService) attachments(ctx context.Context, u *User, ids []int64) ([]int64, error) {
	if len(ids) > maxTicketFiles {
		return nil, fmt.Errorf("%w: attach at most %d files", errInvalidInput, maxTicketFiles)
	}
	out := make([]int64, 0, len(ids))
	seen := map[int64]bool{}
	for _, id := range ids {
		d, err := s.users.KYCDocumentByID(ctx, id)
		if errors.Is(err, errNotFound) || (err == nil && (d.UserID != u.ID || d.Kind != docSupport)) {
			return nil, refuse(http.StatusBadRequest, "attachment_invalid", "One of the files is not available. Upload it again.")
		}
		if err != nil {
			return nil, err
		}
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out, nil
}

// ── Client routes ───────────────────────────────────────────────────────────

func (s *supportService) mount(mux *http.ServeMux) {
	authed := func(h func(http.ResponseWriter, *http.Request, *User)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if u, ok := s.c.auth(w, r); ok {
				h(w, r, u)
			}
		}
	}
	mux.HandleFunc("GET /client-api/support", authed(func(w http.ResponseWriter, r *http.Request, u *User) {
		s.write(w, http.StatusOK, map[string]any{
			"categories": ticketCategories, "priorities": ticketPriorities, "topics": faqTopics, "faq": faq,
			"assistant": s.assistant.available(),
		})
	}))
	s.assistant.mount(mux, authed)
	mux.HandleFunc("GET /client-api/support/tickets", authed(s.list))
	mux.HandleFunc("POST /client-api/support/tickets", authed(s.open))
	mux.HandleFunc("GET /client-api/support/tickets/{id}", authed(s.show))
	mux.HandleFunc("POST /client-api/support/tickets/{id}/messages", authed(s.reply))
	mux.HandleFunc("POST /client-api/support/tickets/{id}/close", authed(s.closeByClient))
	mux.HandleFunc("POST /client-api/support/tickets/{id}/rating", authed(s.rate))
}

func (s *supportService) list(w http.ResponseWriter, r *http.Request, u *User) {
	tickets, err := s.users.Tickets(r.Context(), u.ID)
	if err != nil {
		s.fail(w, err, "tickets")
		return
	}
	out := make([]map[string]any, 0, len(tickets))
	for _, t := range tickets {
		out = append(out, ticketDTO(t))
	}
	s.write(w, http.StatusOK, out)
}

func (s *supportService) open(w http.ResponseWriter, r *http.Request, u *User) {
	var req struct {
		Subject     string  `json:"subject"`
		Category    string  `json:"category"`
		Priority    string  `json:"priority"`
		Message     string  `json:"message"`
		Attachments []int64 `json:"attachments"`
	}
	if !decode(w, r, &req) {
		return
	}
	t, err := s.openTicket(r, u, req.Subject, req.Category, req.Priority, req.Message, req.Attachments, "form")
	if err != nil {
		s.fail(w, err, "open")
		return
	}
	s.write(w, http.StatusCreated, ticketDTO(*t))
}

// openTicket checks and stores a new request; the chat uses it too, to
// hand a conversation to a person.
func (s *supportService) openTicket(r *http.Request, u *User, subject, category, priority, message string, files []int64, source string) (*SupportTicket, error) {
	subject, err := cleanText(subject, "subject", maxTicketSubject, true)
	if err != nil {
		return nil, err
	}
	body, err := cleanText(message, "message", maxTicketBody, true)
	if err != nil {
		return nil, err
	}
	if priority == "" {
		priority = "normal"
	}
	if !validChoice(ticketCategories, category) {
		return nil, fmt.Errorf("%w: choose what the request is about", errInvalidInput)
	}
	if !validChoice(ticketPriorities, priority) {
		return nil, fmt.Errorf("%w: priority", errInvalidInput)
	}
	ids, err := s.attachments(r.Context(), u, files)
	if err != nil {
		return nil, err
	}
	existing, err := s.users.Tickets(r.Context(), u.ID)
	if err != nil {
		return nil, err
	}
	open := 0
	for _, t := range existing {
		if t.Status != ticketClosed {
			open++
		}
	}
	if open >= maxOpenTickets {
		return nil, refuse(http.StatusConflict, "too_many_open",
			fmt.Sprintf("You have %d open requests. Close one you no longer need, or add to an open one.", open))
	}
	t, err := s.users.CreateTicket(r.Context(),
		SupportTicket{UserID: u.ID, Subject: subject, Category: category, Priority: priority, Source: source},
		SupportMessage{Author: authorClient, AuthorName: u.Name, Body: body, Attachments: ids})
	if err != nil {
		return nil, err
	}
	s.c.audit(r, u.ID, "support_ticket_opened", map[string]any{"ticket": t.ID, "category": category, "source": source})
	return t, nil
}

func (s *supportService) show(w http.ResponseWriter, r *http.Request, u *User) {
	t, err := s.ownTicket(r, u)
	if err != nil {
		s.fail(w, err, "ticket")
		return
	}
	msgs, err := s.messagesDTO(r.Context(), t)
	if err != nil {
		s.fail(w, err, "ticket")
		return
	}
	s.write(w, http.StatusOK, map[string]any{"ticket": ticketDTO(*t), "messages": msgs})
}

func (s *supportService) reply(w http.ResponseWriter, r *http.Request, u *User) {
	var req struct {
		Body        string  `json:"body"`
		Attachments []int64 `json:"attachments"`
	}
	if !decode(w, r, &req) {
		return
	}
	t, err := s.ownTicket(r, u)
	if err != nil {
		s.fail(w, err, "reply")
		return
	}
	body, err := cleanText(req.Body, "message", maxTicketBody, true)
	if err != nil {
		s.fail(w, err, "reply")
		return
	}
	ids, err := s.attachments(r.Context(), u, req.Attachments)
	if err != nil {
		s.fail(w, err, "reply")
		return
	}
	if _, err := s.users.AddTicketMessage(r.Context(), SupportMessage{TicketID: t.ID, Author: authorClient, AuthorName: u.Name, Body: body, Attachments: ids}, ticketOpen); err != nil {
		s.fail(w, err, "reply")
		return
	}
	s.show(w, r, u)
}

func (s *supportService) closeByClient(w http.ResponseWriter, r *http.Request, u *User) {
	t, err := s.ownTicket(r, u)
	if err != nil {
		s.fail(w, err, "close")
		return
	}
	note := SupportMessage{Author: authorSystem, Body: "Closed by you."}
	if _, err := s.users.CloseTicket(r.Context(), t.ID, &note); err != nil {
		s.fail(w, err, "close")
		return
	}
	s.c.audit(r, u.ID, "support_ticket_closed", map[string]any{"ticket": t.ID, "by": "client"})
	s.show(w, r, u)
}

func (s *supportService) rate(w http.ResponseWriter, r *http.Request, u *User) {
	var req struct {
		Rating  int    `json:"rating"`
		Comment string `json:"comment"`
	}
	if !decode(w, r, &req) {
		return
	}
	t, err := s.ownTicket(r, u)
	if err != nil {
		s.fail(w, err, "rate")
		return
	}
	if req.Rating < 1 || req.Rating > 5 {
		s.fail(w, fmt.Errorf("%w: rate from 1 to 5", errInvalidInput), "rate")
		return
	}
	comment, err := cleanText(req.Comment, "comment", maxRatingComment, false)
	if err != nil {
		s.fail(w, err, "rate")
		return
	}
	if t.Status != ticketClosed {
		s.fail(w, refuse(http.StatusConflict, "ticket_open", "You can rate a request once it is closed."), "rate")
		return
	}
	if _, err := s.users.RateTicket(r.Context(), t.ID, req.Rating, comment); err != nil {
		if errors.Is(err, errStateChanged) {
			err = refuse(http.StatusConflict, "already_rated", "You have already rated this request.")
		}
		s.fail(w, err, "rate")
		return
	}
	s.c.audit(r, u.ID, "support_ticket_rated", map[string]any{"ticket": t.ID, "rating": req.Rating})
	s.show(w, r, u)
}

// ── Staff ───────────────────────────────────────────────────────────────────

func (s *supportService) mountAdmin(mux *http.ServeMux, adminOnly func(http.HandlerFunc) http.HandlerFunc) {
	mux.HandleFunc("GET /admin/support/tickets", adminOnly(func(w http.ResponseWriter, r *http.Request) {
		status := r.URL.Query().Get("status")
		if status != "" && status != ticketOpen && status != ticketAnswered && status != ticketAwaitingClient && status != ticketClosed {
			s.fail(w, fmt.Errorf("%w: status", errInvalidInput), "admin tickets")
			return
		}
		list, err := s.users.TicketsByStatus(r.Context(), status, 200)
		if err != nil {
			s.fail(w, err, "admin tickets")
			return
		}
		out := make([]map[string]any, 0, len(list))
		for _, t := range list {
			row := ticketDTO(t)
			if u, ok := s.users.UserByID(r.Context(), t.UserID); ok {
				row["client"] = map[string]any{"id": u.ID, "email": u.Email, "name": u.Name}
			}
			out = append(out, row)
		}
		s.write(w, http.StatusOK, out)
	}))
	mux.HandleFunc("GET /admin/support/tickets/{id}", adminOnly(func(w http.ResponseWriter, r *http.Request) {
		t, u, err := s.staffTicket(r)
		if err != nil {
			s.fail(w, err, "admin ticket")
			return
		}
		s.writeStaff(w, r, t, u)
	}))
	mux.HandleFunc("POST /admin/support/tickets/{id}/reply", adminOnly(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Body           string `json:"body"`
			Name           string `json:"name"`
			AwaitingClient bool   `json:"awaitingClient"`
		}
		if !decode(w, r, &req) {
			return
		}
		t, u, err := s.staffTicket(r)
		if err != nil {
			s.fail(w, err, "admin reply")
			return
		}
		body, err := cleanText(req.Body, "reply", maxTicketBody, true)
		if err != nil {
			s.fail(w, err, "admin reply")
			return
		}
		name := strings.TrimSpace(req.Name)
		if name == "" || utf8.RuneCountInString(name) > 60 {
			name = "Support team"
		}
		status := ticketAnswered
		if req.AwaitingClient {
			status = ticketAwaitingClient
		}
		t, err = s.users.AddTicketMessage(r.Context(), SupportMessage{TicketID: t.ID, Author: authorStaff, AuthorName: name, Body: body}, status)
		if err != nil {
			s.fail(w, err, "admin reply")
			return
		}
		s.c.audit(r, u.ID, "support_ticket_answered", map[string]any{"ticket": t.ID, "by": "staff"})
		if s.c.sec != nil {
			s.c.sec.notifyPhrase(r.Context(), u, "support", say("Reply to your request {reference}", "reference", ticketReference(t.ID)),
				say("{message}", "message", preview(body, 160)), fmt.Sprintf("/support?ticket=%d", t.ID))
		}
		s.writeStaff(w, r, t, u)
	}))
	mux.HandleFunc("POST /admin/support/tickets/{id}/close", adminOnly(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Note string `json:"note"`
		}
		if r.ContentLength > 0 && !decode(w, r, &req) {
			return
		}
		t, u, err := s.staffTicket(r)
		if err != nil {
			s.fail(w, err, "admin close")
			return
		}
		note, err := cleanText(req.Note, "note", maxTicketBody, false)
		if err != nil {
			s.fail(w, err, "admin close")
			return
		}
		msg := SupportMessage{Author: authorSystem, Body: "Closed by our team."}
		if note != "" {
			msg = SupportMessage{Author: authorStaff, AuthorName: "Support team", Body: note}
		}
		if t, err = s.users.CloseTicket(r.Context(), t.ID, &msg); err != nil {
			s.fail(w, err, "admin close")
			return
		}
		s.c.audit(r, u.ID, "support_ticket_closed", map[string]any{"ticket": t.ID, "by": "staff"})
		if s.c.sec != nil {
			s.c.sec.notifyPhrase(r.Context(), u, "support", say("Your request {reference} was closed", "reference", ticketReference(t.ID)),
				say("Tell us how we did: you can rate the help you got."), fmt.Sprintf("/support?ticket=%d", t.ID))
		}
		s.writeStaff(w, r, t, u)
	}))
}

func (s *supportService) staffTicket(r *http.Request) (*SupportTicket, *User, error) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		return nil, nil, errNotFound
	}
	t, err := s.users.TicketByID(r.Context(), id)
	if err != nil {
		return nil, nil, err
	}
	u, ok := s.users.UserByID(r.Context(), t.UserID)
	if !ok {
		return nil, nil, errNotFound
	}
	return t, u, nil
}

func (s *supportService) writeStaff(w http.ResponseWriter, r *http.Request, t *SupportTicket, u *User) {
	msgs, err := s.messagesDTO(r.Context(), t)
	if err != nil {
		s.fail(w, err, "admin ticket")
		return
	}
	s.write(w, http.StatusOK, map[string]any{
		"ticket": ticketDTO(*t), "messages": msgs, "client": map[string]any{"id": u.ID, "email": u.Email, "name": u.Name},
	})
}

// preview: the start of a text, on one line.
func preview(text string, n int) string {
	text = strings.Join(strings.Fields(text), " ")
	if utf8.RuneCountInString(text) <= n {
		return text
	}
	return string([]rune(text)[:n-1]) + "…"
}
