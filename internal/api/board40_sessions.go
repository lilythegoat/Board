package api

import (
	"net/http"

	"evilion.xyz/chat/internal/auth"
)

// handleLoginHistory lists where this account has signed in from: the
// addresses in user_ips, most recently used first. The sessions endpoint
// (handleSessions) says which devices are signed in now; this one says
// where the account has been, including addresses whose sessions are gone.
// Registered in authRoutes (auth_handlers.go); no migration: user_ips has
// existed since migration 0035.
func (s *Server) handleLoginHistory(w http.ResponseWriter, r *http.Request) {
	u := auth.UserFrom(r.Context())
	list, err := s.Store.UserIPsByUser(r.Context(), u.ID)
	if err != nil {
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, list)
}
