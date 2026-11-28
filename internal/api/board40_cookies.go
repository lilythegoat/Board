package api

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"evilion.xyz/chat/internal/auth"
	"evilion.xyz/chat/internal/ids"
	"evilion.xyz/chat/internal/store"
)

// Board 40, Cookies economy: Cookie rain, tipping a message, the
// transaction history, the shop's daily deal, the Cookie raffle and server
// Cookie goals. Balances are never trusted from the client: every amount
// is decided or re-derived here, from the store.
func (s *Server) board40CookiesRoutes(mux *http.ServeMux) {
	mux.Handle("GET /api/v1/cookies/history", s.authed(s.handleCookieHistory))
	mux.Handle("GET /api/v1/channels/{id}/rain", s.authed(s.handleRainActive))
	mux.Handle("POST /api/v1/cookies/rain/{id}/claim", s.authed(s.handleRainClaim))
	mux.Handle("POST /api/v1/messages/{mid}/tip", s.authed(s.handleTipMessage))
	mux.Handle("GET /api/v1/shop/deal", s.authed(s.handleShopDeal))
	mux.Handle("POST /api/v1/shop/deal/buy", s.authed(s.handleShopDealBuy))
	mux.Handle("GET /api/v1/raffles/current", s.authed(s.handleRaffleCurrent))
	mux.Handle("POST /api/v1/raffles", s.authed(s.handleRaffleCreate))
	mux.Handle("POST /api/v1/raffles/{id}/tickets", s.authed(s.handleRaffleTickets))
	mux.Handle("POST /api/v1/raffles/{id}/draw", s.authed(s.handleRaffleDraw))
	mux.Handle("GET /api/v1/servers/{id}/goal", s.authed(s.handleServerGoal))
	mux.Handle("POST /api/v1/servers/{id}/goal", s.authed(s.handleServerGoalSet))
	mux.Handle("POST /api/v1/servers/{id}/goal/donate", s.authed(s.handleServerGoalDonate))
}

// maybeSpawnCookieRain runs after a message is sent: a roll of the dice
// may drop Cookies into the channel, and everyone watching hears of it
// live. Wired from handleMessageCreate (see wiring.md).
func (s *Server) maybeSpawnCookieRain(ctx context.Context, channelID ids.ID) {
	drop, spawned, err := s.Store.SpawnCookieRain(ctx, channelID)
	if err != nil || !spawned {
		return
	}
	s.Bcast.EmitChannel(channelID, "cookie_rain", drop)
}

// handleCookieHistory is the caller's Cookie moves, newest first.
func (s *Server) handleCookieHistory(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFrom(r.Context())
	list, err := s.Store.CookieHistory(r.Context(), me.ID, 50)
	if err != nil {
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"transactions": list})
}

// handleRainActive is a channel's claimable rain drop, or null.
func (s *Server) handleRainActive(w http.ResponseWriter, r *http.Request) {
	ch, _ := s.channel(w, r, NeedView)
	if ch == nil {
		return
	}
	drop, err := s.Store.ActiveRain(r.Context(), ch.ID)
	if err != nil {
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"drop": drop})
}

// handleRainClaim claims a rain drop: the first claim wins, the rest are
// told they were too late.
func (s *Server) handleRainClaim(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFrom(r.Context())
	id, err := ids.Parse(r.PathValue("id"))
	if err != nil {
		WriteError(w, ErrNotFound)
		return
	}
	amount, balance, channelID, err := s.Store.ClaimRain(r.Context(), id, me.ID)
	if err != nil {
		if errors.Is(err, store.ErrRainGone) {
			WriteError(w, E(http.StatusBadRequest, "too_late", "Too late — someone else caught those Cookies."))
			return
		}
		WriteError(w, err)
		return
	}
	// Tell the channel who caught it, so every watching client clears the
	// drop. The winner's own client reloads its balance from the answer.
	s.Bcast.EmitChannel(channelID, "cookie_rain_claimed", map[string]any{"drop_id": id, "channel_id": channelID, "winner_id": me.ID, "amount": amount})
	WriteJSON(w, http.StatusOK, map[string]any{"amount": amount, "balance": balance, "claimed": true})
}

// handleTipMessage tips a message's author with Cookies, from the message
// menu. The owner tips from nowhere, like their gifts; everyone else tips
// from their own balance.
func (s *Server) handleTipMessage(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFrom(r.Context())
	mid, err := ids.Parse(r.PathValue("mid"))
	if err != nil {
		WriteError(w, ErrNotFound)
		return
	}
	var req struct {
		Amount int64 `json:"amount"`
	}
	if err := ReadJSON(w, r, &req, 1<<10); err != nil {
		WriteError(w, err)
		return
	}
	if req.Amount < 1 || req.Amount > store.MaxCookieTip {
		WriteError(w, E(http.StatusBadRequest, "invalid_amount", "A tip is 1 to 500 Cookies."))
		return
	}
	m, err := s.Store.MessageByID(r.Context(), mid, me.ID)
	if err != nil {
		WriteError(w, ErrNotFound)
		return
	}
	if m.AuthorID == me.ID {
		WriteError(w, E(http.StatusBadRequest, "cannot_tip_self", "You cannot tip your own message."))
		return
	}
	if strings.HasPrefix(m.Type, "system_") {
		WriteError(w, E(http.StatusBadRequest, "invalid_message", "That message cannot be tipped."))
		return
	}
	to, err := s.Store.UserByID(r.Context(), m.AuthorID)
	if err != nil {
		WriteError(w, err)
		return
	}
	if to.Flags&store.FlagDeleted != 0 || notAPerson(to) {
		WriteError(w, E(http.StatusBadRequest, "invalid_recipient", "That account cannot hold Cookies."))
		return
	}
	ownerID, _ := s.Store.InstanceOwnerID(r.Context())
	ownerUnlimited := ownerID != 0 && ownerID == me.ID
	fromBalance, toBalance, err := s.Store.TipMessage(r.Context(), me.ID, m.AuthorID, req.Amount, mid, ownerUnlimited)
	if err != nil {
		if errors.Is(err, store.ErrNotEnoughCookies) {
			WriteError(w, E(http.StatusBadRequest, "not_enough_cookies", "You do not have that many Cookies."))
			return
		}
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"balance": fromBalance, "recipient_balance": toBalance})
}

// handleShopDeal is today's discounted shop item.
func (s *Server) handleShopDeal(w http.ResponseWriter, r *http.Request) {
	deal, err := s.Store.ShopDeal(r.Context())
	if err != nil {
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, deal)
}

// handleShopDealBuy buys today's deal at its discounted price.
func (s *Server) handleShopDealBuy(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFrom(r.Context())
	balance, granted, err := s.Store.BuyShopDeal(r.Context(), me.ID)
	if err != nil {
		if errors.Is(err, store.ErrNotEnoughCookies) {
			WriteError(w, E(http.StatusBadRequest, "not_enough_cookies", "You do not have that many Cookies."))
			return
		}
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"balance": balance, "granted": granted})
}

// handleRaffleCurrent is the open raffle, or null, with ticket counts.
func (s *Server) handleRaffleCurrent(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFrom(r.Context())
	raffle, err := s.Store.CurrentRaffle(r.Context())
	if err != nil {
		WriteError(w, err)
		return
	}
	if raffle == nil {
		WriteJSON(w, http.StatusOK, map[string]any{"raffle": nil})
		return
	}
	st, err := s.Store.RaffleStateOf(r.Context(), raffle.ID, me.ID)
	if err != nil {
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, st)
}

// handleRaffleCreate starts a raffle, or returns the one already open.
func (s *Server) handleRaffleCreate(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFrom(r.Context())
	raffle, err := s.Store.CreateRaffle(r.Context(), me.ID)
	if err != nil {
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, raffle)
}

// handleRaffleTickets buys tickets in a raffle.
func (s *Server) handleRaffleTickets(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFrom(r.Context())
	id, err := ids.Parse(r.PathValue("id"))
	if err != nil {
		WriteError(w, ErrNotFound)
		return
	}
	var req struct {
		Count int64 `json:"count"`
	}
	if err := ReadJSON(w, r, &req, 1<<10); err != nil {
		WriteError(w, err)
		return
	}
	if req.Count < 1 || req.Count > store.MaxRaffleTickets {
		WriteError(w, E(http.StatusBadRequest, "invalid_count", "Buy 1 to 10 tickets at a time."))
		return
	}
	balance, pot, err := s.Store.BuyRaffleTickets(r.Context(), id, me.ID, req.Count)
	if err != nil {
		if errors.Is(err, store.ErrNoRaffle) {
			WriteError(w, ErrNotFound)
			return
		}
		if errors.Is(err, store.ErrTooManyTickets) {
			WriteError(w, E(http.StatusBadRequest, "too_many_tickets", "One account holds at most 10 tickets in a raffle."))
			return
		}
		if errors.Is(err, store.ErrNotEnoughCookies) {
			WriteError(w, E(http.StatusBadRequest, "not_enough_cookies", "You do not have that many Cookies."))
			return
		}
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"balance": balance, "pot": pot})
}

// handleRaffleDraw draws a raffle that has ended: one winner takes the pot.
func (s *Server) handleRaffleDraw(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFrom(r.Context())
	id, err := ids.Parse(r.PathValue("id"))
	if err != nil {
		WriteError(w, ErrNotFound)
		return
	}
	raffle, err := s.Store.DrawRaffle(r.Context(), id, me.ID)
	if err != nil {
		if errors.Is(err, store.ErrNoRaffle) {
			WriteError(w, ErrNotFound)
			return
		}
		if errors.Is(err, store.ErrRaffleNotReady) {
			WriteError(w, E(http.StatusBadRequest, "raffle_not_ready", "This raffle has not ended yet."))
			return
		}
		if errors.Is(err, store.ErrRaffleAlreadyDrawn) {
			WriteError(w, E(http.StatusBadRequest, "raffle_drawn", "This raffle was already drawn."))
			return
		}
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, raffle)
}

// handleServerGoal is a server's Cookie goal, or null when none is set.
func (s *Server) handleServerGoal(w http.ResponseWriter, r *http.Request) {
	id, err := ids.Parse(r.PathValue("id"))
	if err != nil {
		WriteError(w, ErrNotFound)
		return
	}
	if _, err := s.Store.ServerByID(r.Context(), id); err != nil {
		WriteError(w, ErrNotFound)
		return
	}
	goal, err := s.Store.ServerGoalOf(r.Context(), id)
	if err != nil {
		if errors.Is(err, store.ErrNoGoal) {
			WriteJSON(w, http.StatusOK, map[string]any{"goal": nil})
			return
		}
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"goal": goal})
}

// handleServerGoalSet sets a server's Cookie goal. The owner only.
func (s *Server) handleServerGoalSet(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFrom(r.Context())
	id, err := ids.Parse(r.PathValue("id"))
	if err != nil {
		WriteError(w, ErrNotFound)
		return
	}
	var req struct {
		Target int64 `json:"target"`
	}
	if err := ReadJSON(w, r, &req, 1<<10); err != nil {
		WriteError(w, err)
		return
	}
	if req.Target < 100 || req.Target > 1000000 {
		WriteError(w, E(http.StatusBadRequest, "invalid_target", "A goal is 100 to 1,000,000 Cookies."))
		return
	}
	goal, err := s.Store.SetServerGoal(r.Context(), id, me.ID, req.Target)
	if err != nil {
		if errors.Is(err, store.ErrNotOwner) {
			WriteError(w, E(http.StatusForbidden, "not_server_owner", "Only the server owner sets the Cookie goal."))
			return
		}
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"goal": goal})
}

// handleServerGoalDonate donates Cookies toward a server's goal.
func (s *Server) handleServerGoalDonate(w http.ResponseWriter, r *http.Request) {
	me := auth.UserFrom(r.Context())
	id, err := ids.Parse(r.PathValue("id"))
	if err != nil {
		WriteError(w, ErrNotFound)
		return
	}
	var req struct {
		Amount int64 `json:"amount"`
	}
	if err := ReadJSON(w, r, &req, 1<<10); err != nil {
		WriteError(w, err)
		return
	}
	if req.Amount < 1 || req.Amount > store.MaxCookieGift {
		WriteError(w, E(http.StatusBadRequest, "invalid_amount", "A donation is 1 to 10,000 Cookies."))
		return
	}
	goal, balance, err := s.Store.DonateToGoal(r.Context(), id, me.ID, req.Amount)
	if err != nil {
		if errors.Is(err, store.ErrNoGoal) {
			WriteError(w, ErrNotFound)
			return
		}
		if errors.Is(err, store.ErrNotMember) {
			WriteError(w, E(http.StatusForbidden, "not_a_member", "You are not a member of this server."))
			return
		}
		if errors.Is(err, store.ErrNotEnoughCookies) {
			WriteError(w, E(http.StatusBadRequest, "not_enough_cookies", "You do not have that many Cookies."))
			return
		}
		WriteError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"goal": goal, "balance": balance})
}
