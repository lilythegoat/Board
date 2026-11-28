-- Board 40 (Servers): scheduled events and RSVPs, a custom welcome message
-- per server, moderator notes on members, join questions and their answers,
-- and per-member rules acceptance. The four features this batch was first
-- asked for that already exist are not in here: favourite servers (the pinned
-- rail, in synced settings), server folders, server banners, and the role
-- member list. Voice channel user limits need no table: the limit already
-- lives on the channel row (user_limit), and this batch only adds the
-- enforcement. Insights aggregate the tables that are already there
-- (server_members, messages, channels), so they need no table either.

ALTER TABLE servers ADD COLUMN welcome_text TEXT NOT NULL DEFAULT '';
ALTER TABLE servers ADD COLUMN welcome_channel_id INTEGER;

CREATE TABLE server_events (
    id INTEGER PRIMARY KEY,
    server_id INTEGER NOT NULL,
    creator_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    starts_at INTEGER NOT NULL,
    ends_at INTEGER,
    channel_id INTEGER,
    created_at INTEGER NOT NULL
);
CREATE INDEX idx_server_events_server ON server_events(server_id, starts_at);

CREATE TABLE server_event_rsvps (
    event_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    status TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (event_id, user_id)
);
CREATE INDEX idx_server_event_rsvps_event ON server_event_rsvps(event_id);

CREATE TABLE server_member_notes (
    server_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    author_id INTEGER NOT NULL,
    text TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (server_id, user_id)
);

CREATE TABLE server_join_questions (
    server_id INTEGER NOT NULL,
    position INTEGER NOT NULL,
    question TEXT NOT NULL,
    PRIMARY KEY (server_id, position)
);

CREATE TABLE server_join_answers (
    server_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    position INTEGER NOT NULL,
    answer TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (server_id, user_id, position)
);
CREATE INDEX idx_server_join_answers_server ON server_join_answers(server_id, updated_at);

CREATE TABLE server_rules_acceptance (
    server_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    accepted_at INTEGER NOT NULL,
    PRIMARY KEY (server_id, user_id)
);
