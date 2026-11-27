package main

// Support tickets and their messages, in Postgres and in memory.

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	ticketOpen           = "open"            // waiting for us
	ticketAnswered       = "answered"        // we replied
	ticketAwaitingClient = "awaiting_client" // we need something from the client
	ticketClosed         = "closed"

	authorClient = "client"
	authorStaff  = "staff"
	authorSystem = "system"
)

type SupportTicket struct {
	ID            int64
	UserID        int64
	Subject       string
	Category      string
	Priority      string
	Status        string
	Source        string // form | chat
	Rating        int    // 1–5 once closed, 0 until rated
	RatingComment string
	Messages      int
	Created       time.Time
	Updated       time.Time
	Closed        *time.Time
}

type SupportMessage struct {
	ID          int64
	TicketID    int64
	Author      string // client | staff | system
	AuthorName  string
	Body        string
	Attachments []int64
	Created     time.Time
}

type SupportStore interface {
	CreateTicket(ctx context.Context, t SupportTicket, first SupportMessage) (*SupportTicket, error)
	Tickets(ctx context.Context, userID int64) ([]SupportTicket, error)
	TicketsByStatus(ctx context.Context, status string, limit int) ([]SupportTicket, error)
	TicketByID(ctx context.Context, id int64) (*SupportTicket, error)
	TicketMessages(ctx context.Context, ticketID int64) ([]SupportMessage, error)
	// AddTicketMessage adds a reply and moves the ticket to status; a closed
	// ticket takes no replies (errStateChanged).
	AddTicketMessage(ctx context.Context, m SupportMessage, status string) (*SupportTicket, error)
	// CloseTicket closes an open ticket, with a closing note when one is given.
	CloseTicket(ctx context.Context, id int64, note *SupportMessage) (*SupportTicket, error)
	// RateTicket rates a closed ticket, once.
	RateTicket(ctx context.Context, id int64, rating int, comment string) (*SupportTicket, error)
}

const supportSchema = `
CREATE TABLE IF NOT EXISTS support_tickets (
  id             BIGSERIAL PRIMARY KEY,
  user_id        BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject        TEXT NOT NULL,
  category       TEXT NOT NULL,
  priority       TEXT NOT NULL,
  status         TEXT NOT NULL,
  source         TEXT NOT NULL DEFAULT 'form',
  rating         SMALLINT NOT NULL DEFAULT 0,
  rating_comment TEXT NOT NULL DEFAULT '',
  messages       INT NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS support_tickets_user ON support_tickets(user_id, id DESC);
CREATE INDEX IF NOT EXISTS support_tickets_status ON support_tickets(status, updated_at);
CREATE TABLE IF NOT EXISTS support_messages (
  id          BIGSERIAL PRIMARY KEY,
  ticket_id   BIGINT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  author      TEXT NOT NULL,
  author_name TEXT NOT NULL DEFAULT '',
  body        TEXT NOT NULL,
  attachments BIGINT[] NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_messages_ticket ON support_messages(ticket_id, id);
`

const ticketColumns = `id, user_id, subject, category, priority, status, source, rating, rating_comment, messages, created_at, updated_at, closed_at`

func scanTicket(row pgx.Row) (*SupportTicket, error) {
	var t SupportTicket
	var rating int16
	err := row.Scan(&t.ID, &t.UserID, &t.Subject, &t.Category, &t.Priority, &t.Status, &t.Source, &rating, &t.RatingComment,
		&t.Messages, &t.Created, &t.Updated, &t.Closed)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound
	}
	t.Rating = int(rating)
	return &t, err
}

func (s *pgStore) tickets(ctx context.Context, query string, args ...any) ([]SupportTicket, error) {
	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []SupportTicket
	for rows.Next() {
		t, err := scanTicket(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *t)
	}
	return out, rows.Err()
}

func insertMessage(ctx context.Context, tx pgx.Tx, m SupportMessage) error {
	if m.Attachments == nil {
		m.Attachments = []int64{}
	}
	if _, err := tx.Exec(ctx, `INSERT INTO support_messages (ticket_id, author, author_name, body, attachments) VALUES ($1,$2,$3,$4,$5)`,
		m.TicketID, m.Author, m.AuthorName, m.Body, m.Attachments); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, `UPDATE support_tickets SET messages = messages + 1, updated_at = now() WHERE id = $1`, m.TicketID)
	return err
}

func (s *pgStore) CreateTicket(ctx context.Context, t SupportTicket, first SupportMessage) (*SupportTicket, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tx.QueryRow(ctx, `INSERT INTO support_tickets (user_id, subject, category, priority, status, source) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
		t.UserID, t.Subject, t.Category, t.Priority, ticketOpen, t.Source).Scan(&first.TicketID); err != nil {
		return nil, err
	}
	if err := insertMessage(ctx, tx, first); err != nil {
		return nil, err
	}
	out, err := scanTicket(tx.QueryRow(ctx, `SELECT `+ticketColumns+` FROM support_tickets WHERE id = $1`, first.TicketID))
	if err != nil {
		return nil, err
	}
	return out, tx.Commit(ctx)
}

func (s *pgStore) Tickets(ctx context.Context, userID int64) ([]SupportTicket, error) {
	return s.tickets(ctx, `SELECT `+ticketColumns+` FROM support_tickets WHERE user_id = $1 ORDER BY id DESC LIMIT 200`, userID)
}

func (s *pgStore) TicketsByStatus(ctx context.Context, status string, limit int) ([]SupportTicket, error) {
	return s.tickets(ctx, `SELECT `+ticketColumns+` FROM support_tickets WHERE ($1 = '' OR status = $1) ORDER BY updated_at DESC LIMIT $2`, status, limit)
}

func (s *pgStore) TicketByID(ctx context.Context, id int64) (*SupportTicket, error) {
	return scanTicket(s.pool.QueryRow(ctx, `SELECT `+ticketColumns+` FROM support_tickets WHERE id = $1`, id))
}

func (s *pgStore) TicketMessages(ctx context.Context, ticketID int64) ([]SupportMessage, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, ticket_id, author, author_name, body, attachments, created_at FROM support_messages WHERE ticket_id = $1 ORDER BY id`, ticketID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []SupportMessage
	for rows.Next() {
		var m SupportMessage
		if err := rows.Scan(&m.ID, &m.TicketID, &m.Author, &m.AuthorName, &m.Body, &m.Attachments, &m.Created); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

// lockTicket reads a ticket for update inside tx.
func lockTicket(ctx context.Context, tx pgx.Tx, id int64) (*SupportTicket, error) {
	return scanTicket(tx.QueryRow(ctx, `SELECT `+ticketColumns+` FROM support_tickets WHERE id = $1 FOR UPDATE`, id))
}

func (s *pgStore) AddTicketMessage(ctx context.Context, m SupportMessage, status string) (*SupportTicket, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	t, err := lockTicket(ctx, tx, m.TicketID)
	if err != nil {
		return nil, err
	}
	if t.Status == ticketClosed {
		return nil, errStateChanged
	}
	if err := insertMessage(ctx, tx, m); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `UPDATE support_tickets SET status = $2 WHERE id = $1`, m.TicketID, status); err != nil {
		return nil, err
	}
	out, err := scanTicket(tx.QueryRow(ctx, `SELECT `+ticketColumns+` FROM support_tickets WHERE id = $1`, m.TicketID))
	if err != nil {
		return nil, err
	}
	return out, tx.Commit(ctx)
}

func (s *pgStore) CloseTicket(ctx context.Context, id int64, note *SupportMessage) (*SupportTicket, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	t, err := lockTicket(ctx, tx, id)
	if err != nil {
		return nil, err
	}
	if t.Status == ticketClosed {
		return nil, errStateChanged
	}
	if note != nil {
		note.TicketID = id
		if err := insertMessage(ctx, tx, *note); err != nil {
			return nil, err
		}
	}
	out, err := scanTicket(tx.QueryRow(ctx, `UPDATE support_tickets SET status = 'closed', closed_at = now(), updated_at = now() WHERE id = $1 RETURNING `+ticketColumns, id))
	if err != nil {
		return nil, err
	}
	return out, tx.Commit(ctx)
}

func (s *pgStore) RateTicket(ctx context.Context, id int64, rating int, comment string) (*SupportTicket, error) {
	t, err := scanTicket(s.pool.QueryRow(ctx, `UPDATE support_tickets SET rating = $2, rating_comment = $3 WHERE id = $1 AND status = 'closed' AND rating = 0 RETURNING `+ticketColumns,
		id, rating, comment))
	if errors.Is(err, errNotFound) {
		if _, err := s.TicketByID(ctx, id); err != nil {
			return nil, err
		}
		return nil, errStateChanged
	}
	return t, err
}

// ── In-memory ───────────────────────────────────────────────────────────────

type memSupport struct {
	tickets  []*SupportTicket
	messages []SupportMessage
}

func (s *memStore) ticketLocked(id int64) *SupportTicket {
	for _, t := range s.support.tickets {
		if t.ID == id {
			return t
		}
	}
	return nil
}

func (s *memStore) addMessageLocked(m SupportMessage) {
	m.ID, m.Created = int64(len(s.support.messages)+1), time.Now()
	m.Attachments = slices.Clone(m.Attachments)
	s.support.messages = append(s.support.messages, m)
	t := s.ticketLocked(m.TicketID)
	t.Messages++
	t.Updated = m.Created
}

func (s *memStore) CreateTicket(_ context.Context, t SupportTicket, first SupportMessage) (*SupportTicket, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	t.ID, t.Status, t.Created, t.Updated, t.Messages = int64(len(s.support.tickets)+1), ticketOpen, now, now, 0
	s.support.tickets = append(s.support.tickets, &t)
	first.TicketID = t.ID
	s.addMessageLocked(first)
	out := t
	return &out, nil
}

func (s *memStore) Tickets(_ context.Context, userID int64) ([]SupportTicket, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []SupportTicket
	for i := len(s.support.tickets) - 1; i >= 0; i-- {
		if t := s.support.tickets[i]; t.UserID == userID {
			out = append(out, *t)
		}
	}
	return out, nil
}

func (s *memStore) TicketsByStatus(_ context.Context, status string, limit int) ([]SupportTicket, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []SupportTicket
	for _, t := range s.support.tickets {
		if status == "" || t.Status == status {
			out = append(out, *t)
		}
	}
	slices.SortFunc(out, func(a, b SupportTicket) int { return b.Updated.Compare(a.Updated) })
	return out[:min(len(out), limit)], nil
}

func (s *memStore) TicketByID(_ context.Context, id int64) (*SupportTicket, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	t := s.ticketLocked(id)
	if t == nil {
		return nil, errNotFound
	}
	out := *t
	return &out, nil
}

func (s *memStore) TicketMessages(_ context.Context, ticketID int64) ([]SupportMessage, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []SupportMessage
	for _, m := range s.support.messages {
		if m.TicketID == ticketID {
			m.Attachments = slices.Clone(m.Attachments)
			out = append(out, m)
		}
	}
	return out, nil
}

func (s *memStore) AddTicketMessage(_ context.Context, m SupportMessage, status string) (*SupportTicket, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	t := s.ticketLocked(m.TicketID)
	switch {
	case t == nil:
		return nil, errNotFound
	case t.Status == ticketClosed:
		return nil, errStateChanged
	}
	s.addMessageLocked(m)
	t.Status = status
	out := *t
	return &out, nil
}

func (s *memStore) CloseTicket(_ context.Context, id int64, note *SupportMessage) (*SupportTicket, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	t := s.ticketLocked(id)
	switch {
	case t == nil:
		return nil, errNotFound
	case t.Status == ticketClosed:
		return nil, errStateChanged
	}
	if note != nil {
		note.TicketID = id
		s.addMessageLocked(*note)
	}
	now := time.Now()
	t.Status, t.Closed, t.Updated = ticketClosed, &now, now
	out := *t
	return &out, nil
}

func (s *memStore) RateTicket(_ context.Context, id int64, rating int, comment string) (*SupportTicket, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	t := s.ticketLocked(id)
	switch {
	case t == nil:
		return nil, errNotFound
	case t.Status != ticketClosed || t.Rating != 0:
		return nil, errStateChanged
	}
	t.Rating, t.RatingComment = rating, comment
	out := *t
	return &out, nil
}
