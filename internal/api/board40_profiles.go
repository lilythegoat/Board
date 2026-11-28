package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"unicode/utf8"

	"evilion.xyz/chat/internal/auth"
	"evilion.xyz/chat/internal/ids"
	"evilion.xyz/chat/internal/store"
)

// Board 40 batch 3 (Profiles & social): birthdays, a profile song, a
// favorite server, close friends and friend suggestions. Registered in
// internal/api/groups.go (routeGroups), next to boardPlusRoutes.
func (s *Server) board40ProfilesRoutes(mux *http.ServeMux) {
	mux.Handle("GET /api/v1/users/@me/profile-extras", s.authed(s.handleProfileExtrasMe))
	mux.Handle("PATCH /api/v1/users/@me/profile-extras", s.authed(s.handleProfileExtrasMePatch))
	mux.Handle("GET /api/v1/users/{id}/profile-extras", s.authed(s.handleProfileExtrasOf))
	mux.Handle("GET /api/v1/users/@me/friends/birthdays", s.authed(s.handleFriendBirthdays))
	mux.Handle("GET /api/v1/users/@me/friends/suggestions", s.authed(s.handleFriendSuggestions))
	mux.Handle("POST /api/v1/users/@me/friends/{id}/close", s.authed(s.handleCloseFriend))
	mux.Handle("DELETE /api/v1/users/@me/friends/{id}/close", s.authed(s.handleCloseFriend))
}

// The most a profile song's title says, in runes; a song link is a plain
// address, so it stays well inside the request body on its own.
const (
	maxProfileSongTitle = 100
	maxProfileSongURL   = 2000
)

// extrasView is an account's profile extras as clients see them: the
// birthday as month and day (0 and 0 for none), the song or null, and the
// favorite server's id or null.
func extrasView(e *store.ProfileExtras) map[string]any {
	var fav any
	if e.FavoriteServerID != 0 {
		fav = e.FavoriteServerID.String()
	}
	return map[string]any{"birthday_month": e.BirthdayMonth, "birthday_day": e.BirthdayDay, "profile_song": e.Song, "favorite_server_id": fav}
}

// handleProfileExtrasMe is the caller's own profile extras.
func (s *Server) handleProfileExtrasMe(w http.ResponseWriter, r *http.Request) {
	e, err := s.Store.ProfileExtras(r.Context(), auth.UserFrom(r.Context()).ID)
	if err != nil {
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, extrasView(e))
}

// handleProfileExtrasMePatch changes the caller's profile extras. Each
// piece is on its own: a birthday is a month and a day together (0 and 0
// clears it), a song is a title with a link (null clears it), and a favorite
// server is an id (null clears it). Nothing here is broadcast: friends see
// the new pieces the next time they open the profile, as they do a bio.
func (s *Server) handleProfileExtrasMePatch(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFrom(r.Context())
	var raw map[string]json.RawMessage
	if err := ReadJSON(w, r, &raw, 8<<10); err != nil {
		WriteError(w, err)
		return
	}
	bad := func(code, msg string) { WriteError(w, E(http.StatusBadRequest, code, msg)) }
	ctx := r.Context()

	// The birthday is read first, over the top of what is already set, so
	// changing only the month keeps the day.
	if _, ok := raw["birthday_month"]; ok || raw["birthday_day"] != nil {
		e, err := s.Store.ProfileExtras(ctx, me.ID)
		if err != nil {
			WriteError(w, err)
			return
		}
		month, day := int(e.BirthdayMonth), int(e.BirthdayDay)
		clear := false
		if v, ok := raw["birthday_month"]; ok {
			if string(v) == "null" {
				clear = true
			} else if err := json.Unmarshal(v, &month); err != nil || month < 0 || month > 12 {
				bad("invalid_birthday", "birthday_month is 1 to 12, or null to clear the birthday.")
				return
			}
		}
		if v, ok := raw["birthday_day"]; ok {
			if string(v) == "null" {
				clear = true
			} else if err := json.Unmarshal(v, &day); err != nil || day < 0 || day > 31 {
				bad("invalid_birthday", "birthday_day is 1 to 31, or null to clear the birthday.")
				return
			}
		}
		// Null on either half clears the birthday as a whole: a birthday
		// is a pair, and half of one is none of one.
		if clear {
			month, day = 0, 0
		}
		if (month == 0) != (day == 0) || (month != 0 && !store.ValidBirthday(month, day)) {
			bad("invalid_birthday", "A birthday is a month from 1 to 12 and a day that month has.")
			return
		}
		if err := s.Store.SetBirthday(ctx, me.ID, month, day); err != nil {
			WriteError(w, err)
			return
		}
	}

	if v, ok := raw["profile_song"]; ok {
		if string(v) == "null" {
			if err := s.Store.SetProfileSong(ctx, me.ID, "", ""); err != nil {
				WriteError(w, err)
				return
			}
		} else {
			var song struct {
				Title string `json:"title"`
				URL   string `json:"url"`
			}
			if err := json.Unmarshal(v, &song); err != nil {
				bad("invalid_song", "profile_song is a title and a link, or null.")
				return
			}
			song.Title = strings.TrimSpace(song.Title)
			song.URL = strings.TrimSpace(song.URL)
			if song.Title == "" || utf8.RuneCountInString(song.Title) > maxProfileSongTitle {
				bad("invalid_song", "A profile song's title is 1 to 100 characters.")
				return
			}
			if len(song.URL) == 0 || len(song.URL) > maxProfileSongURL || !profileSongURLOK(song.URL) {
				bad("invalid_song", "A profile song's link is an http:// or https:// address.")
				return
			}
			if err := s.Store.SetProfileSong(ctx, me.ID, song.Title, song.URL); err != nil {
				WriteError(w, err)
				return
			}
		}
	}

	if v, ok := raw["favorite_server_id"]; ok {
		var fav ids.ID
		if string(v) != "null" {
			if err := json.Unmarshal(v, &fav); err != nil {
				var str string
				if err := json.Unmarshal(v, &str); err != nil {
					bad("invalid_server", "favorite_server_id is a server id, or null.")
					return
				}
				id, err := ids.Parse(str)
				if err != nil {
					bad("invalid_server", "favorite_server_id is a server id, or null.")
					return
				}
				fav = id
			}
		}
		if err := s.Store.SetFavoriteServer(ctx, me.ID, fav); err != nil {
			if errors.Is(err, store.ErrNotServerMember) {
				bad("invalid_server", "Your favorite server is one you are in.")
				return
			}
			WriteError(w, err)
			return
		}
	}

	e, err := s.Store.ProfileExtras(ctx, me.ID)
	if err != nil {
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, extrasView(e))
}

// profileSongURLOK reports whether a profile song's link is a plain
// http(s) address, the same rule an activity's destination follows
// (lib/activity.ts): no other scheme, and no username or password in it.
func profileSongURLOK(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil {
		return false
	}
	return true
}

// handleProfileExtrasOf is someone else's profile extras: the birthday as
// month and day only (never a year), the song, and the favorite server.
func (s *Server) handleProfileExtrasOf(w http.ResponseWriter, r *http.Request) {
	id, ok := parseUserID(r)
	if !ok {
		WriteError(w, ErrNotFound)
		return
	}
	if _, err := s.Store.UserByID(r.Context(), id); err != nil {
		WriteError(w, err)
		return
	}
	e, err := s.Store.ProfileExtras(r.Context(), id)
	if err != nil {
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, extrasView(e))
}

// handleFriendBirthdays is the birthdays of the caller's friends in the
// next 30 days, soonest first.
func (s *Server) handleFriendBirthdays(w http.ResponseWriter, r *http.Request) {
	list, err := s.Store.FriendBirthdays(r.Context(), auth.UserFrom(r.Context()).ID, 30)
	if err != nil {
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"birthdays": list})
}

// handleFriendSuggestions is the people the caller shares servers with but
// is not friends with yet, with how many servers they share, best first.
func (s *Server) handleFriendSuggestions(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFrom(r.Context())
	list, err := s.Store.FriendSuggestions(r.Context(), me.ID, 10)
	if err != nil {
		WriteError(w, err)
		return
	}
	targets := make([]ids.ID, 0, len(list))
	for _, sg := range list {
		targets = append(targets, sg.UserID)
	}
	users, err := s.Store.UsersByIDs(r.Context(), targets)
	if err != nil {
		WriteError(w, err)
		return
	}
	out := []map[string]any{}
	for _, sg := range list {
		if u := users[sg.UserID]; u != nil {
			out = append(out, map[string]any{"user": u.Public(), "shared_servers": sg.SharedServers})
		}
	}
	WriteJSON(w, http.StatusOK, map[string]any{"suggestions": out})
}

// handleCloseFriend stars (POST) or unstars (DELETE) a friend. The star is
// the caller's own: it pins the friend to the top of their list, and only
// their list. The updated relationship goes back to the caller the way a
// nickname change does.
func (s *Server) handleCloseFriend(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFrom(r.Context())
	id, err := ids.Parse(r.PathValue("id"))
	if err != nil {
		WriteError(w, ErrNotFound)
		return
	}
	rel, err := s.Store.Relationship(r.Context(), me.ID, id)
	if err != nil || rel.Type != "friend" {
		WriteError(w, E(http.StatusNotFound, "not_friend", "You are not friends with that user."))
		return
	}
	target, err := s.Store.UserByID(r.Context(), id)
	if err != nil || target.Flags&store.FlagDeleted != 0 {
		WriteError(w, E(http.StatusNotFound, "not_friend", "You are not friends with that user."))
		return
	}
	if err := s.Store.SetCloseFriend(r.Context(), me.ID, id, r.Method == http.MethodPost); err != nil {
		WriteError(w, err)
		return
	}
	s.emitRelationshipTo(r, me, target)
	rel, err = s.Store.Relationship(r.Context(), me.ID, id)
	if err != nil {
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, rel.View(target.Public()))
}
