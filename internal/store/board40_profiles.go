package store

import (
	"context"
	"database/sql"
	"errors"
	"sort"
	"time"

	"evilion.xyz/chat/internal/ids"
)

// Board 40 batch 3 (Profiles & social): birthdays, a profile song, a
// favorite server and close friends. Like Cookies (store/cookies.go), the
// profile pieces live on the account row, so every read and write below is
// one row — no extra table to keep in step. They are deliberately kept out
// of scanUser/Public(): the profile endpoints serve them separately
// (api/board40_profiles.go), so the user row's shape never changes here.

// ErrNotServerMember is returned when a favorite server is set to a server
// the account is not in.
var ErrNotServerMember = errors.New("not a member of that server")

// ValidBirthday reports whether month and day are a real day of the year:
// 1–12 for the month, and a day that month has. 2024 is a leap year, so
// 29 February counts.
func ValidBirthday(month, day int) bool {
	if month < 1 || month > 12 || day < 1 {
		return false
	}
	t := time.Date(2024, time.Month(month), day, 0, 0, 0, 0, time.UTC)
	return int(t.Month()) == month && t.Day() == day
}

// ProfileSong is the one song an account puts on its profile: a title and a
// direct audio link. The player is the app's own AudioPlayer
// (web/src/components/chat/AudioPlayer.tsx); the server only keeps the two
// strings and checks the link is a plain http(s) address.
type ProfileSong struct {
	Title string `json:"title"`
	URL   string `json:"url"`
}

// ProfileExtras is an account's batch-3 profile pieces: the birthday
// (month and day only, never a year; 0 and 0 means none set), the profile
// song (nil when none) and the favorite server (0 when none).
type ProfileExtras struct {
	BirthdayMonth    int64        `json:"birthday_month"`
	BirthdayDay      int64        `json:"birthday_day"`
	Song             *ProfileSong `json:"profile_song"`
	FavoriteServerID ids.ID      `json:"favorite_server_id"`
}

// ProfileExtras reads an account's batch-3 profile pieces.
func (s *Store) ProfileExtras(ctx context.Context, uid ids.ID) (*ProfileExtras, error) {
	e := &ProfileExtras{}
	var title, url string
	var fav int64
	err := s.db.R.QueryRowContext(ctx, `SELECT birthday_month, birthday_day, profile_song_title, profile_song_url, favorite_server_id FROM users WHERE id = ?`, int64(uid)).Scan(&e.BirthdayMonth, &e.BirthdayDay, &title, &url, &fav)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	if title != "" {
		e.Song = &ProfileSong{Title: title, URL: url}
	}
	e.FavoriteServerID = ids.ID(fav)
	return e, nil
}

// SetBirthday sets an account's birthday, or clears it with 0 and 0.
func (s *Store) SetBirthday(ctx context.Context, uid ids.ID, month, day int) error {
	res, err := s.db.W.ExecContext(ctx, `UPDATE users SET birthday_month = ?, birthday_day = ?, updated_at = ? WHERE id = ?`, month, day, nowMs(), int64(uid))
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// SetProfileSong sets an account's profile song. An empty title clears it,
// link and all.
func (s *Store) SetProfileSong(ctx context.Context, uid ids.ID, title, url string) error {
	res, err := s.db.W.ExecContext(ctx, `UPDATE users SET profile_song_title = ?, profile_song_url = ?, updated_at = ? WHERE id = ?`, title, url, nowMs(), int64(uid))
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// SetFavoriteServer sets an account's favorite server, or clears it with 0.
// A server that is not one the account is in is refused: the widget shows
// a server the account belongs to.
func (s *Store) SetFavoriteServer(ctx context.Context, uid, serverID ids.ID) error {
	if serverID != 0 {
		in, err := s.IsMember(ctx, serverID, uid)
		if err != nil {
			return err
		}
		if !in {
			return ErrNotServerMember
		}
	}
	res, err := s.db.W.ExecContext(ctx, `UPDATE users SET favorite_server_id = ?, updated_at = ? WHERE id = ?`, int64(serverID), nowMs(), int64(uid))
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// SetCloseFriend stars or unstars a friend: starred friends pin to the top
// of the friends list. The row has to be a friendship already; starring
// someone who is not a friend is a 404, not a friendship.
func (s *Store) SetCloseFriend(ctx context.Context, uid, target ids.ID, close bool) error {
	res, err := s.db.W.ExecContext(ctx, `UPDATE relationships SET close_friend = ? WHERE user_id = ? AND target_id = ? AND type = 'friend'`, boolInt(close), int64(uid), int64(target))
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// FriendBirthday is a friend's birthday and how soon it comes: today, or
// the days until its next occurrence.
type FriendBirthday struct {
	UserID    ids.ID `json:"user_id"`
	Month     int    `json:"month"`
	Day       int    `json:"day"`
	DaysUntil int    `json:"days_until"`
	IsToday   bool   `json:"is_today"`
}

// FriendBirthdays lists the birthdays of uid's friends in the next
// withinDays days, soonest first. A birthday with no year comes round every
// year, so this year's date is used, or next year's once it has passed. A
// 29 February birthday falls on 1 March in a year without one, which the
// date arithmetic below does on its own.
func (s *Store) FriendBirthdays(ctx context.Context, uid ids.ID, withinDays int) ([]FriendBirthday, error) {
	if withinDays <= 0 || withinDays > 90 {
		withinDays = 30
	}
	rows, err := s.db.R.QueryContext(ctx, `SELECT r.target_id, u.birthday_month, u.birthday_day FROM relationships r JOIN users u ON u.id = r.target_id WHERE r.user_id = ? AND r.type = 'friend' AND u.birthday_month > 0 AND u.birthday_day > 0`, int64(uid))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	now := time.Now().UTC()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	out := []FriendBirthday{}
	for rows.Next() {
		var b FriendBirthday
		if err := rows.Scan(&b.UserID, &b.Month, &b.Day); err != nil {
			return nil, err
		}
		next := time.Date(today.Year(), time.Month(b.Month), b.Day, 0, 0, 0, 0, time.UTC)
		if next.Before(today) {
			next = time.Date(today.Year()+1, time.Month(b.Month), b.Day, 0, 0, 0, 0, time.UTC)
		}
		b.DaysUntil = int(next.Sub(today).Hours() / 24)
		b.IsToday = b.DaysUntil == 0
		if b.DaysUntil <= withinDays {
			out = append(out, b)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	sort.Slice(out, func(i, j int) bool { return out[i].DaysUntil < out[j].DaysUntil })
	return out, nil
}

// FriendSuggestion is someone uid shares servers with but is not friends
// with yet, with how many servers they share.
type FriendSuggestion struct {
	UserID        ids.ID `json:"user_id"`
	SharedServers int    `json:"shared_servers"`
}

// FriendSuggestions lists people uid shares a server with, best first by
// how many servers they share. Friends, pending requests either way,
// blocked people either way, the account itself, and accounts no person
// holds (Nexa's, webhooks') are all left out.
func (s *Store) FriendSuggestions(ctx context.Context, uid ids.ID, limit int) ([]FriendSuggestion, error) {
	if limit <= 0 || limit > 20 {
		limit = 10
	}
	rows, err := s.db.R.QueryContext(ctx, `SELECT m2.user_id, count(DISTINCT m2.server_id) AS shared FROM server_members m1 JOIN server_members m2 ON m2.server_id = m1.server_id AND m2.user_id <> ? JOIN users u ON u.id = m2.user_id WHERE m1.user_id = ? AND u.flags & ? = 0 AND NOT EXISTS (SELECT 1 FROM relationships r WHERE r.user_id = ? AND r.target_id = m2.user_id AND r.type IN ('friend', 'outgoing', 'incoming', 'blocked')) AND NOT EXISTS (SELECT 1 FROM relationships r WHERE r.user_id = m2.user_id AND r.target_id = ? AND r.type = 'blocked') GROUP BY m2.user_id ORDER BY shared DESC, u.username ASC LIMIT ?`, int64(uid), int64(uid), FlagDeleted|NotPeople, int64(uid), int64(uid), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []FriendSuggestion{}
	for rows.Next() {
		var sg FriendSuggestion
		if err := rows.Scan(&sg.UserID, &sg.SharedServers); err != nil {
			return nil, err
		}
		out = append(out, sg)
	}
	return out, rows.Err()
}
