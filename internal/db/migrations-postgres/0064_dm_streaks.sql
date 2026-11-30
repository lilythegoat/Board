-- DM streaks: a Snapchat-style streak for 1:1 friend DMs, shown Xbox-style
-- (a flame, a number, and a 7-day checkmark row). A streak counts the
-- consecutive days both friends messaged in the DM. It lives or dies on a
-- 24-hour clock: if 24 hours pass with no message from either side, the
-- streak resets to 0. The counter caps at 365, and at 365 both friends earn
-- the "365 Day Streak" badge (user_badges, granted by the system), which
-- stays even if the streak later breaks. Nothing here is backfilled: a pair
-- starts at 0 and earns its streak from this deploy on.
CREATE TABLE dm_streaks (
  channel_id       INTEGER PRIMARY KEY REFERENCES channels(id) ON DELETE CASCADE,
  count            INTEGER NOT NULL DEFAULT 0,
  last_day         TEXT NOT NULL DEFAULT '',
  last_exchange_at INTEGER NOT NULL DEFAULT 0
);

-- One row per user per UTC day they sent a message in the DM. The 7-day
-- checkmark row reads this; rows older than 8 days are trimmed on each
-- update, so the table stays small.
CREATE TABLE dm_streak_days (
  channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL,
  day        TEXT NOT NULL,
  PRIMARY KEY (channel_id, user_id, day)
);
CREATE INDEX dm_streak_days_channel ON dm_streak_days(channel_id, day);
