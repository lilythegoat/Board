package api

import (
	"net/http"
	"sync"
	"time"

	"evilion.xyz/chat/internal/auth"
	"evilion.xyz/chat/internal/ids"
	"evilion.xyz/chat/internal/store"
)

// Voice effects: a soundboard sound, or an emoji reaction, played to
// everyone in a call. The sounds are the app's own short sounds
// (web/src/lib/sounds.ts), and each listener hears them through their own
// sound pack, volume and switched-off list — the server only says which
// sound, and who played it. Nothing is stored: the event is the whole
// feature, and a device that was not in the call when it happened hears
// nothing, as it should.

// boardSounds are the sounds the soundboard plays. The call tones are left
// out: a ring or a dialling tone would say someone is calling.
var boardSounds = map[string]bool{
	"message": true, "mention": true, "friend": true,
	"join": true, "leave": true,
	"mute": true, "unmute": true, "deafen": true, "undeafen": true,
	"shareStart": true, "shareStop": true,
}

// callEmojis are the reactions a call takes.
var callEmojis = map[string]bool{
	"👍": true, "❤️": true, "😂": true, "🎉": true,
	"👏": true, "🔥": true, "😮": true, "😢": true,
}

// fxLast is when each account last sent a sound or a reaction, per kind, so
// one account cannot flood a call with either.
var fxMu sync.Mutex
var fxLast = map[ids.ID]map[string]int64{}

// fxCooldownMs is how long an account waits between two sounds, and between
// two reactions, of its own.
const fxCooldownMs = 3000

// fxAllow says whether an account may send one more of a kind now, and
// remembers it when it may.
func fxAllow(uid ids.ID, kind string, cooldownMs int64) bool {
	fxMu.Lock()
	defer fxMu.Unlock()
	now := time.Now().UnixMilli()
	byKind := fxLast[uid]
	if byKind == nil {
		byKind = map[string]int64{}
		fxLast[uid] = byKind
	}
	if last, ok := byKind[kind]; ok && now-last < cooldownMs {
		return false
	}
	byKind[kind] = now
	return true
}

// voiceChannel is the channel of the call the caller is in, from the id in
// the path: the call itself is the authority, so a guest in the call is in
// too, and nobody outside it can play at a call they cannot hear.
func (s *Server) voiceChannel(w http.ResponseWriter, r *http.Request) (*store.Channel, *store.User, bool) {
	me := auth.UserFrom(r.Context())
	id, err := ids.Parse(r.PathValue("id"))
	if err != nil {
		WriteError(w, ErrNotFound)
		return nil, nil, false
	}
	st, ok := s.Voice.Get(me.ID)
	if !ok || st.ChannelID != id {
		WriteError(w, E(http.StatusBadRequest, "not_in_voice", "Join the call first."))
		return nil, nil, false
	}
	ch, err := s.Store.ChannelByID(r.Context(), id)
	if err != nil {
		WriteError(w, ErrNotFound)
		return nil, nil, false
	}
	return ch, me, true
}

// handleVoiceSoundboard plays one of the app's sounds to everyone else in
// the call. The caller plays it on their own device once this answers, so
// they are left out of the broadcast rather than hear it twice.
func (s *Server) handleVoiceSoundboard(w http.ResponseWriter, r *http.Request) {
	ch, me, ok := s.voiceChannel(w, r)
	if !ok {
		return
	}
	var req struct {
		Sound string `json:"sound"`
	}
	if err := ReadJSON(w, r, &req, 1<<10); err != nil {
		WriteError(w, err)
		return
	}
	if !boardSounds[req.Sound] {
		WriteError(w, E(http.StatusBadRequest, "invalid_sound", "That is not a sound the soundboard plays."))
		return
	}
	if !fxAllow(me.ID, "soundboard", fxCooldownMs) {
		WriteError(w, E(http.StatusTooManyRequests, "too_fast", "One sound every few seconds."))
		return
	}
	s.Bcast.EmitUsers(withoutID(s.voiceAudience(r.Context(), ch), me.ID), "voice_soundboard", map[string]any{"channel_id": ch.ID, "user_id": me.ID, "sound": req.Sound})
	w.WriteHeader(http.StatusNoContent)
}

// handleVoiceReaction sends one emoji burst to everyone else in the call.
// The caller's own device shows it at once, so they are left out of the
// broadcast rather than see it twice.
func (s *Server) handleVoiceReaction(w http.ResponseWriter, r *http.Request) {
	ch, me, ok := s.voiceChannel(w, r)
	if !ok {
		return
	}
	var req struct {
		Emoji string `json:"emoji"`
	}
	if err := ReadJSON(w, r, &req, 1<<10); err != nil {
		WriteError(w, err)
		return
	}
	if !callEmojis[req.Emoji] {
		WriteError(w, E(http.StatusBadRequest, "invalid_emoji", "That is not a reaction a call takes."))
		return
	}
	if !fxAllow(me.ID, "reaction", 1500) {
		WriteError(w, E(http.StatusTooManyRequests, "too_fast", "Slow down a little."))
		return
	}
	s.Bcast.EmitUsers(withoutID(s.voiceAudience(r.Context(), ch), me.ID), "voice_reaction", map[string]any{"channel_id": ch.ID, "user_id": me.ID, "emoji": req.Emoji})
	w.WriteHeader(http.StatusNoContent)
}
