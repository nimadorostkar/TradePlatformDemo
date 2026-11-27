package main

// Conversations with the support assistant, in Postgres and in memory. Only
// what was said is kept (the client's messages and the assistant's answers);
// the tool calls behind an answer are not.

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	chatOpen      = "open"
	chatEnded     = "ended"      // the client started a new conversation
	chatHandedOff = "handed_off" // turned into a support request

	chatRoleUser      = "user"
	chatRoleAssistant = "assistant"
)

type ChatConversation struct {
	ID       int64
	UserID   int64
	Status   string
	TicketID *int64
	Messages int
	Created  time.Time
	Updated  time.Time
}

type ChatMessage struct {
	ID             int64
	ConversationID int64
	Role           string // user | assistant
	Body           string
	Created        time.Time
}

type AssistantStore interface {
	// OpenConversation is the user's open conversation (errNotFound: none).
	OpenConversation(ctx context.Context, userID int64) (*ChatConversation, error)
	// StartConversation opens a new conversation, ending any open one.
	StartConversation(ctx context.Context, userID int64) (*ChatConversation, error)
	ConversationMessages(ctx context.Context, id int64) ([]ChatMessage, error)
	// AddChatMessages appends to an open conversation; an ended one takes
	// nothing more (errStateChanged).
	AddChatMessages(ctx context.Context, id int64, msgs []ChatMessage) (*ChatConversation, error)
	// EndConversation ends an open conversation (errStateChanged otherwise),
	// with the support request it became when it was handed to a person.
	EndConversation(ctx context.Context, id int64, status string, ticketID *int64) (*ChatConversation, error)
}

const assistantSchema = `
CREATE TABLE IF NOT EXISTS assistant_conversations (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status     TEXT NOT NULL DEFAULT 'open',
  ticket_id  BIGINT REFERENCES support_tickets(id) ON DELETE SET NULL,
  messages   INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS assistant_conversations_open ON assistant_conversations(user_id) WHERE status = 'open';
CREATE TABLE IF NOT EXISTS assistant_messages (
  id              BIGSERIAL PRIMARY KEY,
  conversation_id BIGINT NOT NULL REFERENCES assistant_conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL,
  body            TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assistant_messages_conversation ON assistant_messages(conversation_id, id);
`

const conversationColumns = `id, user_id, status, ticket_id, messages, created_at, updated_at`

func scanConversation(row pgx.Row) (*ChatConversation, error) {
	var c ChatConversation
	err := row.Scan(&c.ID, &c.UserID, &c.Status, &c.TicketID, &c.Messages, &c.Created, &c.Updated)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	return &c, nil
}

func (s *pgStore) OpenConversation(ctx context.Context, userID int64) (*ChatConversation, error) {
	return scanConversation(s.pool.QueryRow(ctx,
		`SELECT `+conversationColumns+` FROM assistant_conversations WHERE user_id = $1 AND status = 'open'`, userID))
}

func (s *pgStore) StartConversation(ctx context.Context, userID int64) (*ChatConversation, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `UPDATE assistant_conversations SET status = 'ended', updated_at = now() WHERE user_id = $1 AND status = 'open'`, userID); err != nil {
		return nil, err
	}
	c, err := scanConversation(tx.QueryRow(ctx,
		`INSERT INTO assistant_conversations (user_id) VALUES ($1) RETURNING `+conversationColumns, userID))
	if err != nil {
		return nil, err
	}
	return c, tx.Commit(ctx)
}

func (s *pgStore) ConversationMessages(ctx context.Context, id int64) ([]ChatMessage, error) {
	rows, err := s.pool.Query(ctx,
		`SELECT id, conversation_id, role, body, created_at FROM assistant_messages WHERE conversation_id = $1 ORDER BY id`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []ChatMessage
	for rows.Next() {
		var m ChatMessage
		if err := rows.Scan(&m.ID, &m.ConversationID, &m.Role, &m.Body, &m.Created); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (s *pgStore) AddChatMessages(ctx context.Context, id int64, msgs []ChatMessage) (*ChatConversation, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	var status string
	if err := tx.QueryRow(ctx, `SELECT status FROM assistant_conversations WHERE id = $1 FOR UPDATE`, id).Scan(&status); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, errNotFound
		}
		return nil, err
	}
	if status != chatOpen {
		return nil, errStateChanged
	}
	for _, m := range msgs {
		if _, err := tx.Exec(ctx, `INSERT INTO assistant_messages (conversation_id, role, body) VALUES ($1, $2, $3)`, id, m.Role, m.Body); err != nil {
			return nil, err
		}
	}
	c, err := scanConversation(tx.QueryRow(ctx,
		`UPDATE assistant_conversations SET messages = messages + $2, updated_at = now() WHERE id = $1 RETURNING `+conversationColumns, id, len(msgs)))
	if err != nil {
		return nil, err
	}
	return c, tx.Commit(ctx)
}

func (s *pgStore) EndConversation(ctx context.Context, id int64, status string, ticketID *int64) (*ChatConversation, error) {
	c, err := scanConversation(s.pool.QueryRow(ctx,
		`UPDATE assistant_conversations SET status = $2, ticket_id = $3, updated_at = now() WHERE id = $1 AND status = 'open' RETURNING `+conversationColumns,
		id, status, ticketID))
	if errors.Is(err, errNotFound) {
		return nil, errStateChanged
	}
	return c, err
}

// ── In-memory ───────────────────────────────────────────────────────────────

type memAssistant struct {
	conversations []*ChatConversation
	messages      []ChatMessage
}

func (s *memStore) conversationLocked(id int64) *ChatConversation {
	for _, c := range s.assistant.conversations {
		if c.ID == id {
			return c
		}
	}
	return nil
}

func (s *memStore) OpenConversation(_ context.Context, userID int64) (*ChatConversation, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, c := range s.assistant.conversations {
		if c.UserID == userID && c.Status == chatOpen {
			out := *c
			return &out, nil
		}
	}
	return nil, errNotFound
}

func (s *memStore) StartConversation(_ context.Context, userID int64) (*ChatConversation, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	for _, c := range s.assistant.conversations {
		if c.UserID == userID && c.Status == chatOpen {
			c.Status, c.Updated = chatEnded, now
		}
	}
	c := &ChatConversation{ID: int64(len(s.assistant.conversations) + 1), UserID: userID, Status: chatOpen, Created: now, Updated: now}
	s.assistant.conversations = append(s.assistant.conversations, c)
	out := *c
	return &out, nil
}

func (s *memStore) ConversationMessages(_ context.Context, id int64) ([]ChatMessage, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []ChatMessage
	for _, m := range s.assistant.messages {
		if m.ConversationID == id {
			out = append(out, m)
		}
	}
	return out, nil
}

func (s *memStore) AddChatMessages(_ context.Context, id int64, msgs []ChatMessage) (*ChatConversation, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	c := s.conversationLocked(id)
	switch {
	case c == nil:
		return nil, errNotFound
	case c.Status != chatOpen:
		return nil, errStateChanged
	}
	now := time.Now()
	for _, m := range msgs {
		m.ID, m.ConversationID, m.Created = int64(len(s.assistant.messages)+1), id, now
		s.assistant.messages = append(s.assistant.messages, m)
	}
	c.Messages += len(msgs)
	c.Updated = now
	out := *c
	return &out, nil
}

func (s *memStore) EndConversation(_ context.Context, id int64, status string, ticketID *int64) (*ChatConversation, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	c := s.conversationLocked(id)
	if c == nil || c.Status != chatOpen {
		return nil, errStateChanged
	}
	c.Status, c.TicketID, c.Updated = status, ticketID, time.Now()
	out := *c
	return &out, nil
}
