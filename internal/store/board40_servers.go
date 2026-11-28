package store

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"evilion.xyz/chat/internal/db"
	"evilion.xyz/chat/internal/ids"
)

// Board 40 (Servers): insights, scheduled events, a custom welcome message,
// moderator notes on members, join questions and their answers, and
// per-member rules acceptance.
//
// Insights read the tables that are already there (server_members, messages,
// channels), so they need no migration of their own; the welcome message is
// two columns on the server row, read here so internal/store/servers.go
// needs no change. Everything else lives in the 0061 tables.

// DayCount is one day's worth of something, at UTC midnight in Unix ms.
type DayCount struct {
	Day   int64 `json:"day"`
	Count int64 `json:"count"`
}

// ChannelCount is one channel's share of the server's messages.
type ChannelCount struct {
	ChannelID ids.ID `json:"channel_id"`
	Name      string `json:"name"`
	Count     int64  `json:"count"`
}

// MemberCount is one member's share of the server's messages.
type MemberCount struct {
	UserID ids.ID `json:"user_id"`
	Count  int64  `json:"count"`
}

// ServerInsights is a server's growth and activity: how many members it has,
// how many joined and how much was said each day, and which channels and
// members said the most.
type ServerInsights struct {
	MemberCount    int64          `json:"member_count"`
	JoinedPerDay   []DayCount     `json:"joined_per_day"`
	MessagesPerDay []DayCount     `json:"messages_per_day"`
	TopChannels    []ChannelCount `json:"top_channels"`
	TopMembers     []MemberCount  `json:"top_members"`
	Users          []PublicUser   `json:"users"`
}

// ServerInsights aggregates a server's members and messages over the last
// days days. Days with nothing in them still come back, as zeroes, so the
// page draws a full row of bars. A day is (created_at / 86400000) in both
// SQLite and Postgres, so the bucketing is one query per series.
func (s *Store) ServerInsights(ctx context.Context, serverID ids.ID, days int) (*ServerInsights, error) {
	if days <= 0 || days > 90 {
		days = 30
	}

	dayMs := int64(86400000)
	now := time.Now().UnixMilli()
	today := now / dayMs * dayMs
	since := today - int64(days-1)*dayMs

	out := &ServerInsights{
		JoinedPerDay:   []DayCount{},
		MessagesPerDay: []DayCount{},
		TopChannels:    []ChannelCount{},
		TopMembers:     []MemberCount{},
		Users:          []PublicUser{},
	}

	if err := s.db.R.QueryRowContext(ctx, `SELECT COUNT(*) FROM server_members WHERE server_id = ?`, int64(serverID)).Scan(&out.MemberCount); err != nil {
		return nil, err
	}

	// one row per day that had a join, then the gaps are filled in below
	joinRows, err := s.db.R.QueryContext(ctx, `SELECT (joined_at/86400000)*86400000, COUNT(*) FROM server_members WHERE server_id = ? AND joined_at >= ? GROUP BY 1 ORDER BY 1`, int64(serverID), since)
	if err != nil {
		return nil, err
	}

	joined := map[int64]int64{}

	for joinRows.Next() {
		var day, n int64

		if err := joinRows.Scan(&day, &n); err != nil {
			joinRows.Close()
			return nil, err
		}

		joined[day] = n
	}

	if err := joinRows.Err(); err != nil {
		joinRows.Close()
		return nil, err
	}

	joinRows.Close()

	msgRows, err := s.db.R.QueryContext(ctx, `SELECT (m.created_at/86400000)*86400000, COUNT(*) FROM messages m JOIN channels c ON c.id = m.channel_id WHERE c.server_id = ? AND m.created_at >= ? AND m.type NOT LIKE 'system_%' GROUP BY 1 ORDER BY 1`, int64(serverID), since)
	if err != nil {
		return nil, err
	}

	messaged := map[int64]int64{}

	for msgRows.Next() {
		var day, n int64

		if err := msgRows.Scan(&day, &n); err != nil {
			msgRows.Close()
			return nil, err
		}

		messaged[day] = n
	}

	if err := msgRows.Err(); err != nil {
		msgRows.Close()
		return nil, err
	}

	msgRows.Close()

	for d := since; d <= today; d += dayMs {
		out.JoinedPerDay = append(out.JoinedPerDay, DayCount{Day: d, Count: joined[d]})
		out.MessagesPerDay = append(out.MessagesPerDay, DayCount{Day: d, Count: messaged[d]})
	}

	chRows, err := s.db.R.QueryContext(ctx, `SELECT m.channel_id, c.name, COUNT(*) FROM messages m JOIN channels c ON c.id = m.channel_id WHERE c.server_id = ? AND m.created_at >= ? AND m.type NOT LIKE 'system_%' GROUP BY m.channel_id, c.name ORDER BY 3 DESC LIMIT 10`, int64(serverID), since)
	if err != nil {
		return nil, err
	}

	for chRows.Next() {
		var row ChannelCount

		if err := chRows.Scan(&row.ChannelID, &row.Name, &row.Count); err != nil {
			chRows.Close()
			return nil, err
		}

		out.TopChannels = append(out.TopChannels, row)
	}

	if err := chRows.Err(); err != nil {
		chRows.Close()
		return nil, err
	}

	chRows.Close()

	mRows, err := s.db.R.QueryContext(ctx, `SELECT m.author_id, COUNT(*) FROM messages m JOIN channels c ON c.id = m.channel_id WHERE c.server_id = ? AND m.created_at >= ? AND m.type NOT LIKE 'system_%' GROUP BY m.author_id ORDER BY 2 DESC LIMIT 10`, int64(serverID), since)
	if err != nil {
		return nil, err
	}

	var userIDs []ids.ID

	for mRows.Next() {
		var row MemberCount

		if err := mRows.Scan(&row.UserID, &row.Count); err != nil {
			mRows.Close()
			return nil, err
		}

		out.TopMembers = append(out.TopMembers, row)
		userIDs = append(userIDs, row.UserID)
	}

	if err := mRows.Err(); err != nil {
		mRows.Close()
		return nil, err
	}

	mRows.Close()

	if len(userIDs) > 0 {
		byID, err := s.UsersByIDs(ctx, userIDs)
		if err != nil {
			return nil, err
		}

		for _, row := range out.TopMembers {
			if u := byID[row.UserID]; u != nil {
				out.Users = append(out.Users, u.Public())
			}
		}
	}

	return out, nil
}

// RSVPCounts is how an event's RSVPs split.
type RSVPCounts struct {
	Going      int64 `json:"going"`
	Interested int64 `json:"interested"`
	NotGoing   int64 `json:"not_going"`
}

// ServerEvent is a scheduled event on a server. EndsAt is 0 for none, and
// ChannelID is zero for none; MyRSVP is "" until the caller answers.
type ServerEvent struct {
	ID          ids.ID     `json:"id"`
	ServerID    ids.ID     `json:"server_id"`
	CreatorID   ids.ID     `json:"creator_id"`
	Title       string     `json:"title"`
	Description string     `json:"description"`
	StartsAt    int64      `json:"starts_at"`
	EndsAt      int64      `json:"ends_at"`
	ChannelID   ids.ID     `json:"channel_id"`
	CreatedAt   int64      `json:"created_at"`
	RSVP        RSVPCounts `json:"rsvp"`
	MyRSVP      string     `json:"my_rsvp"`
}

func scanServerEvent(r rowScanner) (*ServerEvent, error) {
	var ev ServerEvent
	var ends, ch sql.NullInt64

	if err := r.Scan(&ev.ID, &ev.ServerID, &ev.CreatorID, &ev.Title, &ev.Description, &ev.StartsAt, &ends, &ch, &ev.CreatedAt); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}

		return nil, err
	}

	if ends.Valid {
		ev.EndsAt = ends.Int64
	}

	if ch.Valid {
		ev.ChannelID = ids.ID(ch.Int64)
	}

	return &ev, nil
}

const serverEventCols = `id, server_id, creator_id, title, description, starts_at, ends_at, channel_id, created_at`

// serverEventByID loads one event.
func (s *Store) serverEventByID(ctx context.Context, id ids.ID) (*ServerEvent, error) {
	return scanServerEvent(s.db.R.QueryRowContext(ctx, `SELECT `+serverEventCols+` FROM server_events WHERE id = ?`, int64(id)))
}

// eventRSVPCounts is one event's RSVP split, read straight from the table.
func (s *Store) eventRSVPCounts(ctx context.Context, eventID ids.ID) (RSVPCounts, error) {
	var counts RSVPCounts

	rows, err := s.db.R.QueryContext(ctx, `SELECT status, COUNT(*) FROM server_event_rsvps WHERE event_id = ? GROUP BY status`, int64(eventID))
	if err != nil {
		return counts, err
	}

	defer rows.Close()

	for rows.Next() {
		var status string
		var n int64

		if err := rows.Scan(&status, &n); err != nil {
			return counts, err
		}

		switch status {
		case "going":
			counts.Going = n
		case "interested":
			counts.Interested = n
		case "not_going":
			counts.NotGoing = n
		}
	}

	return counts, rows.Err()
}

// ListServerEvents is a server's events, soonest first, each with its RSVP
// split and the caller's own answer. Past events stay listed, so the page
// can show what already happened.
func (s *Store) ListServerEvents(ctx context.Context, serverID, meID ids.ID) ([]*ServerEvent, error) {
	rows, err := s.db.R.QueryContext(ctx, `SELECT `+serverEventCols+` FROM server_events WHERE server_id = ? ORDER BY starts_at ASC LIMIT 100`, int64(serverID))
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	out := []*ServerEvent{}

	for rows.Next() {
		ev, err := scanServerEvent(rows)
		if err != nil {
			return nil, err
		}

		out = append(out, ev)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	if len(out) == 0 {
		return out, nil
	}

	// the RSVP split for every event at once, and the caller's own answers
	ids := make([]ids.ID, 0, len(out))
	for _, ev := range out {
		ids = append(ids, ev.ID)
	}

	countRows, err := s.db.R.QueryContext(ctx, `SELECT event_id, status, COUNT(*) FROM server_event_rsvps WHERE event_id IN (`+placeholders(len(ids))+`) GROUP BY event_id, status`, idArgs(ids)...)
	if err != nil {
		return nil, err
	}

	counts := map[ids.ID]RSVPCounts{}

	for countRows.Next() {
		var eventID ids.ID
		var status string
		var n int64

		if err := countRows.Scan(&eventID, &status, &n); err != nil {
			countRows.Close()
			return nil, err
		}

		c := counts[eventID]

		switch status {
		case "going":
			c.Going = n
		case "interested":
			c.Interested = n
		case "not_going":
			c.NotGoing = n
		}

		counts[eventID] = c
	}

	if err := countRows.Err(); err != nil {
		countRows.Close()
		return nil, err
	}

	countRows.Close()

	mineRows, err := s.db.R.QueryContext(ctx, `SELECT event_id, status FROM server_event_rsvps WHERE user_id = ? AND event_id IN (`+placeholders(len(ids))+`)`, append([]any{int64(meID)}, idArgs(ids)...)...)
	if err != nil {
		return nil, err
	}

	mine := map[ids.ID]string{}

	for mineRows.Next() {
		var eventID ids.ID
		var status string

		if err := mineRows.Scan(&eventID, &status); err != nil {
			mineRows.Close()
			return nil, err
		}

		mine[eventID] = status
	}

	if err := mineRows.Err(); err != nil {
		mineRows.Close()
		return nil, err
	}

	mineRows.Close()

	for _, ev := range out {
		ev.RSVP = counts[ev.ID]
		ev.MyRSVP = mine[ev.ID]
	}

	return out, nil
}

// CreateServerEvent makes an event. endsAt 0 means no end, and a zero
// channelID means no channel.
func (s *Store) CreateServerEvent(ctx context.Context, serverID, creatorID ids.ID, title, description string, startsAt, endsAt int64, channelID ids.ID) (*ServerEvent, error) {
	ev := &ServerEvent{
		ID:          ids.New(),
		ServerID:    serverID,
		CreatorID:   creatorID,
		Title:       title,
		Description: description,
		StartsAt:    startsAt,
		CreatedAt:   time.Now().UnixMilli(),
	}

	var ends any
	if endsAt != 0 {
		ends = endsAt
		ev.EndsAt = endsAt
	}

	var ch any
	if !channelID.IsZero() {
		ch = int64(channelID)
		ev.ChannelID = channelID
	}

	if _, err := s.db.W.ExecContext(ctx, `INSERT INTO server_events (id, server_id, creator_id, title, description, starts_at, ends_at, channel_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)`, int64(ev.ID), int64(serverID), int64(creatorID), title, description, startsAt, ends, ch, ev.CreatedAt); err != nil {
		return nil, err
	}

	return ev, nil
}

// UpdateServerEvent rewrites an event. An event of another server is not
// found, not forbidden: the caller must not learn it is there.
func (s *Store) UpdateServerEvent(ctx context.Context, serverID, eventID ids.ID, title, description string, startsAt, endsAt int64, channelID ids.ID) (*ServerEvent, error) {
	var ends any
	if endsAt != 0 {
		ends = endsAt
	}

	var ch any
	if !channelID.IsZero() {
		ch = int64(channelID)
	}

	res, err := s.db.W.ExecContext(ctx, `UPDATE server_events SET title = ?, description = ?, starts_at = ?, ends_at = ?, channel_id = ? WHERE id = ? AND server_id = ?`, title, description, startsAt, ends, ch, int64(eventID), int64(serverID))
	if err != nil {
		return nil, err
	}

	n, err := res.RowsAffected()
	if err != nil {
		return nil, err
	}

	if n == 0 {
		return nil, ErrNotFound
	}

	return s.serverEventByID(ctx, eventID)
}

// DeleteServerEvent takes an event and its RSVPs out together.
func (s *Store) DeleteServerEvent(ctx context.Context, serverID, eventID ids.ID) error {
	return s.Tx(ctx, func(tx *db.Tx) error {
		if _, err := tx.ExecContext(ctx, `DELETE FROM server_event_rsvps WHERE event_id = ?`, int64(eventID)); err != nil {
			return err
		}

		res, err := tx.ExecContext(ctx, `DELETE FROM server_events WHERE id = ? AND server_id = ?`, int64(eventID), int64(serverID))
		if err != nil {
			return err
		}

		n, err := res.RowsAffected()
		if err != nil {
			return err
		}

		if n == 0 {
			return ErrNotFound
		}

		return nil
	})
}

// SetEventRSVP answers an event, or changes the answer. The event must belong
// to the server in the URL. It returns the event's new RSVP split.
func (s *Store) SetEventRSVP(ctx context.Context, serverID, eventID, userID ids.ID, status string) (RSVPCounts, error) {
	var counts RSVPCounts
	now := time.Now().UnixMilli()

	err := s.Tx(ctx, func(tx *db.Tx) error {
		var owner int64

		if err := tx.QueryRowContext(ctx, `SELECT server_id FROM server_events WHERE id = ?`, int64(eventID)).Scan(&owner); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return ErrNotFound
			}

			return err
		}

		if owner != int64(serverID) {
			return ErrNotFound
		}

		if _, err := tx.ExecContext(ctx, `INSERT INTO server_event_rsvps (event_id, user_id, status, updated_at) VALUES (?,?,?,?) ON CONFLICT(event_id, user_id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`, int64(eventID), int64(userID), status, now); err != nil {
			return err
		}

		return nil
	})
	if err != nil {
		return counts, err
	}

	return s.eventRSVPCounts(ctx, eventID)
}

// ServerWelcome is a server's welcome message: the text, and the channel it
// is posted in (nil for the system channel). An empty text means no welcome.
func (s *Store) ServerWelcome(ctx context.Context, serverID ids.ID) (string, *ids.ID, error) {
	var text string
	var ch sql.NullInt64

	if err := s.db.R.QueryRowContext(ctx, `SELECT welcome_text, welcome_channel_id FROM servers WHERE id = ?`, int64(serverID)).Scan(&text, &ch); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return "", nil, ErrNotFound
		}

		return "", nil, err
	}

	return text, idPtr(ch), nil
}

// SetServerWelcome saves a server's welcome message. A nil channel means
// the system channel; an empty text turns the welcome off.
func (s *Store) SetServerWelcome(ctx context.Context, serverID ids.ID, text string, channelID *ids.ID) error {
	var ch any
	if channelID != nil {
		ch = int64(*channelID)
	}

	_, err := s.db.W.ExecContext(ctx, `UPDATE servers SET welcome_text = ?, welcome_channel_id = ? WHERE id = ?`, text, ch, int64(serverID))
	return err
}

// MemberNote is a moderator's private note on one member of a server: what
// it says, who wrote it, and when.
type MemberNote struct {
	ServerID  ids.ID `json:"server_id"`
	UserID    ids.ID `json:"user_id"`
	AuthorID  ids.ID `json:"author_id"`
	Text      string `json:"text"`
	UpdatedAt int64  `json:"updated_at"`
}

// MemberNote reads a moderator's note on a member. No note yet is an empty
// note, not an error.
func (s *Store) MemberNote(ctx context.Context, serverID, userID ids.ID) (*MemberNote, error) {
	note := &MemberNote{ServerID: serverID, UserID: userID}

	err := s.db.R.QueryRowContext(ctx, `SELECT author_id, text, updated_at FROM server_member_notes WHERE server_id = ? AND user_id = ?`, int64(serverID), int64(userID)).Scan(&note.AuthorID, &note.Text, &note.UpdatedAt)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return note, nil
		}

		return nil, err
	}

	return note, nil
}

// SetMemberNote saves a moderator's note on a member. An empty text takes
// the note out.
func (s *Store) SetMemberNote(ctx context.Context, serverID, userID, authorID ids.ID, text string) error {
	if text == "" {
		_, err := s.db.W.ExecContext(ctx, `DELETE FROM server_member_notes WHERE server_id = ? AND user_id = ?`, int64(serverID), int64(userID))
		return err
	}

	now := time.Now().UnixMilli()

	_, err := s.db.W.ExecContext(ctx, `INSERT INTO server_member_notes (server_id, user_id, author_id, text, updated_at) VALUES (?,?,?,?,?) ON CONFLICT(server_id, user_id) DO UPDATE SET author_id = excluded.author_id, text = excluded.text, updated_at = excluded.updated_at`, int64(serverID), int64(userID), int64(authorID), text, now)
	return err
}

// JoinQuestions is a server's screening questions, in the order they are asked.
func (s *Store) JoinQuestions(ctx context.Context, serverID ids.ID) ([]string, error) {
	rows, err := s.db.R.QueryContext(ctx, `SELECT question FROM server_join_questions WHERE server_id = ? ORDER BY position`, int64(serverID))
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	out := []string{}

	for rows.Next() {
		var q string

		if err := rows.Scan(&q); err != nil {
			return nil, err
		}

		out = append(out, q)
	}

	return out, rows.Err()
}

// SetJoinQuestions replaces a server's screening questions, in order.
func (s *Store) SetJoinQuestions(ctx context.Context, serverID ids.ID, questions []string) error {
	return s.Tx(ctx, func(tx *db.Tx) error {
		if _, err := tx.ExecContext(ctx, `DELETE FROM server_join_questions WHERE server_id = ?`, int64(serverID)); err != nil {
			return err
		}

		for i, q := range questions {
			if _, err := tx.ExecContext(ctx, `INSERT INTO server_join_questions (server_id, position, question) VALUES (?,?,?)`, int64(serverID), i, q); err != nil {
				return err
			}
		}

		return nil
	})
}

// JoinAnswer is one member's answer to one screening question.
type JoinAnswer struct {
	UserID    ids.ID `json:"user_id"`
	Position  int64  `json:"position"`
	Answer    string `json:"answer"`
	UpdatedAt int64  `json:"updated_at"`
}

// JoinAnswers is every answer to a server's screening questions, newest first.
func (s *Store) JoinAnswers(ctx context.Context, serverID ids.ID) ([]*JoinAnswer, error) {
	rows, err := s.db.R.QueryContext(ctx, `SELECT user_id, position, answer, updated_at FROM server_join_answers WHERE server_id = ? ORDER BY updated_at DESC LIMIT 200`, int64(serverID))
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	out := []*JoinAnswer{}

	for rows.Next() {
		var a JoinAnswer

		if err := rows.Scan(&a.UserID, &a.Position, &a.Answer, &a.UpdatedAt); err != nil {
			return nil, err
		}

		out = append(out, a)
	}

	return out, rows.Err()
}

// JoinAnswersMine is the caller's own answers to a server's screening
// questions, so the answers page can show what they already said.
func (s *Store) JoinAnswersMine(ctx context.Context, serverID, userID ids.ID) ([]*JoinAnswer, error) {
	rows, err := s.db.R.QueryContext(ctx, `SELECT user_id, position, answer, updated_at FROM server_join_answers WHERE server_id = ? AND user_id = ? ORDER BY position`, int64(serverID), int64(userID))
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	out := []*JoinAnswer{}

	for rows.Next() {
		var a JoinAnswer

		if err := rows.Scan(&a.UserID, &a.Position, &a.Answer, &a.UpdatedAt); err != nil {
			return nil, err
		}

		out = append(out, a)
	}

	return out, rows.Err()
}

// JoinAnswerInput is one answer as a member sends it.
type JoinAnswerInput struct {
	Position int64
	Answer   string
}

// SaveJoinAnswers replaces a member's answers to a server's screening
// questions. An answer to a question that is not set is left out by the
// caller; this only stores what it is given.
func (s *Store) SaveJoinAnswers(ctx context.Context, serverID, userID ids.ID, answers []JoinAnswerInput) error {
	now := time.Now().UnixMilli()

	return s.Tx(ctx, func(tx *db.Tx) error {
		if _, err := tx.ExecContext(ctx, `DELETE FROM server_join_answers WHERE server_id = ? AND user_id = ?`, int64(serverID), int64(userID)); err != nil {
			return err
		}

		for _, a := range answers {
			if _, err := tx.ExecContext(ctx, `INSERT INTO server_join_answers (server_id, user_id, position, answer, updated_at) VALUES (?,?,?,?,?)`, int64(serverID), int64(userID), a.Position, a.Answer, now); err != nil {
				return err
			}
		}

		return nil
	})
}

// RulesAcceptanceMine is when the caller accepted a server's rules, and
// whether they have at all.
func (s *Store) RulesAcceptanceMine(ctx context.Context, serverID, userID ids.ID) (int64, bool, error) {
	var at int64

	err := s.db.R.QueryRowContext(ctx, `SELECT accepted_at FROM server_rules_acceptance WHERE server_id = ? AND user_id = ?`, int64(serverID), int64(userID)).Scan(&at)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return 0, false, nil
		}

		return 0, false, err
	}

	return at, true, nil
}

// AcceptRules records that a member accepted a server's rules, now. Accepting
// again moves the time: the latest acceptance is the one that counts.
func (s *Store) AcceptRules(ctx context.Context, serverID, userID ids.ID) (int64, error) {
	now := time.Now().UnixMilli()

	_, err := s.db.W.ExecContext(ctx, `INSERT INTO server_rules_acceptance (server_id, user_id, accepted_at) VALUES (?,?,?) ON CONFLICT(server_id, user_id) DO UPDATE SET accepted_at = excluded.accepted_at`, int64(serverID), int64(userID), now)
	if err != nil {
		return 0, err
	}

	return now, nil
}

// RulesAcceptanceRow is one member and when they accepted the server's
// rules: 0 while they have not.
type RulesAcceptanceRow struct {
	UserID     ids.ID `json:"user_id"`
	AcceptedAt int64  `json:"accepted_at"`
}

// RulesAcceptanceList is a server's members and their rules acceptance: how
// many there are, how many accepted, and each member's time (capped at 200
// rows, oldest members first).
type RulesAcceptanceList struct {
	Total    int64                `json:"total"`
	Accepted int64                `json:"accepted"`
	Rows     []RulesAcceptanceRow `json:"rows"`
	Users    []PublicUser         `json:"users"`
}

// RulesAcceptanceMembers lists a server's members with their rules
// acceptance, for whoever manages the server.
func (s *Store) RulesAcceptanceMembers(ctx context.Context, serverID ids.ID) (*RulesAcceptanceList, error) {
	out := &RulesAcceptanceList{Rows: []RulesAcceptanceRow{}, Users: []PublicUser{}}

	if err := s.db.R.QueryRowContext(ctx, `SELECT COUNT(*) FROM server_members WHERE server_id = ?`, int64(serverID)).Scan(&out.Total); err != nil {
		return nil, err
	}

	if err := s.db.R.QueryRowContext(ctx, `SELECT COUNT(*) FROM server_rules_acceptance WHERE server_id = ?`, int64(serverID)).Scan(&out.Accepted); err != nil {
		return nil, err
	}

	rows, err := s.db.R.QueryContext(ctx, `SELECT m.user_id, a.accepted_at FROM server_members m LEFT JOIN server_rules_acceptance a ON a.server_id = m.server_id AND a.user_id = m.user_id WHERE m.server_id = ? ORDER BY m.joined_at LIMIT 200`, int64(serverID))
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	var userIDs []ids.ID

	for rows.Next() {
		var row RulesAcceptanceRow
		var at sql.NullInt64

		if err := rows.Scan(&row.UserID, &at); err != nil {
			return nil, err
		}

		if at.Valid {
			row.AcceptedAt = at.Int64
		}

		out.Rows = append(out.Rows, row)
		userIDs = append(userIDs, row.UserID)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	if len(userIDs) > 0 {
		byID, err := s.UsersByIDs(ctx, userIDs)
		if err != nil {
			return nil, err
		}

		for _, id := range userIDs {
			if u := byID[id]; u != nil {
				out.Users = append(out.Users, u.Public())
			}
		}
	}

	return out, nil
}
