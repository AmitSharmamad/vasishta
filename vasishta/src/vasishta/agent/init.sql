-- The agent's schema. The provider's checkpointer makes its own tables here; ours come with users.
-- A chat is the checkpointer's rows for one thread; the user it belongs to is in each row's metadata.

CREATE SCHEMA agent;

-- Who signs in: the admin, at the username the config reserves, and the users they add; a username,
-- a name to show, and a scrypt hash of the password, never the password.

CREATE TABLE agent.users (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    username   text        NOT NULL UNIQUE,
    name       text        NOT NULL,
    salt       bytea       NOT NULL,
    hash       bytea       NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- One row per sign-in: the bearer token's SHA-256, never the token, and when it lapses.

CREATE TABLE agent.tokens (
    token      bytea       PRIMARY KEY,
    user_id    uuid        NOT NULL REFERENCES agent.users ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN agent.tokens.token IS 'the SHA-256 of the bearer token; the token itself is shown once';
CREATE INDEX tokens_by_user ON agent.tokens (user_id);

-- The world's rows that are a user's: its schema loads before this one, so the constraints land here.

ALTER TABLE world.credentials ADD FOREIGN KEY (user_id) REFERENCES agent.users ON DELETE CASCADE;
ALTER TABLE world.webhooks ADD FOREIGN KEY (user_id) REFERENCES agent.users ON DELETE CASCADE;
ALTER TABLE world.timers ADD FOREIGN KEY (user_id) REFERENCES agent.users ON DELETE CASCADE;

-- What the agent keeps between chats: one row per memory, its vector beside it.

CREATE TABLE agent.memories (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid        NOT NULL REFERENCES agent.users ON DELETE CASCADE,
    kind       text        NOT NULL CHECK (kind IN ('fact', 'procedure')),
    body       text        NOT NULL,
    pinned     boolean     NOT NULL DEFAULT false,
    vector     vector      NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN agent.memories.kind IS 'a fact is data; a procedure is how to do a thing';
COMMENT ON COLUMN agent.memories.pinned IS 'the agent''s own rule for using memory: at most one row, shown at a turn''s first call without passing the judge';

-- Which memories were shown to the model at each of its calls, and which it then named.

CREATE TABLE agent.memory_log (
    memory_id  uuid        NOT NULL REFERENCES agent.memories ON DELETE CASCADE,
    chat_id    text        NOT NULL,
    turn       text        NOT NULL,
    message_id text        NOT NULL,
    shown      boolean     NOT NULL,
    used       boolean     NOT NULL,
    answer     text        NOT NULL DEFAULT 'unjudged',
    strength   real,
    outcome    text,
    held_up    boolean,
    at         timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (memory_id, message_id)
);
COMMENT ON COLUMN agent.memory_log.turn IS 'the pointer of the user message that opened the turn; what is in view is this turn''s shown rows';
COMMENT ON COLUMN agent.memory_log.message_id IS 'the model message the block rode into; its calls say what was used';
COMMENT ON COLUMN agent.memory_log.answer IS 'steers, held, or unjudged: what the code did with the judge''s number; shown false with an answer is a candidate the gate held back';
COMMENT ON COLUMN agent.memory_log.strength IS 'the judge''s number, 0 to 1, how much the memory should shape the next step; null when unjudged';
COMMENT ON COLUMN agent.memory_log.outcome IS 'what the first call that named this memory answered: a status, a refusal, an exit code; null until then';
COMMENT ON COLUMN agent.memory_log.held_up IS 'the click: whether that call held up, the world not refusing and the judge not against it nor finding the memory unneeded; null until it answered';
CREATE INDEX memory_log_by_memory ON agent.memory_log (memory_id);
CREATE INDEX memory_log_by_turn ON agent.memory_log (chat_id, turn);

-- The search log: each document a search showed the model, by query and position. A click points
-- back at the search that showed its document, so what was asked and what was used stay joined.

CREATE TABLE agent.search_log (
    user_id  uuid        NOT NULL REFERENCES agent.users ON DELETE CASCADE,
    chat_id  text        NOT NULL,
    call_id  text        NOT NULL,
    query    text        NOT NULL,
    side     text        NOT NULL CHECK (side IN ('dense', 'lexical', 'listing')),
    service  text        NOT NULL,
    key      text        NOT NULL,
    position integer     NOT NULL,
    score    real        NOT NULL,
    at       timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN agent.search_log.side IS 'which side ranked: meaning, words, or the listing a bare service name asks for';
COMMENT ON COLUMN agent.search_log.position IS 'the hit''s place in the whole ranking, from 1, the page''s offset counted in';
CREATE INDEX search_log_by_document ON agent.search_log (user_id, service, key);
CREATE INDEX search_log_by_chat ON agent.search_log (chat_id, at DESC);

-- What each search asked for, as the vector it ranked with: a later search finds the searches like
-- it here, and through the click log the documents the calls after them rested on.

CREATE TABLE agent.searches (
    user_id uuid        NOT NULL REFERENCES agent.users ON DELETE CASCADE,
    chat_id text        NOT NULL,
    call_id text        NOT NULL,
    model   text        NOT NULL,
    vector  vector      NOT NULL,
    at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (chat_id, call_id)
);
COMMENT ON COLUMN agent.searches.model IS 'the embedder that made the vector: only vectors of one model can be compared';
CREATE INDEX searches_by_user ON agent.searches (user_id, model);

-- The click log: each document a call cited, the judge's word on that document, what the world
-- answered, and the search of the chat that last showed the document before the call.

CREATE TABLE agent.click_log (
    user_id          uuid        NOT NULL REFERENCES agent.users ON DELETE CASCADE,
    chat_id          text        NOT NULL,
    call_id          text        NOT NULL,
    tool             text        NOT NULL,
    service          text        NOT NULL,
    key              text        NOT NULL,
    support          text        NOT NULL,
    probability      real        NOT NULL,
    arguments_follow real        NOT NULL,
    status           integer,
    search_call_id   text,
    position         integer,
    at               timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN agent.click_log.key IS 'the document by service and key, which survive a re-install; its uuid does not';
COMMENT ON COLUMN agent.click_log.support IS 'the judge''s word on this document alone: supports, partly, does_not, cannot_tell, or unjudged when no judge answered';
COMMENT ON COLUMN agent.click_log.status IS 'the HTTP status the world answered a rest call with; null for a call that answered without one, a webhook';
COMMENT ON COLUMN agent.click_log.search_call_id IS 'the search of this chat that last showed the document before the call, with the position it held there; null when none did';
CREATE INDEX click_log_by_document ON agent.click_log (user_id, service, key);
CREATE INDEX click_log_by_chat ON agent.click_log (chat_id);

-- The windows open on each user's desktop, as the desktop page reports them: it sends its whole
-- list when it connects and after every change, and the rows follow it.

CREATE TABLE agent.windows (
    user_id   uuid        NOT NULL REFERENCES agent.users ON DELETE CASCADE,
    id        text        NOT NULL,
    app       text        NOT NULL,
    shows     text,
    title     text        NOT NULL,
    state     text        NOT NULL CHECK (state IN ('front', 'open', 'minimised')),
    opened_by text        NOT NULL CHECK (opened_by IN ('user', 'agent')),
    opened_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, id)
);
COMMENT ON COLUMN agent.windows.id IS 'twelve hex characters the page gives the window; the agent names it window#id';
COMMENT ON COLUMN agent.windows.shows IS 'what it shows, as its pointer: file#/files/plan.md, chat#, timer#; null for an app''s own page';
COMMENT ON COLUMN agent.windows.opened_by IS 'agent for a window the open tool opened, which close may close; user for every other';
