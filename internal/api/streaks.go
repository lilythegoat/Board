package api

import (
	"context"
	"net/http"

	"evilion.xyz/chat/internal/auth"
	"evilion.xyz/chat/internal/ids"
)

// DM streaks: a Snapchat-style streak for a 1:1 friend DM, shown Xbox-style
// (a flame, a number, and a 7-day checkmark row). The streak itself lives
// or dies on a 24-hour clock (store/streaks.go); this file only serves it
// and updates it when a message is sent.
func (s *Server) streakRoutes(mux *http.ServeMux) {
	mux.Handle("GET /api/v1/dm-streaks", s.authed(s.handleDMStreaks))
	mux.Handle("GET /api/v1/dm-streaks/{id}", s.authed(s.handleDMStreak))
}

// handleDMStreaks lists my 1:1 DM streaks, keyed by channel id, for the
// DM list's flames.
func (s *Server) handleDMStreaks(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFrom(r.Context())
	streaks, err := s.Store.DMStreaksForUser(r.Context(), me.ID)
	if err != nil {
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, streaks)
}

// handleDMStreak returns one 1:1 DM's streak, for its header flame and the
// week row.
func (s *Server) handleDMStreak(w http.ResponseWriter, r *http.Request) {
	ch, _ := s.channel(w, r, NeedView)
	if ch == nil {
		return
	}
	if ch.Type != "dm" {
		WriteError(w, ErrNotFound)
		return
	}
	st, err := s.Store.DMStreak(r.Context(), ch.ID)
	if err != nil {
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, st)
}

// maybeUpdateDMStreak records a message sent in a 1:1 DM and tells both
// friends the new streak live. Only message creates count, and only in
// 1:1 DMs: group DMs, subchats and servers are not streaks. A failure here
// never fails the message itself.
func (s *Server) maybeUpdateDMStreak(ctx context.Context, channelID, senderID ids.ID) {
	st, err := s.Store.RecordDMStreak(ctx, channelID, senderID)
	if err != nil || st == nil {
		return
	}
	s.Bcast.EmitChannel(channelID, "dm_streak", st)
}
