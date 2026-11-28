-- Board 40, Cookies economy: the transaction history, Cookie rain drops,
-- the Cookie raffle and server Cookie goals. History is recorded going
-- forward from this deploy; nothing before it is backfilled. The daily
-- deal needs no table: the day picks the discounted shop item (see
-- store/board40_cookies.go), and tipping needs none either: a tip moves
-- Cookies between two accounts and is written to the history table.
CREATE TABLE cookie_transactions (
  id             INTEGER PRIMARY KEY,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind           TEXT NOT NULL,
  amount         INTEGER NOT NULL,
  counterparty_id INTEGER NOT NULL DEFAULT 0,
  ref_id         INTEGER NOT NULL DEFAULT 0,
  note           TEXT NOT NULL DEFAULT '',
  created_at     INTEGER NOT NULL
);
CREATE INDEX cookie_transactions_user ON cookie_transactions(user_id, created_at DESC);

-- One line per rain drop: claimed_by stays 0 until the first claim names
-- the winner, and expires_at is when the drop stops being claimable.
CREATE TABLE cookie_rain_drops (
  id         INTEGER PRIMARY KEY,
  channel_id INTEGER NOT NULL,
  amount     INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  claimed_by INTEGER NOT NULL DEFAULT 0,
  claimed_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX cookie_rain_drops_channel ON cookie_rain_drops(channel_id, created_at DESC);

-- One raffle at a time is open; its pot is the tickets sold, and the draw
-- pays the whole pot to one ticket holder.
CREATE TABLE cookie_raffles (
  id           INTEGER PRIMARY KEY,
  ticket_price INTEGER NOT NULL,
  status       TEXT NOT NULL,
  pot          INTEGER NOT NULL DEFAULT 0,
  winner_id    INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL,
  ends_at      INTEGER NOT NULL,
  drawn_at     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX cookie_raffles_status ON cookie_raffles(status, created_at DESC);
CREATE TABLE cookie_raffle_tickets (
  id         INTEGER PRIMARY KEY,
  raffle_id  INTEGER NOT NULL REFERENCES cookie_raffles(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX cookie_raffle_tickets_raffle ON cookie_raffle_tickets(raffle_id, user_id);

-- A server's Cookie goal, set by its owner; raised is the donated total,
-- kept in step with the donations table in the same transaction.
CREATE TABLE server_cookie_goals (
  server_id    INTEGER PRIMARY KEY,
  target       INTEGER NOT NULL,
  raised       INTEGER NOT NULL DEFAULT 0,
  created_by   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   INTEGER NOT NULL,
  completed_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE server_cookie_donations (
  id         INTEGER PRIMARY KEY,
  server_id  INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount     INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX server_cookie_donations_server ON server_cookie_donations(server_id, created_at DESC);
