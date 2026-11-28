package api

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"evilion.xyz/chat/internal/ids"
	"evilion.xyz/chat/internal/perms"
	"evilion.xyz/chat/internal/store"
)

// Board 40 (Servers): insights, scheduled events and RSVPs, a custom welcome
// message, moderator notes on members, join questions and their answers, and
// per-member rules acceptance.
//
// The welcome message is posted by postServerWelcome, which joined()
// (internal/api/server_handlers.go) calls after the system_join message; see
// wiring.md for the two lines. The voice channel user limit needs no endpoint:
// the limit already lives on the channel row, and the enforcement is a
// client guard (web/src/voice/limit.ts) plus a server-side check in the
// voice_state handler; see wiring.md.

func (s *Server) board40ServersRoutes(mux *http.ServeMux) {
	mux.Handle("GET /api/v1/servers/{id}/insights", s.authed(s.handleServerInsights))
	mux.Handle("GET /api/v1/servers/{id}/events", s.authed(s.handleServerEvents))
	mux.Handle("POST /api/v1/servers/{id}/events", s.authed(s.handleServerEventCreate))
	mux.Handle("PUT /api/v1/servers/{id}/events/{eid}", s.authed(s.handleServerEventUpdate))
	mux.Handle("DELETE /api/v1/servers/{id}/events/{eid}", s.authed(s.handleServerEventDelete))
	mux.Handle("POST /api/v1/servers/{id}/events/{eid}/rsvp", s.authed(s.handleServerEventRSVP))
	mux.Handle("GET /api/v1/servers/{id}/welcome", s.authed(s.handleServerWelcomeGet))
	mux.Handle("PUT /api/v1/servers/{id}/welcome", s.authed(s.handleServerWelcomeSet))
	mux.Handle("GET /api/v1/servers/{id}/members/{uid}/note", s.authed(s.handleMemberNoteGet))
	mux.Handle("PUT /api/v1/servers/{id}/members/{uid}/note", s.authed(s.handleMemberNoteSet))
	mux.Handle("GET /api/v1/servers/{id}/join-questions", s.authed(s.handleJoinQuestionsGet))
	mux.Handle("PUT /api/v1/servers/{id}/join-questions", s.authed(s.handleJoinQuestionsSet))
	mux.Handle("GET /api/v1/servers/{id}/join-answers", s.authed(s.handleJoinAnswersGet))
	mux.Handle("GET /api/v1/servers/{id}/join-answers/mine", s.authed(s.handleJoinAnswersMine))
	mux.Handle("POST /api/v1/servers/{id}/join-answers", s.authed(s.handleJoinAnswersSave))
	mux.Handle("GET /api/v1/servers/{id}/rules-acceptance", s.authed(s.handleRulesAcceptanceMine))
	mux.Handle("POST /api/v1/servers/{id}/rules-acceptance", s.authed(s.handleRulesAcceptanceAccept))
	mux.Handle("GET /api/v1/servers/{id}/rules-acceptance/members", s.authed(s.handleRulesAcceptanceMembers))
}

// board40Mod is whether the caller may moderate members in this server: kick
// or ban them, or manage the server.
func (s *Server) board40Mod(ctx context.Context, serverID, userID ids.ID) bool {
	p, err := s.Store.ServerPerms(ctx, serverID, userID)
	if err != nil {
		return false
	}

	return p.Has(perms.KickMembers) || p.Has(perms.BanMembers) || p.Has(perms.ManageServer)
}

// board40TextChannel is whether the channel is a text channel of this server.
func (s *Server) board40TextChannel(ctx context.Context, serverID, channelID ids.ID) bool {
	ch, err := s.Store.ChannelByID(ctx, channelID)
	if err != nil {
		return false
	}

	return ch.ServerID == serverID && ch.Type == "text"
}

// handleServerInsights is a server's growth and activity over ?days= days.
func (s *Server) handleServerInsights(w http.ResponseWriter, r *http.Request) {
	srv, _, _ := s.serverCtx(w, r, perms.ManageServer)
	if srv == nil {
		return
	}

	days := 30
	if d, err := strconv.Atoi(r.URL.Query().Get("days")); err == nil && d >= 1 && d <= 90 {
		days = d
	}

	ins, err := s.Store.ServerInsights(r.Context(), srv.ID, days)
	if err != nil {
		WriteError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, ins)
}

// handleServerEvents is a server's scheduled events, soonest first.
func (s *Server) handleServerEvents(w http.ResponseWriter, r *http.Request) {
	srv, me, _ := s.serverCtx(w, r, 0)
	if srv == nil {
		return
	}

	events, err := s.Store.ListServerEvents(r.Context(), srv.ID, me.ID)
	if err != nil {
		WriteError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, map[string]any{"events": events})
}

type board40EventReq struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	StartsAt    int64  `json:"starts_at"`
	EndsAt      int64  `json:"ends_at"`
	ChannelID   string `json:"channel_id"`
}

// board40EventBody reads and checks an event's fields. endsAt 0 means no
// end, and an empty or "0" channel means no channel.
func (s *Server) board40EventBody(w http.ResponseWriter, r *http.Request, srvID ids.ID) (title, description string, startsAt, endsAt int64, channelID ids.ID, ok bool) {
	var req board40EventReq

	if err := ReadJSON(w, r, &req, 1<<12); err != nil {
		WriteError(w, err)
		return "", "", 0, 0, ids.ID{}, false
	}

	title = strings.TrimSpace(req.Title)
	description = strings.TrimSpace(req.Description)

	if title == "" || utf8.RuneCountInString(title) > 100 {
		WriteError(w, E(http.StatusBadRequest, "invalid_title", "Give the event a title, up to 100 characters."))
		return "", "", 0, 0, ids.ID{}, false
	}

	if utf8.RuneCountInString(description) > 1000 {
		WriteError(w, E(http.StatusBadRequest, "invalid_description", "Keep the description to 1000 characters."))
		return "", "", 0, 0, ids.ID{}, false
	}

	// a minute of clock skew between the page and the server is forgiven
	if req.StartsAt < time.Now().UnixMilli()-60_000 {
		WriteError(w, E(http.StatusBadRequest, "invalid_start", "An event starts in the future."))
		return "", "", 0, 0, ids.ID{}, false
	}

	if req.EndsAt != 0 && req.EndsAt <= req.StartsAt {
		WriteError(w, E(http.StatusBadRequest, "invalid_end", "An event ends after it starts."))
		return "", "", 0, 0, ids.ID{}, false
	}

	if req.ChannelID != "" && req.ChannelID != "0" {
		ch, err := ids.Parse(req.ChannelID)
		if err != nil || !s.board40TextChannel(r.Context(), srvID, ch) {
			WriteError(w, E(http.StatusBadRequest, "invalid_channel", "Pick a text channel of this server, or none."))
			return "", "", 0, 0, ids.ID{}, false
		}

		channelID = ch
	}

	return title, description, req.StartsAt, req.EndsAt, channelID, true
}

// handleServerEventCreate makes a scheduled event.
func (s *Server) handleServerEventCreate(w http.ResponseWriter, r *http.Request) {
	srv, me, _ := s.serverCtx(w, r, perms.ManageServer)
	if srv == nil {
		return
	}

	title, description, startsAt, endsAt, channelID, ok := s.board40EventBody(w, r, srv.ID)
	if !ok {
		return
	}

	ev, err := s.Store.CreateServerEvent(r.Context(), srv.ID, me.ID, title, description, startsAt, endsAt, channelID)
	if err != nil {
		WriteError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, ev)
}

// handleServerEventUpdate rewrites a scheduled event.
func (s *Server) handleServerEventUpdate(w http.ResponseWriter, r *http.Request) {
	srv, _, _ := s.serverCtx(w, r, perms.ManageServer)
	if srv == nil {
		return
	}

	eid, err := ids.Parse(r.PathValue("eid"))
	if err != nil {
		WriteError(w, ErrNotFound)
		return
	}

	title, description, startsAt, endsAt, channelID, ok := s.board40EventBody(w, r, srv.ID)
	if !ok {
		return
	}

	ev, err := s.Store.UpdateServerEvent(r.Context(), srv.ID, eid, title, description, startsAt, endsAt, channelID)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			WriteError(w, ErrNotFound)
			return
		}

		WriteError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, ev)
}

// handleServerEventDelete takes a scheduled event out.
func (s *Server) handleServerEventDelete(w http.ResponseWriter, r *http.Request) {
	srv, _, _ := s.serverCtx(w, r, perms.ManageServer)
	if srv == nil {
		return
	}

	eid, err := ids.Parse(r.PathValue("eid"))
	if err != nil {
		WriteError(w, ErrNotFound)
		return
	}

	if err := s.Store.DeleteServerEvent(r.Context(), srv.ID, eid); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			WriteError(w, ErrNotFound)
			return
		}

		WriteError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, map[string]any{"deleted": true})
}

// handleServerEventRSVP answers a scheduled event, or changes the answer.
func (s *Server) handleServerEventRSVP(w http.ResponseWriter, r *http.Request) {
	srv, me, _ := s.serverCtx(w, r, 0)
	if srv == nil {
		return
	}

	eid, err := ids.Parse(r.PathValue("eid"))
	if err != nil {
		WriteError(w, ErrNotFound)
		return
	}

	var req struct {
		Status string `json:"status"`
	}

	if err := ReadJSON(w, r, &req, 1<<10); err != nil {
		WriteError(w, err)
		return
	}

	if req.Status != "going" && req.Status != "interested" && req.Status != "not_going" {
		WriteError(w, E(http.StatusBadRequest, "invalid_status", "Answer going, interested or not going."))
		return
	}

	counts, err := s.Store.SetEventRSVP(r.Context(), srv.ID, eid, me.ID, req.Status)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			WriteError(w, ErrNotFound)
			return
		}

		WriteError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, map[string]any{"rsvp": counts, "my_rsvp": req.Status})
}

// handleServerWelcomeGet is a server's welcome message: its text, and the
// channel it is posted in (null for the system channel).
func (s *Server) handleServerWelcomeGet(w http.ResponseWriter, r *http.Request) {
	srv, _, _ := s.serverCtx(w, r, perms.ManageServer)
	if srv == nil {
		return
	}

	text, ch, err := s.Store.ServerWelcome(r.Context(), srv.ID)
	if err != nil {
		WriteError(w, err)
		return
	}

	var channel any
	if ch != nil {
		channel = ch.String()
	}

	WriteJSON(w, http.StatusOK, map[string]any{"text": text, "channel_id": channel})
}

// handleServerWelcomeSet saves a server's welcome message. An empty text
// turns the welcome off.
func (s *Server) handleServerWelcomeSet(w http.ResponseWriter, r *http.Request) {
	srv, _, _ := s.serverCtx(w, r, perms.ManageServer)
	if srv == nil {
		return
	}

	var req struct {
		Text      string `json:"text"`
		ChannelID string `json:"channel_id"`
	}

	if err := ReadJSON(w, r, &req, 1<<12); err != nil {
		WriteError(w, err)
		return
	}

	text := strings.TrimSpace(req.Text)
	if utf8.RuneCountInString(text) > 1000 {
		WriteError(w, E(http.StatusBadRequest, "invalid_text", "Keep the welcome message to 1000 characters."))
		return
	}

	var ch *ids.ID
	if req.ChannelID != "" && req.ChannelID != "0" {
		parsed, err := ids.Parse(req.ChannelID)
		if err != nil || !s.board40TextChannel(r.Context(), srv.ID, parsed) {
			WriteError(w, E(http.StatusBadRequest, "invalid_channel", "Pick a text channel of this server, or none for the system channel."))
			return
		}

		ch = &parsed
	}

	if err := s.Store.SetServerWelcome(r.Context(), srv.ID, text, ch); err != nil {
		WriteError(w, err)
		return
	}

	var channel any
	if ch != nil {
		channel = ch.String()
	}

	WriteJSON(w, http.StatusOK, map[string]any{"text": text, "channel_id": channel})
}

// postServerWelcome posts a server's welcome message where someone just
// joined. It is best effort: a welcome that cannot be posted must not fail
// the join. {user} in the text is left for the page to draw as the new
// member's name; the message mentions them, so the page has them to draw.
func (s *Server) postServerWelcome(r *http.Request, srv *store.Server, me *store.User) {
	ctx := r.Context()

	text, welcomeCh, err := s.Store.ServerWelcome(ctx, srv.ID)
	if err != nil || strings.TrimSpace(text) == "" {
		return
	}

	chID := srv.SystemChannelID
	if welcomeCh != nil {
		chID = welcomeCh
	}

	if chID == nil {
		return
	}

	ch, err := s.Store.ChannelByID(ctx, *chID)
	if err != nil {
		return
	}

	s.systemMessage(r, ch, me.ID, "system_welcome", []ids.ID{me.ID}, nil)
}

// handleMemberNoteGet is a moderator's note on a member of the server.
func (s *Server) handleMemberNoteGet(w http.ResponseWriter, r *http.Request) {
	srv, me, _ := s.serverCtx(w, r, 0)
	if srv == nil {
		return
	}

	uid, err := ids.Parse(r.PathValue("uid"))
	if err != nil {
		WriteError(w, ErrNotFound)
		return
	}

	if !s.board40Mod(r.Context(), srv.ID, me.ID) {
		WriteError(w, E(http.StatusForbidden, "missing_permission", "Only the server's moderators read member notes."))
		return
	}

	if ok, _ := s.Store.IsMember(r.Context(), srv.ID, uid); !ok {
		WriteError(w, ErrNotFound)
		return
	}

	note, err := s.Store.MemberNote(r.Context(), srv.ID, uid)
	if err != nil {
		WriteError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, note)
}

// handleMemberNoteSet saves a moderator's note on a member. An empty text
// takes the note out.
func (s *Server) handleMemberNoteSet(w http.ResponseWriter, r *http.Request) {
	srv, me, _ := s.serverCtx(w, r, 0)
	if srv == nil {
		return
	}

	uid, err := ids.Parse(r.PathValue("uid"))
	if err != nil {
		WriteError(w, ErrNotFound)
		return
	}

	if !s.board40Mod(r.Context(), srv.ID, me.ID) {
		WriteError(w, E(http.StatusForbidden, "missing_permission", "Only the server's moderators write member notes."))
		return
	}

	if ok, _ := s.Store.IsMember(r.Context(), srv.ID, uid); !ok {
		WriteError(w, ErrNotFound)
		return
	}

	var req struct {
		Text string `json:"text"`
	}

	if err := ReadJSON(w, r, &req, 1<<12); err != nil {
		WriteError(w, err)
		return
	}

	text := strings.TrimSpace(req.Text)
	if utf8.RuneCountInString(text) > 2000 {
		WriteError(w, E(http.StatusBadRequest, "invalid_text", "Keep a note to 2000 characters."))
		return
	}

	if err := s.Store.SetMemberNote(r.Context(), srv.ID, uid, me.ID, text); err != nil {
		WriteError(w, err)
		return
	}

	note, err := s.Store.MemberNote(r.Context(), srv.ID, uid)
	if err != nil {
		WriteError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, note)
}

// handleJoinQuestionsGet is a server's screening questions, in order.
func (s *Server) handleJoinQuestionsGet(w http.ResponseWriter, r *http.Request) {
	srv, _, _ := s.serverCtx(w, r, 0)
	if srv == nil {
		return
	}

	qs, err := s.Store.JoinQuestions(r.Context(), srv.ID)
	if err != nil {
		WriteError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, map[string]any{"questions": qs})
}

// handleJoinQuestionsSet replaces a server's screening questions.
func (s *Server) handleJoinQuestionsSet(w http.ResponseWriter, r *http.Request) {
	srv, _, _ := s.serverCtx(w, r, perms.ManageServer)
	if srv == nil {
		return
	}

	var req struct {
		Questions []string `json:"questions"`
	}

	if err := ReadJSON(w, r, &req, 1<<13); err != nil {
		WriteError(w, err)
		return
	}

	qs := []string{}
	for _, q := range req.Questions {
		q = strings.TrimSpace(q)
		if q == "" {
			continue
		}

		if utf8.RuneCountInString(q) > 200 {
			WriteError(w, E(http.StatusBadRequest, "invalid_question", "Keep each question to 200 characters."))
			return
		}

		qs = append(qs, q)
	}

	if len(qs) > 3 {
		WriteError(w, E(http.StatusBadRequest, "too_many_questions", "Three questions at most."))
		return
	}

	if err := s.Store.SetJoinQuestions(r.Context(), srv.ID, qs); err != nil {
		WriteError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, map[string]any{"questions": qs})
}

// handleJoinAnswersGet is every answer to a server's screening questions,
// newest first, with the members who gave them.
func (s *Server) handleJoinAnswersGet(w http.ResponseWriter, r *http.Request) {
	srv, me, _ := s.serverCtx(w, r, 0)
	if srv == nil {
		return
	}

	if !s.board40Mod(r.Context(), srv.ID, me.ID) {
		WriteError(w, E(http.StatusForbidden, "missing_permission", "Only the server's moderators read join answers."))
		return
	}

	answers, err := s.Store.JoinAnswers(r.Context(), srv.ID)
	if err != nil {
		WriteError(w, err)
		return
	}

	set := map[ids.ID]bool{}
	var list []ids.ID

	for _, a := range answers {
		if !set[a.UserID] {
			set[a.UserID] = true
			list = append(list, a.UserID)
		}
	}

	users := []store.PublicUser{}
	if len(list) > 0 {
		byID, err := s.Store.UsersByIDs(r.Context(), list)
		if err != nil {
			WriteError(w, err)
			return
		}

		for _, id := range list {
			if u := byID[id]; u != nil {
				users = append(users, u.Public())
			}
		}
	}

	WriteJSON(w, http.StatusOK, map[string]any{"answers": answers, "users": users})
}

// handleJoinAnswersMine is the caller's own answers to a server's screening
// questions.
func (s *Server) handleJoinAnswersMine(w http.ResponseWriter, r *http.Request) {
	srv, me, _ := s.serverCtx(w, r, 0)
	if srv == nil {
		return
	}

	answers, err := s.Store.JoinAnswersMine(r.Context(), srv.ID, me.ID)
	if err != nil {
		WriteError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, map[string]any{"answers": answers})
}

// handleJoinAnswersSave saves the caller's answers to a server's screening
// questions. Answering again replaces the earlier answers.
func (s *Server) handleJoinAnswersSave(w http.ResponseWriter, r *http.Request) {
	srv, me, _ := s.serverCtx(w, r, 0)
	if srv == nil {
		return
	}

	var req struct {
		Answers []struct {
			Position int64  `json:"position"`
			Answer   string `json:"answer"`
		} `json:"answers"`
	}

	if err := ReadJSON(w, r, &req, 1<<13); err != nil {
		WriteError(w, err)
		return
	}

	qs, err := s.Store.JoinQuestions(r.Context(), srv.ID)
	if err != nil {
		WriteError(w, err)
		return
	}

	if len(qs) == 0 {
		WriteError(w, E(http.StatusBadRequest, "no_questions", "This server asks no questions."))
		return
	}

	inputs := []store.JoinAnswerInput{}
	for _, a := range req.Answers {
		if a.Position < 0 || a.Position >= int64(len(qs)) {
			continue
		}

		answer := strings.TrimSpace(a.Answer)
		if answer == "" {
			continue
		}

		if utf8.RuneCountInString(answer) > 1000 {
			WriteError(w, E(http.StatusBadRequest, "invalid_answer", "Keep each answer to 1000 characters."))
			return
		}

		inputs = append(inputs, store.JoinAnswerInput{Position: a.Position, Answer: answer})
	}

	if err := s.Store.SaveJoinAnswers(r.Context(), srv.ID, me.ID, inputs); err != nil {
		WriteError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, map[string]any{"saved": true})
}

// handleRulesAcceptanceMine is when the caller accepted a server's rules.
func (s *Server) handleRulesAcceptanceMine(w http.ResponseWriter, r *http.Request) {
	srv, me, _ := s.serverCtx(w, r, 0)
	if srv == nil {
		return
	}

	at, accepted, err := s.Store.RulesAcceptanceMine(r.Context(), srv.ID, me.ID)
	if err != nil {
		WriteError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, map[string]any{"accepted": accepted, "accepted_at": at})
}

// handleRulesAcceptanceAccept records that the caller accepted a server's rules.
func (s *Server) handleRulesAcceptanceAccept(w http.ResponseWriter, r *http.Request) {
	srv, me, _ := s.serverCtx(w, r, 0)
	if srv == nil {
		return
	}

	at, err := s.Store.AcceptRules(r.Context(), srv.ID, me.ID)
	if err != nil {
		WriteError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, map[string]any{"accepted": true, "accepted_at": at})
}

// handleRulesAcceptanceMembers is a server's members and their rules
// acceptance, for whoever manages the server.
func (s *Server) handleRulesAcceptanceMembers(w http.ResponseWriter, r *http.Request) {
	srv, _, _ := s.serverCtx(w, r, perms.ManageServer)
	if srv == nil {
		return
	}

	list, err := s.Store.RulesAcceptanceMembers(r.Context(), srv.ID)
	if err != nil {
		WriteError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, list)
}
