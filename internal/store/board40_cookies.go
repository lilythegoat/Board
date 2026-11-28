package store

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"math/big"
	"strconv"
	"time"

	"evilion.xyz/chat/internal/db"
	"evilion.xyz/chat/internal/ids"
)

// Board 40, Cookies economy: Cookie rain, tipping a message, the
// transaction history, the shop's daily deal, the Cookie raffle and server
// Cookie goals. Every balance change below is one transaction, following
// the cookies.go pattern: the server decides the amount, and a failed
// move moves nothing. History is recorded going forward from this
// deploy (migration 0063); nothing before it is backfilled.

// Cookie rain: a drop appears in a channel after a message, and the first
// account to claim it takes the Cookies.
const (
	// RainChancePercent is how often a sent message starts a rain drop.
	RainChancePercent = 5
	// RainCooldown is how long a channel waits between rain drops.
	RainCooldown = 15 * time.Minute
	// RainExpiry is how long a drop stays claimable.
	RainExpiry = 5 * time.Minute
	// RainMinCookies and RainMaxCookies bound one drop's payout.
	RainMinCookies = 10
	RainMaxCookies = 50
)

// MaxCookieTip is the most Cookies one message tip can move.
const MaxCookieTip = 500

// RaffleTicketPrice is what one raffle ticket costs.
const RaffleTicketPrice = 10

// MaxRaffleTickets is how many tickets one account may hold in one raffle.
const MaxRaffleTickets = 10

// RaffleDuration is how long a raffle runs before it can be drawn.
const RaffleDuration = 24 * time.Hour

// DealDiscountPercent is what the shop's daily deal takes off.
const DealDiscountPercent = 25

// ErrRainGone is returned when a rain drop was already claimed or expired.
var ErrRainGone = errors.New("cookie rain drop already gone")

// ErrNoRaffle is returned when there is no raffle to act on.
var ErrNoRaffle = errors.New("no raffle")

// ErrRaffleNotReady is returned when a raffle is drawn before it ends.
var ErrRaffleNotReady = errors.New("raffle has not ended yet")

// ErrRaffleAlreadyDrawn is returned when a raffle is drawn twice.
var ErrRaffleAlreadyDrawn = errors.New("raffle already drawn")

// ErrTooManyTickets is returned when a raffle buy would pass the per-account cap.
var ErrTooManyTickets = errors.New("too many raffle tickets")

// ErrNoGoal is returned when a server has no Cookie goal yet.
var ErrNoGoal = errors.New("no cookie goal")

// ErrNotOwner is returned when an action needs the server's owner.
var ErrNotOwner = errors.New("not the server owner")

// CookieTxKind names one kind of Cookie move, as the history list shows it.
const (
	TxGive        = "give"
	TxReceive     = "receive"
	TxDaily       = "daily"
	TxShop        = "shop"
	TxShopDeal    = "shop_deal"
	TxTipSent     = "tip_sent"
	TxTipReceived = "tip_received"
	TxRain        = "rain"
	TxBoost       = "boost"
	TxLevelUp     = "level_up"
	TxStreak      = "streak"
	TxRaffleTicket = "raffle_ticket"
	TxRaffleWin   = "raffle_win"
	TxGoalDonate  = "goal_donate"
)

// CookieTransaction is one line of an account's Cookie history. Amount is
// signed from the account's side: positive when Cookies arrived, negative
// when they left.
type CookieTransaction struct {
	ID            ids.ID `json:"id"`
	Kind          string `json:"kind"`
	Amount        int64  `json:"amount"`
	CounterpartyID ids.ID `json:"counterparty_id"`
	RefID         int64  `json:"ref_id"`
	Note          string `json:"note"`
	CreatedAt     int64  `json:"created_at"`
}

// recordCookieTx writes one history line inside an open transaction. The
// caller owns the balance move; this only records it.
func recordCookieTx(ctx context.Context, tx *db.Tx, userID ids.ID, kind string, amount int64, counterparty ids.ID, refID int64, note string) error {
	_, err := tx.ExecContext(ctx, `INSERT INTO cookie_transactions (id, user_id, kind, amount, counterparty_id, ref_id, note, created_at) VALUES (?,?,?,?,?,?,?,?)`, int64(ids.New()), int64(userID), kind, amount, int64(counterparty), refID, note, nowMs())
	return err
}

// RecordCookieTx writes one history line on its own, for a balance move
// that already happened (the give and daily-bonus handlers record this
// way). A failed write is reported, never retried: the Cookies already
// moved, and the history is a record, not the move itself.
func (s *Store) RecordCookieTx(ctx context.Context, userID ids.ID, kind string, amount int64, counterparty ids.ID, refID int64, note string) error {
	_, err := s.db.W.ExecContext(ctx, `INSERT INTO cookie_transactions (id, user_id, kind, amount, counterparty_id, ref_id, note, created_at) VALUES (?,?,?,?,?,?,?,?)`, int64(ids.New()), int64(userID), kind, amount, int64(counterparty), refID, note, nowMs())
	return err
}

// CookieHistory is an account's Cookie moves, newest first.
func (s *Store) CookieHistory(ctx context.Context, uid ids.ID, limit int) ([]*CookieTransaction, error) {
	if limit < 1 || limit > 100 {
		limit = 50
	}
	rows, err := s.db.R.QueryContext(ctx, `SELECT id, kind, amount, counterparty_id, ref_id, note, created_at FROM cookie_transactions WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?`, int64(uid), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []*CookieTransaction{}
	for rows.Next() {
		tx := &CookieTransaction{}
		if err := rows.Scan(&tx.ID, &tx.Kind, &tx.Amount, &tx.CounterpartyID, &tx.RefID, &tx.Note, &tx.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, tx)
	}
	return out, rows.Err()
}

// RainDrop is one Cookie rain drop in a channel: claimable until it
// expires, and owned by whoever claims it first.
type RainDrop struct {
	ID        ids.ID `json:"id"`
	ChannelID ids.ID `json:"channel_id"`
	Amount    int64  `json:"amount"`
	CreatedAt int64  `json:"created_at"`
	ExpiresAt int64  `json:"expires_at"`
	ClaimedBy ids.ID `json:"claimed_by"`
	ClaimedAt int64  `json:"claimed_at"`
}

// SpawnCookieRain may start a rain drop in a channel: at most one drop per
// channel per cooldown, and only on a roll of the chance. It returns the
// drop and whether one was started.
func (s *Store) SpawnCookieRain(ctx context.Context, channelID ids.ID) (*RainDrop, bool, error) {
	now := nowMs()
	var recent int
	if err := s.db.R.QueryRowContext(ctx, `SELECT COUNT(*) FROM cookie_rain_drops WHERE channel_id = ? AND created_at > ?`, int64(channelID), now-RainCooldown.Milliseconds()).Scan(&recent); err != nil {
		return nil, false, err
	}
	if recent > 0 {
		return nil, false, nil
	}
	roll, err := rand.Int(rand.Reader, big.NewInt(100))
	if err != nil {
		return nil, false, err
	}
	if roll.Int64() >= RainChancePercent {
		return nil, false, nil
	}
	amountRoll, err := rand.Int(rand.Reader, big.NewInt(RainMaxCookies-RainMinCookies+1))
	if err != nil {
		return nil, false, err
	}
	drop := &RainDrop{
		ID:        ids.New(),
		ChannelID: channelID,
		Amount:    RainMinCookies + amountRoll.Int64(),
		CreatedAt: now,
		ExpiresAt: now + RainExpiry.Milliseconds(),
	}
	if _, err := s.db.W.ExecContext(ctx, `INSERT INTO cookie_rain_drops (id, channel_id, amount, created_at, expires_at, claimed_by, claimed_at) VALUES (?,?,?,?,?,0,0)`, int64(drop.ID), int64(channelID), drop.Amount, drop.CreatedAt, drop.ExpiresAt); err != nil {
		return nil, false, err
	}
	return drop, true, nil
}

// ActiveRain is a channel's claimable drop, or nil when there is none.
func (s *Store) ActiveRain(ctx context.Context, channelID ids.ID) (*RainDrop, error) {
	drop := &RainDrop{}
	err := s.db.R.QueryRowContext(ctx, `SELECT id, channel_id, amount, created_at, expires_at, claimed_by, claimed_at FROM cookie_rain_drops WHERE channel_id = ? AND claimed_by = 0 AND expires_at > ? ORDER BY created_at DESC LIMIT 1`, int64(channelID), nowMs()).Scan(&drop.ID, &drop.ChannelID, &drop.Amount, &drop.CreatedAt, &drop.ExpiresAt, &drop.ClaimedBy, &drop.ClaimedAt)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	return drop, nil
}

// ClaimRain takes a rain drop: one guarded update names the winner, so
// two claims at once still pay only one account, and the credit lands in
// the same transaction. It returns the amount won, the new balance, and
// the channel the drop was in (for the live "claimed" event).
func (s *Store) ClaimRain(ctx context.Context, dropID, uid ids.ID) (amount, balance int64, channelID ids.ID, err error) {
	now := nowMs()
	err = s.Tx(ctx, func(tx *db.Tx) error {
		var dropAmount int64
		if err := tx.QueryRowContext(ctx, `SELECT amount, channel_id FROM cookie_rain_drops WHERE id = ? AND claimed_by = 0 AND expires_at > ?`, int64(dropID), now).Scan(&dropAmount, &channelID); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return ErrRainGone
			}
			return err
		}
		res, err := tx.ExecContext(ctx, `UPDATE cookie_rain_drops SET claimed_by = ?, claimed_at = ? WHERE id = ? AND claimed_by = 0 AND expires_at > ?`, int64(uid), now, int64(dropID), now)
		if err != nil {
			return err
		}
		n, err := res.RowsAffected()
		if err != nil {
			return err
		}
		if n != 1 {
			return ErrRainGone
		}
		if _, err := tx.ExecContext(ctx, `UPDATE users SET cookies_balance = cookies_balance + ? WHERE id = ?`, dropAmount, int64(uid)); err != nil {
			return err
		}
		if err := recordCookieTx(ctx, tx, uid, TxRain, dropAmount, 0, int64(dropID), ""); err != nil {
			return err
		}
		amount = dropAmount
		return nil
	})
	if err != nil {
		return 0, 0, 0, err
	}
	st, err := s.CookiesState(ctx, uid)
	if err != nil {
		return 0, 0, 0, err
	}
	return amount, st.Balance, channelID, nil
}

// TipMessage moves amount Cookies from one account to a message's author,
// in one transaction: the tipper must hold that many, and a failed tip
// moves nothing. The owner holds unlimited Cookies and tips from nowhere,
// exactly like their gifts. It returns both new balances.
func (s *Store) TipMessage(ctx context.Context, from, to ids.ID, amount int64, messageID ids.ID, ownerUnlimited bool) (fromBalance, toBalance int64, err error) {
	if ownerUnlimited {
		toBalance, err = s.AddCookies(ctx, to, amount)
		if err != nil {
			return 0, 0, err
		}
		_ = s.RecordCookieTx(ctx, to, TxTipReceived, amount, from, int64(messageID), "")
		mine, err := s.CookiesState(ctx, from)
		if err != nil {
			return 0, 0, err
		}
		return mine.Balance, toBalance, nil
	}
	err = s.Tx(ctx, func(tx *db.Tx) error {
		var bal int64
		if err := tx.QueryRowContext(ctx, `SELECT cookies_balance FROM users WHERE id = ?`, int64(from)).Scan(&bal); err != nil {
			return err
		}
		if bal < amount {
			return ErrNotEnoughCookies
		}
		if _, err := tx.ExecContext(ctx, `UPDATE users SET cookies_balance = cookies_balance - ? WHERE id = ?`, amount, int64(from)); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE users SET cookies_balance = cookies_balance + ? WHERE id = ?`, amount, int64(to)); err != nil {
			return err
		}
		if err := recordCookieTx(ctx, tx, from, TxTipSent, -amount, to, int64(messageID), ""); err != nil {
			return err
		}
		if err := recordCookieTx(ctx, tx, to, TxTipReceived, amount, from, int64(messageID), ""); err != nil {
			return err
		}
		fromBalance = bal - amount
		return nil
	})
	if err != nil {
		return 0, 0, err
	}
	st, err := s.CookiesState(ctx, to)
	if err != nil {
		return 0, 0, err
	}
	return fromBalance, st.Balance, nil
}

// ShopDeal is today's discounted shop item: the same item all day, picked
// by the day, so every account sees the same deal and the server can
// re-derive the price at buy time instead of trusting the client.
type ShopDeal struct {
	Item      *ShopItem `json:"item"`
	DealPrice int64     `json:"deal_price"`
	Discount  int64     `json:"discount_percent"`
	Date      string    `json:"date"`
}

// shopDealFor picks the deal for one day from the shop's items.
func shopDealFor(items []*ShopItem, day string, dayIndex int64) *ShopDeal {
	if len(items) == 0 {
		return nil
	}
	it := items[dayIndex%int64(len(items))]
	price := it.Price * (100 - DealDiscountPercent) / 100
	if price < 1 {
		price = 1
	}
	return &ShopDeal{Item: it, DealPrice: price, Discount: DealDiscountPercent, Date: day}
}

// ShopDeal reads today's deal.
func (s *Store) ShopDeal(ctx context.Context) (*ShopDeal, error) {
	items, err := s.ShopList(ctx)
	if err != nil {
		return nil, err
	}
	if len(items) == 0 {
		return nil, ErrNotFound
	}
	now := time.Now().UTC()
	return shopDealFor(items, now.Format("2006-01-02"), now.Unix()/86400), nil
}

// BuyShopDeal buys today's deal at its discounted price: the price is
// re-derived here, never taken from the client, and the grant is the
// shop's own (a badge becomes an event badge, anything else a wearable
// frame, worn at once), in the same transaction as the payment.
func (s *Store) BuyShopDeal(ctx context.Context, uid ids.ID) (balance int64, granted string, err error) {
	deal, err := s.ShopDeal(ctx)
	if err != nil {
		return 0, "", err
	}
	err = s.Tx(ctx, func(tx *db.Tx) error {
		var bal int64
		if err := tx.QueryRowContext(ctx, `SELECT cookies_balance FROM users WHERE id = ?`, int64(uid)).Scan(&bal); err != nil {
			return err
		}
		if bal < deal.DealPrice {
			return ErrNotEnoughCookies
		}
		if _, err := tx.ExecContext(ctx, `UPDATE users SET cookies_balance = cookies_balance - ? WHERE id = ?`, deal.DealPrice, int64(uid)); err != nil {
			return err
		}
		balance = bal - deal.DealPrice
		now := nowMs()
		if deal.Item.Kind == "badge" {
			granted = "event:" + strconv.FormatInt(deal.Item.BadgeID, 10)
			if _, err := tx.ExecContext(ctx, `INSERT INTO user_badges (user_id, badge, granted_by, granted_at) VALUES (?,?,?,?) ON CONFLICT(user_id, badge) DO NOTHING`, int64(uid), granted, int64(uid), now); err != nil {
				return err
			}
			granted = deal.Item.Name
		} else {
			id := ids.New()
			if _, err := tx.ExecContext(ctx, `INSERT INTO avatar_items (id, owner_id, name, emoji, color, created_at) VALUES (?,?,?,?,?,?)`, int64(id), int64(uid), deal.Item.Name, deal.Item.Emoji, deal.Item.FrameColor, now); err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx, `UPDATE user_avatar_items SET equipped = 0 WHERE user_id = ?`, int64(uid)); err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx, `INSERT INTO user_avatar_items (user_id, item_id, equipped) VALUES (?,?,1)`, int64(uid), int64(id)); err != nil {
				return err
			}
			granted = deal.Item.Name
		}
		return recordCookieTx(ctx, tx, uid, TxShopDeal, -deal.DealPrice, 0, deal.Item.ID, deal.Item.Name)
	})
	return balance, granted, err
}

// Raffle is one Cookie raffle: tickets go into the pot, and the draw pays
// the whole pot to one ticket holder.
type Raffle struct {
	ID          ids.ID `json:"id"`
	TicketPrice int64  `json:"ticket_price"`
	Status      string `json:"status"`
	Pot         int64  `json:"pot"`
	WinnerID    ids.ID `json:"winner_id"`
	CreatedAt   int64  `json:"created_at"`
	EndsAt      int64  `json:"ends_at"`
	DrawnAt     int64  `json:"drawn_at"`
}

// RaffleState is a raffle plus how many tickets the caller holds.
type RaffleState struct {
	Raffle     *Raffle `json:"raffle"`
	MyTickets  int64   `json:"my_tickets"`
	TotalTickets int64 `json:"total_tickets"`
}

func scanRaffle(row *sql.Row) (*Raffle, error) {
	r := &Raffle{}
	if err := row.Scan(&r.ID, &r.TicketPrice, &r.Status, &r.Pot, &r.WinnerID, &r.CreatedAt, &r.EndsAt, &r.DrawnAt); err != nil {
		return nil, err
	}
	return r, nil
}

const raffleCols = `id, ticket_price, status, pot, winner_id, created_at, ends_at, drawn_at`

// CurrentRaffle is the open raffle, or nil when none is running.
func (s *Store) CurrentRaffle(ctx context.Context) (*Raffle, error) {
	r, err := scanRaffle(s.db.R.QueryRowContext(ctx, `SELECT `+raffleCols+` FROM cookie_raffles WHERE status = 'open' ORDER BY created_at DESC LIMIT 1`))
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	return r, nil
}

// RaffleStateOf is a raffle plus ticket counts, for one account.
func (s *Store) RaffleStateOf(ctx context.Context, raffleID, uid ids.ID) (*RaffleState, error) {
	r, err := scanRaffle(s.db.R.QueryRowContext(ctx, `SELECT `+raffleCols+` FROM cookie_raffles WHERE id = ?`, int64(raffleID)))
	if err != nil {
		return nil, err
	}
	var mine, total int64
	if err := s.db.R.QueryRowContext(ctx, `SELECT COUNT(*) FROM cookie_raffle_tickets WHERE raffle_id = ? AND user_id = ?`, int64(raffleID), int64(uid)).Scan(&mine); err != nil {
		return nil, err
	}
	if err := s.db.R.QueryRowContext(ctx, `SELECT COUNT(*) FROM cookie_raffle_tickets WHERE raffle_id = ?`, int64(raffleID)).Scan(&total); err != nil {
		return nil, err
	}
	return &RaffleState{Raffle: r, MyTickets: mine, TotalTickets: total}, nil
}

// CreateRaffle starts a raffle that runs a day, or returns the one already
// open: only one runs at a time.
func (s *Store) CreateRaffle(ctx context.Context, uid ids.ID) (*Raffle, error) {
	open, err := s.CurrentRaffle(ctx)
	if err != nil {
		return nil, err
	}
	if open != nil {
		return open, nil
	}
	now := nowMs()
	r := &Raffle{ID: ids.New(), TicketPrice: RaffleTicketPrice, Status: "open", Pot: 0, CreatedAt: now, EndsAt: now + RaffleDuration.Milliseconds()}
	if _, err := s.db.W.ExecContext(ctx, `INSERT INTO cookie_raffles (id, ticket_price, status, pot, winner_id, created_at, ends_at, drawn_at) VALUES (?,?,?,?,0,?,?,0)`, int64(r.ID), r.TicketPrice, r.Status, 0, r.CreatedAt, r.EndsAt); err != nil {
		return nil, err
	}
	return r, nil
}

// BuyRaffleTickets buys count tickets in one raffle: the price leaves
// the balance in the same transaction that grows the pot, and one account
// holds at most ten tickets per raffle.
func (s *Store) BuyRaffleTickets(ctx context.Context, raffleID, uid ids.ID, count int64) (balance int64, pot int64, err error) {
	if count < 1 || count > MaxRaffleTickets {
		return 0, 0, errors.New("buy 1 to 10 tickets at a time")
	}
	err = s.Tx(ctx, func(tx *db.Tx) error {
		var potNow int64
		if err := tx.QueryRowContext(ctx, `SELECT pot FROM cookie_raffles WHERE id = ? AND status = 'open'`, int64(raffleID)).Scan(&potNow); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return ErrNoRaffle
			}
			return err
		}
		var mine int64
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM cookie_raffle_tickets WHERE raffle_id = ? AND user_id = ?`, int64(raffleID), int64(uid)).Scan(&mine); err != nil {
			return err
		}
		if mine+count > MaxRaffleTickets {
			return ErrTooManyTickets
		}
		price := RaffleTicketPrice * count
		var bal int64
		if err := tx.QueryRowContext(ctx, `SELECT cookies_balance FROM users WHERE id = ?`, int64(uid)).Scan(&bal); err != nil {
			return err
		}
		if bal < price {
			return ErrNotEnoughCookies
		}
		if _, err := tx.ExecContext(ctx, `UPDATE users SET cookies_balance = cookies_balance - ? WHERE id = ?`, price, int64(uid)); err != nil {
			return err
		}
		now := nowMs()
		for i := int64(0); i < count; i++ {
			if _, err := tx.ExecContext(ctx, `INSERT INTO cookie_raffle_tickets (id, raffle_id, user_id, created_at) VALUES (?,?,?,?)`, int64(ids.New()), int64(raffleID), int64(uid), now); err != nil {
				return err
			}
		}
		if _, err := tx.ExecContext(ctx, `UPDATE cookie_raffles SET pot = pot + ? WHERE id = ?`, price, int64(raffleID)); err != nil {
			return err
		}
		if err := recordCookieTx(ctx, tx, uid, TxRaffleTicket, -price, 0, int64(raffleID), ""); err != nil {
			return err
		}
		balance = bal - price
		pot = potNow + price
		return nil
	})
	return balance, pot, err
}

// DrawRaffle draws one raffle once it has ended: one guarded update
// closes it, so two draws at once still pay one winner, and the pot moves
// in the same transaction. A raffle with no tickets closes with no winner.
func (s *Store) DrawRaffle(ctx context.Context, raffleID, uid ids.ID) (*Raffle, error) {
	now := nowMs()
	var drawn *Raffle
	err := s.Tx(ctx, func(tx *db.Tx) error {
		r := &Raffle{}
		if err := tx.QueryRowContext(ctx, `SELECT `+raffleCols+` FROM cookie_raffles WHERE id = ? AND status = 'open'`, int64(raffleID)).Scan(&r.ID, &r.TicketPrice, &r.Status, &r.Pot, &r.WinnerID, &r.CreatedAt, &r.EndsAt, &r.DrawnAt); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return ErrNoRaffle
			}
			return err
		}
		if r.EndsAt > now {
			return ErrRaffleNotReady
		}
		res, err := tx.ExecContext(ctx, `UPDATE cookie_raffles SET status = 'drawn', drawn_at = ? WHERE id = ? AND status = 'open'`, now, int64(r.ID))
		if err != nil {
			return err
		}
		n, err := res.RowsAffected()
		if err != nil {
			return err
		}
		if n != 1 {
			return ErrRaffleAlreadyDrawn
		}
		r.Status = "drawn"
		r.DrawnAt = now
		rows, err := tx.QueryContext(ctx, `SELECT user_id FROM cookie_raffle_tickets WHERE raffle_id = ? ORDER BY created_at ASC, id ASC`, int64(r.ID))
		if err != nil {
			return err
		}
		var holders []ids.ID
		for rows.Next() {
			var holder ids.ID
			if err := rows.Scan(&holder); err != nil {
				rows.Close()
				return err
			}
			holders = append(holders, holder)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		if len(holders) == 0 || r.Pot <= 0 {
			drawn = r
			return nil
		}
		pick, err := rand.Int(rand.Reader, big.NewInt(int64(len(holders))))
		if err != nil {
			return err
		}
		winner := holders[pick.Int64()]
		if _, err := tx.ExecContext(ctx, `UPDATE cookie_raffles SET winner_id = ? WHERE id = ?`, int64(winner), int64(r.ID)); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE users SET cookies_balance = cookies_balance + ? WHERE id = ?`, r.Pot, int64(winner)); err != nil {
			return err
		}
		if err := recordCookieTx(ctx, tx, winner, TxRaffleWin, r.Pot, 0, int64(r.ID), ""); err != nil {
			return err
		}
		r.WinnerID = winner
		drawn = r
		return nil
	})
	if err != nil {
		return nil, err
	}
	return drawn, nil
}

// ServerGoal is a server's Cookie goal: what the owner set, how much
// members have donated toward it, and how many donated.
type ServerGoal struct {
	ServerID    ids.ID `json:"server_id"`
	Target      int64  `json:"target"`
	Raised      int64  `json:"raised"`
	Donors      int64  `json:"donors"`
	CreatedBy   ids.ID `json:"created_by"`
	CreatedAt   int64  `json:"created_at"`
	CompletedAt int64  `json:"completed_at"`
}

// ServerGoalOf reads a server's goal, or ErrNoGoal when none is set.
func (s *Store) ServerGoalOf(ctx context.Context, serverID ids.ID) (*ServerGoal, error) {
	g := &ServerGoal{}
	err := s.db.R.QueryRowContext(ctx, `SELECT server_id, target, raised, created_by, created_at, completed_at FROM server_cookie_goals WHERE server_id = ?`, int64(serverID)).Scan(&g.ServerID, &g.Target, &g.Raised, &g.CreatedBy, &g.CreatedAt, &g.CompletedAt)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNoGoal
		}
		return nil, err
	}
	if err := s.db.R.QueryRowContext(ctx, `SELECT COUNT(DISTINCT user_id) FROM server_cookie_donations WHERE server_id = ?`, int64(serverID)).Scan(&g.Donors); err != nil {
		return nil, err
	}
	return g, nil
}

// SetServerGoal sets (or replaces) a server's Cookie goal. Only the
// server's owner may set it; replacing the target keeps what members
// already donated.
func (s *Store) SetServerGoal(ctx context.Context, serverID, uid ids.ID, target int64) (*ServerGoal, error) {
	srv, err := s.ServerByID(ctx, serverID)
	if err != nil {
		return nil, err
	}
	if srv.OwnerID != uid {
		return nil, ErrNotOwner
	}
	now := nowMs()
	if _, err := s.db.W.ExecContext(ctx, `INSERT INTO server_cookie_goals (server_id, target, raised, created_by, created_at, completed_at) VALUES (?,?,0,?,?,0) ON CONFLICT(server_id) DO UPDATE SET target = excluded.target`, int64(serverID), target, int64(uid), now); err != nil {
		return nil, err
	}
	g, err := s.ServerGoalOf(ctx, serverID)
	if err != nil {
		return nil, err
	}
	if g.Raised >= g.Target && g.CompletedAt == 0 {
		if _, err := s.db.W.ExecContext(ctx, `UPDATE server_cookie_goals SET completed_at = ? WHERE server_id = ?`, now, int64(serverID)); err != nil {
			return nil, err
		}
		g.CompletedAt = now
	}
	return g, nil
}

// DonateToGoal donates Cookies toward a server's goal: members only, and
// the donation leaves the balance in the same transaction that raises
// the goal's total. Reaching the target marks the goal complete.
func (s *Store) DonateToGoal(ctx context.Context, serverID, uid ids.ID, amount int64) (goal *ServerGoal, balance int64, err error) {
	member, err := s.IsMember(ctx, serverID, uid)
	if err != nil {
		return nil, 0, err
	}
	if !member {
		return nil, 0, ErrNotMember
	}
	err = s.Tx(ctx, func(tx *db.Tx) error {
		var raised, completedAt int64
		if err := tx.QueryRowContext(ctx, `SELECT raised, completed_at FROM server_cookie_goals WHERE server_id = ?`, int64(serverID)).Scan(&raised, &completedAt); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return ErrNoGoal
			}
			return err
		}
		var bal int64
		if err := tx.QueryRowContext(ctx, `SELECT cookies_balance FROM users WHERE id = ?`, int64(uid)).Scan(&bal); err != nil {
			return err
		}
		if bal < amount {
			return ErrNotEnoughCookies
		}
		if _, err := tx.ExecContext(ctx, `UPDATE users SET cookies_balance = cookies_balance - ? WHERE id = ?`, amount, int64(uid)); err != nil {
			return err
		}
		now := nowMs()
		if _, err := tx.ExecContext(ctx, `INSERT INTO server_cookie_donations (id, server_id, user_id, amount, created_at) VALUES (?,?,?,?,?)`, int64(ids.New()), int64(serverID), int64(uid), amount, now); err != nil {
			return err
		}
		raised += amount
		if _, err := tx.ExecContext(ctx, `UPDATE server_cookie_goals SET raised = raised + ? WHERE server_id = ?`, amount, int64(serverID)); err != nil {
			return err
		}
		if completedAt == 0 {
			var target int64
			if err := tx.QueryRowContext(ctx, `SELECT target FROM server_cookie_goals WHERE server_id = ?`, int64(serverID)).Scan(&target); err != nil {
				return err
			}
			if raised >= target {
				if _, err := tx.ExecContext(ctx, `UPDATE server_cookie_goals SET completed_at = ? WHERE server_id = ?`, now, int64(serverID)); err != nil {
					return err
				}
				completedAt = now
			}
		}
		if err := recordCookieTx(ctx, tx, uid, TxGoalDonate, -amount, 0, int64(serverID), ""); err != nil {
			return err
		}
		balance = bal - amount
		return nil
	})
	if err != nil {
		return nil, 0, err
	}
	goal, err = s.ServerGoalOf(ctx, serverID)
	return goal, balance, err
}
