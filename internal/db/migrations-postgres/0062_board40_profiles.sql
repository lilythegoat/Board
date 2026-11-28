-- Board 40 batch 3 (Profiles & social): birthdays, a profile song and a
-- favorite server, all on the account row (store/board40_profiles.go), and
-- the close-friend star on the relationship row. A birthday is a month and a
-- day only, never a year; 0 and 0 means none set. A profile song is a title
-- with a direct audio link; an empty title means none set. A favorite server
-- of 0 means none picked.
ALTER TABLE users ADD COLUMN birthday_month INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN birthday_day INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN profile_song_title TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN profile_song_url TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN favorite_server_id INTEGER NOT NULL DEFAULT 0;
ALTER TABLE relationships ADD COLUMN close_friend INTEGER NOT NULL DEFAULT 0;
