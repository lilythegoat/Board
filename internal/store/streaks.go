package store

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"evilion.xyz/chat/internal/db"
	"evilion.xyz/chat/internal/ids"
)

// DM streaks: a Snapchat-style streak for a 1:1 friend DM, shown Xbox-style
// (a flame, a number, and a 7-day checkmark row). A streak counts the
// consecutive days both friends messaged in the DM. It lives or dies on a
// 24-hour clock: if 24 hours pass with no message from either side, the
// streak resets to 0 (checked lazily on read and enforced on the next
// message). The counter caps at StreakMaxDays, and at that count both
// friends earn the "365 Day Streak" badge, granted by the system, which
// stays even if the streak later breaks. Days are UTC days; the server and
// both friends share the one clock, so nobody's timezone moves the line.

// StreakMaxDays is the most a DM streak counts to.
const StreakMaxDays = 365

// streakExpiry is how long a DM can go quiet before its streak dies.
const streakExpiry = 24 * time.Hour

// streakMilestones are the counts worth cheering when a streak reaches them.
var streakMilestones = []int{7, 30, 100}

// StreakDay is one day of the streak's week row: whether both friends
// messaged that day.
type StreakDay struct {
	Day  string `json:"day"`
	Both bool   `json:"both"`
}

// DMStreak is a 1:1 DM's streak as clients see it.
type DMStreak struct {
	ChannelID ids.ID `json:"channel_id"`
	// Count is the streak in days, 0 when there is none.
	Count int `json:"count"`
	// LastDay is the last UTC day both friends messaged, "" when none yet.
	LastDay string `json:"last_day"`
	// ExpiresAt is when the streak dies without another message, in
	// milliseconds since the epoch; 0 when nothing has been said yet.
	ExpiresAt int64 `json:"expires_at"`
	// Days is the last 7 UTC days, oldest first, for the week row.
	Days []StreakDay `json:"days"`
	// Milestone is the count this update reached, 0 when none: 7, 30, 100
	// or 365.
	Milestone int `json:"milestone,omitempty"`
	// BadgeGranted is true when this update earned both friends the
	// 365 Day Streak badge.
	BadgeGranted bool `json:"badge_granted,omitempty"`
}

func streakDay(t time.Time) string { return t.Format("2006-01-02") }

// dmStreakPair is the two people in a 1:1 DM, lower id first.
func (s *Store) dmStreakPair(ctx context.Context, channelID ids.ID) (lo, hi ids.ID, ok bool, err error) {
	var typ string
	if err := s.db.R.QueryRowContext(ctx, `SELECT type FROM channels WHERE id = ?`, int64(channelID)).Scan(&typ); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return 0, 0, false, nil
		}
		return 0, 0, false, err
	}
	// streaks are for 1:1 DMs only: not groups, not subchats, not servers
	if typ != "dm" {
		return 0, 0, false, nil
	}
	rows, err := s.db.R.QueryContext(ctx, `SELECT user_id FROM dm_participants WHERE channel_id = ? ORDER BY user_id`, int64(channelID))
	if err != nil {
		return 0, 0, false, err
	}
	defer rows.Close()
	var pair []ids.ID
	for rows.Next() {
		var u int64
		if err := rows.Scan(&u); err != nil {
			return 0, 0, false, err
		}
		pair = append(pair, ids.ID(u))
	}
	if err := rows.Err(); err != nil {
		return 0, 0, false, err
	}
	if len(pair) != 2 {
		return 0, 0, false, nil
	}
	return pair[0], pair[1], true, nil
}

// dmStreakDays reads, for one DM, which of the last 7 UTC days both friends
// messaged, oldest first.
func dmStreakDays(ctx context.Context, q interface {
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
}, channelID ids.ID, lo, hi ids.ID, now time.Time) ([]StreakDay, error) {
	from := streakDay(now.AddDate(0, 0, -6))
	rows, err := q.QueryContext(ctx, `SELECT user_id, day FROM dm_streak_days WHERE channel_id = ? AND day >= ?`, int64(channelID), from)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	sent := map[string]map[ids.ID]bool{}
	for rows.Next() {
		var u int64
		var day string
		if err := rows.Scan(&u, &day); err != nil {
			return nil, err
		}
		if sent[day] == nil {
			sent[day] = map[ids.ID]bool{}
		}
		sent[day][ids.ID(u)] = true
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	days := make([]StreakDay, 0, 7)
	for i := 6; i >= 0; i-- {
		day := streakDay(now.AddDate(0, 0, -i))
		both := sent[day] != nil && sent[day][lo] && sent[day][hi]
		days = append(days, StreakDay{Day: day, Both: both})
	}
	return days, nil
}

// DMStreak reads one DM's streak. A streak quiet for over 24 hours reads as
// 0, even before any new message enforces it.
func (s *Store) DMStreak(ctx context.Context, channelID ids.ID) (*DMStreak, error) {
	lo, hi, ok, err := s.dmStreakPair(ctx, channelID)
	if err != nil || !ok {
		return nil, err
	}
	now := time.Now().UTC()
	nowMs := now.UnixMilli()
	st := &DMStreak{ChannelID: channelID}
	var lastExchange int64
	err = s.db.R.QueryRowContext(ctx, `SELECT count, last_day, last_exchange_at FROM dm_streaks WHERE channel_id = ?`, int64(channelID)).Scan(&st.Count, &st.LastDay, &lastExchange)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if lastExchange > 0 {
		st.ExpiresAt = lastExchange + streakExpiry.Milliseconds()
		if nowMs-lastExchange > streakExpiry.Milliseconds() {
			// quiet for over a day: the streak is gone, whatever it counted
			st.Count = 0
		}
	}
	days, err := dmStreakDays(ctx, s.db.R, channelID, lo, hi, now)
	if err != nil {
		return nil, err
	}
	st.Days = days
	return st, nil
}

// DMStreaksForUser reads the streaks of every 1:1 DM the account is in, for
// the DM list's flames. DMs with no streak yet read as 0.
func (s *Store) DMStreaksForUser(ctx context.Context, uid ids.ID) (map[string]*DMStreak, error) {
	out := map[string]*DMStreak{}
	rows, err := s.db.R.QueryContext(ctx, `SELECT c.id FROM channels c WHERE c.type = 'dm' AND EXISTS (SELECT 1 FROM dm_participants p WHERE p.channel_id = c.id AND p.user_id = ? AND p.hidden = 0)`, int64(uid))
	if err != nil {
		return nil, err
	}
	var idsList []ids.ID
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, err
		}
		idsList = append(idsList, ids.ID(id))
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for _, id := range idsList {
		st, err := s.DMStreak(ctx, id)
		if err != nil {
			return nil, err
		}
		out[id.String()] = st
	}
	return out, nil
}

// RecordDMStreak records a message sent in a 1:1 DM and works out what it
// does to the streak. A message after 24 quiet hours restarts from 0; a day
// both friends messaged grows the streak by one, capped at StreakMaxDays;
// reaching a milestone (or 365, which earns both friends the badge) is
// reported on the returned streak so the sender's app can cheer it.
func (s *Store) RecordDMStreak(ctx context.Context, channelID, senderID ids.ID) (*DMStreak, error) {
	lo, hi, ok, err := s.dmStreakPair(ctx, channelID)
	if err != nil || !ok {
		return nil, err
	}
	other := lo
	if senderID == lo {
		other = hi
	}
	now := time.Now().UTC()
	nowMs := now.UnixMilli()
	today := streakDay(now)
	yesterday := streakDay(now.AddDate(0, 0, -1))
	var st *DMStreak
	err = s.Tx(ctx, func(tx *db.Tx) error {
		st = &DMStreak{ChannelID: channelID}
		var lastExchange int64
		qerr := tx.QueryRowContext(ctx, `SELECT count, last_day, last_exchange_at FROM dm_streaks WHERE channel_id = ?`, int64(channelID)).Scan(&st.Count, &st.LastDay, &lastExchange)
		if qerr != nil && !errors.Is(qerr, sql.ErrNoRows) {
			return qerr
		}
		prev := st.Count
		broke := lastExchange > 0 && nowMs-lastExchange > streakExpiry.Milliseconds()
		if broke {
			// quiet for over a day: the old streak is gone, and its days
			// with it, so the new one starts clean
			st.Count = 0
			st.LastDay = ""
			if _, err := tx.ExecContext(ctx, `DELETE FROM dm_streak_days WHERE channel_id = ?`, int64(channelID)); err != nil {
				return err
			}
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO dm_streak_days (channel_id, user_id, day) VALUES (?,?,?) ON CONFLICT DO NOTHING`, int64(channelID), int64(senderID), today); err != nil {
			return err
		}
		var otherToday int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM dm_streak_days WHERE channel_id = ? AND user_id = ? AND day = ?`, int64(channelID), int64(other), today).Scan(&otherToday); err != nil {
			return err
		}
		if otherToday > 0 && st.LastDay != today {
			// both friends messaged today: the streak grows, or starts
			// again at one when yesterday was not a shared day
			if st.LastDay == yesterday && !broke {
				st.Count++
			} else {
				st.Count = 1
			}
			if st.Count > StreakMaxDays {
				st.Count = StreakMaxDays
			}
			st.LastDay = today
			for _, m := range streakMilestones {
				if st.Count == m && prev < m {
					st.Milestone = m
				}
			}
			if st.Count == StreakMaxDays && prev < StreakMaxDays {
				// 365 days: both friends earn the badge, granted by the
				// system itself (granted_by 0), and it is never taken back
				for _, uid := range []ids.ID{lo, hi} {
					if _, err := tx.ExecContext(ctx, `INSERT INTO user_badges (user_id, badge, granted_by, granted_at) VALUES (?,?,?,?) ON CONFLICT DO NOTHING`, int64(uid), BadgeStreak365, 0, nowMs); err != nil {
						return err
					}
				}
				st.Milestone = StreakMaxDays
				st.BadgeGranted = true
			}
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO dm_streaks (channel_id, count, last_day, last_exchange_at) VALUES (?,?,?,?) ON CONFLICT(channel_id) DO UPDATE SET count = excluded.count, last_day = excluded.last_day, last_exchange_at = excluded.last_exchange_at`, int64(channelID), st.Count, st.LastDay, nowMs); err != nil {
			return err
		}
		// the week row only ever looks back 7 days, plus one for the edge
		if _, err := tx.ExecContext(ctx, `DELETE FROM dm_streak_days WHERE channel_id = ? AND day < ?`, int64(channelID), streakDay(now.AddDate(0, 0, -8))); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	st.ExpiresAt = nowMs + streakExpiry.Milliseconds()
	days, err := dmStreakDays(ctx, s.db.R, channelID, lo, hi, now)
	if err != nil {
		return nil, err
	}
	st.Days = days
	return st, nil
}
