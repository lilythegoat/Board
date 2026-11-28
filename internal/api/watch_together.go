package api

import (
	"context"
	"net/http"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"evilion.xyz/chat/internal/ids"
	"evilion.xyz/chat/internal/store"
)

// Watch together: a shared YouTube queue for a voice channel. Anyone in the
// call can add a video, play one from the queue, or take one out, and
// everyone in the call sees the same queue at once. The queue lives on the
// server, in memory, so it survives every device reloading; a restart of
// the server starts it empty again. Playback itself is not synced — each
// device plays the current video through its own proxied player
// (internal/api/youtube_proxy.go), so YouTube never learns who is watching.
// No migration: there is nothing to keep past a restart.

// watchQueueItem is one video in a call's queue.
type watchQueueItem struct {
	VideoID string `json:"video_id"`
	Title   string `json:"title"`
	AddedBy ids.ID `json:"added_by"`
	AddedAt int64  `json:"added_at"`
}

// watchQueueState is a call's queue and what is playing from it.
type watchQueueState struct {
	Queue   []watchQueueItem  `json:"queue"`
	Current *watchQueueItem   `json:"current"`
}

// maxWatchQueue is how many videos one call's queue holds.
const maxWatchQueue = 50

// maxWatchTitle is how long a queue title may be, in characters.
const maxWatchTitle = 200

// watchMu guards watchQueues.
var watchMu sync.Mutex
var watchQueues = map[ids.ID]*watchQueueState{}

// watchLocked is a channel's queue, made when there is none, while watchMu
// is held.
func watchLocked(id ids.ID) *watchQueueState {
	q := watchQueues[id]
	if q == nil {
		q = &watchQueueState{Queue: []watchQueueItem{}}
		watchQueues[id] = q
	}
	return q
}

// snapshotLocked copies a queue, while watchMu is held, so what is sent out
// cannot change under it.
func snapshotLocked(q *watchQueueState) watchQueueState {
	out := watchQueueState{Queue: append([]watchQueueItem(nil), q.Queue...)}
	if q.Current != nil {
		cur := *q.Current
		out.Current = &cur
	}
	return out
}

// broadcastWatch tells everyone who can see the channel the queue as it now
// stands, so every device in the call shows the same one.
func (s *Server) broadcastWatch(ctx context.Context, ch *store.Channel) {
	watchMu.Lock()
	st := snapshotLocked(watchLocked(ch.ID))
	watchMu.Unlock()
	s.Bcast.EmitUsers(s.voiceAudience(ctx, ch), "watch_queue", map[string]any{"channel_id": ch.ID, "queue": st.Queue, "current": st.Current})
}

// handleWatchGet is a call's queue and what is playing from it.
func (s *Server) handleWatchGet(w http.ResponseWriter, r *http.Request) {
	ch, _, ok := s.voiceChannel(w, r)
	if !ok {
		return
	}
	watchMu.Lock()
	st := snapshotLocked(watchLocked(ch.ID))
	watchMu.Unlock()
	WriteJSON(w, http.StatusOK, st)
}

// handleWatchAdd queues a YouTube video in a call.
func (s *Server) handleWatchAdd(w http.ResponseWriter, r *http.Request) {
	ch, me, ok := s.voiceChannel(w, r)
	if !ok {
		return
	}
	var req struct {
		VideoID string `json:"video_id"`
		Title   string `json:"title"`
	}
	if err := ReadJSON(w, r, &req, 1<<10); err != nil {
		WriteError(w, err)
		return
	}
	if !ytVideoID.MatchString(req.VideoID) {
		WriteError(w, E(http.StatusBadRequest, "invalid_video", "That is not a YouTube video."))
		return
	}
	title := strings.TrimSpace(req.Title)
	if utf8.RuneCountInString(title) > maxWatchTitle {
		title = string([]rune(title)[:maxWatchTitle])
	}
	watchMu.Lock()
	q := watchLocked(ch.ID)
	for _, it := range q.Queue {
		if it.VideoID == req.VideoID {
			watchMu.Unlock()
			WriteError(w, E(http.StatusBadRequest, "already_queued", "That video is already in the queue."))
			return
		}
	}
	if len(q.Queue) >= maxWatchQueue {
		watchMu.Unlock()
		WriteError(w, E(http.StatusBadRequest, "queue_full", "The queue is full. Take a video out to add another."))
		return
	}
	q.Queue = append(q.Queue, watchQueueItem{VideoID: req.VideoID, Title: title, AddedBy: me.ID, AddedAt: time.Now().UnixMilli()})
	if q.Current == nil {
		// the first video in is the one playing, so a queue never sits with
		// videos in it and nothing to watch
		cur := q.Queue[0]
		q.Current = &cur
	}
	st := snapshotLocked(q)
	watchMu.Unlock()
	s.broadcastWatch(r.Context(), ch)
	WriteJSON(w, http.StatusOK, st)
}

// handleWatchPlay plays one of the queue's videos in a call.
func (s *Server) handleWatchPlay(w http.ResponseWriter, r *http.Request) {
	ch, _, ok := s.voiceChannel(w, r)
	if !ok {
		return
	}
	var req struct {
		VideoID string `json:"video_id"`
	}
	if err := ReadJSON(w, r, &req, 1<<10); err != nil {
		WriteError(w, err)
		return
	}
	watchMu.Lock()
	q := watchLocked(ch.ID)
	var found *watchQueueItem
	for i := range q.Queue {
		if q.Queue[i].VideoID == req.VideoID {
			found = &q.Queue[i]
			break
		}
	}
	if found == nil {
		watchMu.Unlock()
		WriteError(w, E(http.StatusNotFound, "not_queued", "That video is not in the queue."))
		return
	}
	cur := *found
	q.Current = &cur
	st := snapshotLocked(q)
	watchMu.Unlock()
	s.broadcastWatch(r.Context(), ch)
	WriteJSON(w, http.StatusOK, st)
}

// handleWatchRemove takes a video out of a call's queue. Taking out the one
// playing moves on to the first one left, or to nothing.
func (s *Server) handleWatchRemove(w http.ResponseWriter, r *http.Request) {
	ch, _, ok := s.voiceChannel(w, r)
	if !ok {
		return
	}
	videoID := r.PathValue("videoId")
	if !ytVideoID.MatchString(videoID) {
		WriteError(w, ErrNotFound)
		return
	}
	watchMu.Lock()
	q := watchLocked(ch.ID)
	at := -1
	for i := range q.Queue {
		if q.Queue[i].VideoID == videoID {
			at = i
			break
		}
	}
	if at < 0 {
		watchMu.Unlock()
		WriteError(w, E(http.StatusNotFound, "not_queued", "That video is not in the queue."))
		return
	}
	wasCurrent := q.Current != nil && q.Current.VideoID == videoID
	q.Queue = append(q.Queue[:at], q.Queue[at+1:]...)
	if wasCurrent {
		if len(q.Queue) > 0 {
			cur := q.Queue[0]
			q.Current = &cur
		} else {
			q.Current = nil
		}
	}
	st := snapshotLocked(q)
	watchMu.Unlock()
	s.broadcastWatch(r.Context(), ch)
	WriteJSON(w, http.StatusOK, st)
}
