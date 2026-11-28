package store

import (
	"context"

	"evilion.xyz/chat/internal/ids"
)

// UserIP is one address an account has signed in or been active from, with
// when it was first and last seen there. The rows are written by
// RecordUserIP (user_ips.go) at sign-in and refreshed while a session is
// used from that address; there is no user agent per row, so the device a
// sign-in came from is the session's, not this row's.
type UserIP struct {
	IP          string `json:"ip"`
	FirstSeenAt int64  `json:"first_seen_at"`
	LastSeenAt  int64  `json:"last_seen_at"`
}

// UserIPsByUser lists a user's addresses, most recently used first. Kept to
// the newest 50: the table keeps 180 days of addresses, and a page of sign-in
// history is the recent ones, not every address the account ever had.
func (s *Store) UserIPsByUser(ctx context.Context, userID ids.ID) ([]UserIP, error) {
	rows, err := s.db.R.QueryContext(ctx, `SELECT ip, first_seen_at, last_seen_at FROM user_ips WHERE user_id = ? ORDER BY last_seen_at DESC LIMIT 50`, int64(userID))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []UserIP{}
	for rows.Next() {
		var row UserIP
		if err := rows.Scan(&row.IP, &row.FirstSeenAt, &row.LastSeenAt); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}
