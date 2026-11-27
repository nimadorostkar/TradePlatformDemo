package main

// Notification preferences. Every module notifies through
// securityService.notify with a category; the client's choices decide
// whether it is kept in the app and whether it is also emailed. Security
// alerts cannot be turned off, and news and offers stay off until the
// client opts in.

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type notificationCategory struct {
	ID          string
	Label       string
	Description string
	Locked      bool // security: always in the app and by email
	InApp       bool // the defaults
	Email       bool
}

var notificationCategories = []notificationCategory{
	{"security", "Security", "Sign-ins from a new device and changes to how you sign in. These cannot be turned off.", true, true, true},
	{"account", "Account and verification", "Verification decisions and changes to your account.", false, true, false},
	{"payments", "Deposits and withdrawals", "When money arrives, leaves or is held.", false, true, false},
	{"trading", "Trading and copy trading", "Copied trades, skipped trades and strategy updates.", false, true, false},
	{"support", "Support", "Replies to your support requests.", false, true, true},
	{"partners", "Partner programme", "Your partner application and the rebates you earn.", false, true, false},
	{"rewards", "Rewards", "Points earned, tier changes and promotions you joined.", false, true, false},
	{"marketing", "News and offers", "New products and offers. Off unless you turn it on.", false, false, false},
}

type NotificationPref struct {
	InApp bool `json:"inApp"`
	Email bool `json:"email"`
}

// NotificationQuery picks a page of a client's notifications.
type NotificationQuery struct {
	Category   string
	UnreadOnly bool
	BeforeID   int64 // 0: from the newest
	Limit      int
}

type NotificationStore interface {
	NotificationPrefs(ctx context.Context, userID int64) (map[string]NotificationPref, error)
	SetNotificationPrefs(ctx context.Context, userID int64, prefs map[string]NotificationPref) error
	// NotificationPage: the page asked for, and how many are unread in all.
	NotificationPage(ctx context.Context, userID int64, q NotificationQuery) ([]Notification, int, error)
}

func notificationCategoryByID(id string) (notificationCategory, bool) {
	for _, c := range notificationCategories {
		if c.ID == id {
			return c, true
		}
	}
	return notificationCategory{}, false
}

// effectivePrefs: the defaults with the client's choices over them. A
// locked category is always on, whatever is stored.
func effectivePrefs(saved map[string]NotificationPref) map[string]NotificationPref {
	out := make(map[string]NotificationPref, len(notificationCategories))
	for _, c := range notificationCategories {
		p := NotificationPref{InApp: c.InApp, Email: c.Email}
		if s, ok := saved[c.ID]; ok && !c.Locked {
			p = s
		}
		out[c.ID] = p
	}
	return out
}

const notificationsSchema = `
CREATE TABLE IF NOT EXISTS notification_prefs (
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category   TEXT NOT NULL,
  in_app     BOOLEAN NOT NULL,
  email      BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, category)
);
CREATE INDEX IF NOT EXISTS notifications_unread ON notifications(user_id) WHERE read_at IS NULL;
ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS title_template TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS body_template  TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS vars           JSONB NOT NULL DEFAULT '{}';
`

const notificationColumns = `id, user_id, category, title, body, link, read_at, created_at, title_template, body_template, vars`

func scanNotification(row pgx.Row) (Notification, error) {
	var n Notification
	var vars []byte
	if err := row.Scan(&n.ID, &n.UserID, &n.Category, &n.Title, &n.Body, &n.Link, &n.ReadAt, &n.CreatedAt, &n.TitleTemplate, &n.BodyTemplate, &vars); err != nil {
		return n, err
	}
	_ = json.Unmarshal(vars, &n.Vars)
	return n, nil
}

// ── Postgres ────────────────────────────────────────────────────────────────

func (s *pgStore) NotificationPrefs(ctx context.Context, userID int64) (map[string]NotificationPref, error) {
	rows, err := s.pool.Query(ctx, `SELECT category, in_app, email FROM notification_prefs WHERE user_id = $1`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]NotificationPref{}
	for rows.Next() {
		var cat string
		var p NotificationPref
		if err := rows.Scan(&cat, &p.InApp, &p.Email); err != nil {
			return nil, err
		}
		out[cat] = p
	}
	return out, rows.Err()
}

func (s *pgStore) SetNotificationPrefs(ctx context.Context, userID int64, prefs map[string]NotificationPref) error {
	batch := &pgx.Batch{}
	for cat, p := range prefs {
		batch.Queue(`INSERT INTO notification_prefs (user_id, category, in_app, email) VALUES ($1,$2,$3,$4)
			ON CONFLICT (user_id, category) DO UPDATE SET in_app = EXCLUDED.in_app, email = EXCLUDED.email, updated_at = now()`,
			userID, cat, p.InApp, p.Email)
	}
	return s.pool.SendBatch(ctx, batch).Close()
}

func (s *pgStore) NotificationPage(ctx context.Context, userID int64, q NotificationQuery) ([]Notification, int, error) {
	var unread int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM notifications WHERE user_id = $1 AND read_at IS NULL`, userID).Scan(&unread); err != nil {
		return nil, 0, err
	}
	rows, err := s.pool.Query(ctx, `SELECT `+notificationColumns+` FROM notifications
		WHERE user_id = $1 AND ($2 = '' OR category = $2) AND (NOT $3 OR read_at IS NULL) AND ($4 = 0 OR id < $4)
		ORDER BY id DESC LIMIT $5`, userID, q.Category, q.UnreadOnly, q.BeforeID, q.Limit)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var out []Notification
	for rows.Next() {
		n, err := scanNotification(rows)
		if err != nil {
			return nil, 0, err
		}
		out = append(out, n)
	}
	return out, unread, rows.Err()
}

// ── In-memory ───────────────────────────────────────────────────────────────

func (s *memStore) NotificationPrefs(_ context.Context, userID int64) (map[string]NotificationPref, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := map[string]NotificationPref{}
	for cat, p := range s.notifPrefs[userID] {
		out[cat] = p
	}
	return out, nil
}

func (s *memStore) SetNotificationPrefs(_ context.Context, userID int64, prefs map[string]NotificationPref) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.notifPrefs == nil {
		s.notifPrefs = map[int64]map[string]NotificationPref{}
	}
	if s.notifPrefs[userID] == nil {
		s.notifPrefs[userID] = map[string]NotificationPref{}
	}
	for cat, p := range prefs {
		s.notifPrefs[userID][cat] = p
	}
	return nil
}

func (s *memStore) NotificationPage(_ context.Context, userID int64, q NotificationQuery) ([]Notification, int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []Notification
	unread := 0
	for i := len(s.sec.notifications) - 1; i >= 0; i-- {
		n := s.sec.notifications[i]
		if n.UserID != userID {
			continue
		}
		if n.ReadAt == nil {
			unread++
		}
		if len(out) >= q.Limit || (q.Category != "" && n.Category != q.Category) ||
			(q.UnreadOnly && n.ReadAt != nil) || (q.BeforeID != 0 && n.ID >= q.BeforeID) {
			continue
		}
		out = append(out, n)
	}
	return out, unread, nil
}

// ── Sending ─────────────────────────────────────────────────────────────────

// notify keeps a notification in the app and emails it, each as the
// client's preferences for its category say. The title and body are shown
// as they are; notifyPhrase sends ones the client can translate.
func (s *securityService) notify(ctx context.Context, u *User, category, title, body, link string) {
	s.deliver(ctx, u, Notification{Category: category, Title: title, Body: body, Link: link})
}

// notifyPhrase is notify for a title and body built with values in them:
// the English text is stored and emailed as with notify, and the
// templates and values are kept for the client to translate (phrases.go).
func (s *securityService) notifyPhrase(ctx context.Context, u *User, category string, title, body phrase, link string) {
	s.deliver(ctx, u, Notification{
		Category: category, Title: title.String(), Body: body.String(), Link: link,
		TitleTemplate: title.Template, BodyTemplate: body.Template, Vars: mergeVars(title, body),
	})
}

func (s *securityService) deliver(ctx context.Context, u *User, n Notification) {
	category, title, body, link := n.Category, n.Title, n.Body, n.Link
	saved, err := s.users.NotificationPrefs(ctx, u.ID)
	if err != nil {
		log.Printf("notify: preferences of user %d: %v", u.ID, err)
	}
	p, ok := effectivePrefs(saved)[category]
	if !ok {
		p = NotificationPref{InApp: true}
	}
	if p.InApp {
		n.UserID = u.ID
		if _, err := s.users.AddNotification(ctx, n); err != nil {
			log.Printf("notify: user %d: %v", u.ID, err)
		}
	}
	if p.Email {
		portal := strings.TrimRight(s.portalURL, "/")
		footer := "\n\nOpen it in your account: " + portal + link
		if category == "security" {
			footer = "\n\nReview your account security: " + portal + "/security"
		}
		s.mail.send(u.Email, title, body+footer+"\n\n— "+s.brand)
	}
}

// ── Client routes ───────────────────────────────────────────────────────────

// notificationDTO: titleTemplate, bodyTemplate and their shared vars come
// with the English title and body when the notification has them.
func notificationDTO(n Notification) map[string]any {
	m := map[string]any{"id": n.ID, "category": n.Category, "title": n.Title, "body": n.Body, "link": n.Link, "read": n.ReadAt != nil, "createdAt": n.CreatedAt}
	templateFields(m, "title", n.TitleTemplate, n.Vars)
	templateFields(m, "body", n.BodyTemplate, n.Vars)
	return m
}

// notifications: GET /client-api/notifications?category=&unread=1&before=&limit=
func (s *securityService) notifications(w http.ResponseWriter, r *http.Request) {
	u, _, ok := s.auth(w, r)
	if !ok {
		return
	}
	q := r.URL.Query()
	limit, _ := strconv.Atoi(q.Get("limit"))
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	before, _ := strconv.ParseInt(q.Get("before"), 10, 64)
	category := q.Get("category")
	if _, known := notificationCategoryByID(category); category != "" && !known {
		s.write(w, http.StatusBadRequest, map[string]string{"error": "unknown category", "code": "invalid_input"})
		return
	}
	list, unread, err := s.users.NotificationPage(r.Context(), u.ID, NotificationQuery{
		Category: category, UnreadOnly: q.Get("unread") == "1", BeforeID: max(before, 0), Limit: limit + 1,
	})
	if err != nil {
		s.storeFailed(w, "notifications", err)
		return
	}
	more := len(list) > limit
	if more {
		list = list[:limit]
	}
	items := make([]map[string]any, 0, len(list))
	for _, n := range list {
		items = append(items, notificationDTO(n))
	}
	s.write(w, http.StatusOK, map[string]any{"items": items, "unread": unread, "more": more})
}

func (s *securityService) writePrefs(w http.ResponseWriter, r *http.Request, u *User) {
	saved, err := s.users.NotificationPrefs(r.Context(), u.ID)
	if err != nil {
		s.storeFailed(w, "notification preferences", err)
		return
	}
	prefs := effectivePrefs(saved)
	out := make([]map[string]any, 0, len(notificationCategories))
	for _, c := range notificationCategories {
		out = append(out, map[string]any{
			"id": c.ID, "label": c.Label, "description": c.Description, "locked": c.Locked,
			"inApp": prefs[c.ID].InApp, "email": prefs[c.ID].Email,
		})
	}
	s.write(w, http.StatusOK, map[string]any{"categories": out, "emailAvailable": s.mail != nil})
}

// setPrefs: PUT /client-api/notifications/preferences {"preferences": {category: {inApp, email}}}
func (s *securityService) setPrefs(w http.ResponseWriter, r *http.Request) {
	u, _, ok := s.auth(w, r)
	if !ok {
		return
	}
	var req struct {
		Preferences map[string]NotificationPref `json:"preferences"`
	}
	if !decode(w, r, &req) {
		return
	}
	changes := map[string]NotificationPref{}
	for cat, p := range req.Preferences {
		c, known := notificationCategoryByID(cat)
		switch {
		case !known:
			s.write(w, http.StatusBadRequest, map[string]string{"error": fmt.Sprintf("unknown category %q", cat), "code": "invalid_input"})
			return
		case c.Locked && (!p.InApp || !p.Email):
			s.write(w, http.StatusBadRequest, map[string]string{"error": c.Label + " notifications cannot be turned off.", "code": "locked_category"})
			return
		case !c.Locked:
			changes[cat] = p
		}
	}
	if len(changes) > 0 {
		if err := s.users.SetNotificationPrefs(r.Context(), u.ID, changes); err != nil {
			s.storeFailed(w, "notification preferences", err)
			return
		}
		s.audit(r, u.ID, "notification_preferences_changed", map[string]any{"at": time.Now().UTC().Format(time.RFC3339)})
	}
	s.writePrefs(w, r, u)
}
