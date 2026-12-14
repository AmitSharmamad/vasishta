-- The world's tables: what is installed, how each service is proven, the secrets, and what arrives.
-- A row is one thing and the table is named for it. Columns are what is queried or joined;
-- everything else is a config whose shape the owning model fixes by the row's type.
-- user_id columns point at agent.users; the agent's schema loads after this one and declares the constraint.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE SCHEMA world;

-- Services and what they own: the row, its documents, their vectors.

CREATE TABLE world.services (
    id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    name         text        NOT NULL UNIQUE,
    config       jsonb       NOT NULL,
    tool         text        GENERATED ALWAYS AS (config ->> 'tool') STORED
                             CHECK (tool IN ('rest', 'grpc', 'graphql', 'postgres', 'sqlite', 'mongodb', 'web', 'cli')),
    spec         text,
    state        text        NOT NULL CHECK (state IN ('staged', 'current')),
    installed_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN world.services.config IS 'one config from services/registry.py, shape fixed by tool';
COMMENT ON COLUMN world.services.spec IS 'the document as the vendor published it; null when the tool has none';

CREATE TABLE world.documents (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    service_id uuid NOT NULL REFERENCES world.services ON DELETE CASCADE,
    key        text NOT NULL,
    searchable   text NOT NULL,
    content    text NOT NULL,
    hitl       boolean NOT NULL,
    UNIQUE (service_id, key)
);
COMMENT ON COLUMN world.documents.hitl IS 'a call resting on this document asks the user first, unless the service file said not';

CREATE TABLE world.embeddings (
    document_id uuid   NOT NULL REFERENCES world.documents ON DELETE CASCADE,
    model       text   NOT NULL,
    vector      vector NOT NULL,
    PRIMARY KEY (document_id, model)
);


-- The apps: what the chat opens things in, registered from the frontend's own list and indexed
-- by meaning. A row is one app; `opens` are the types it handles (a MIME type, an extension or
-- a link's host), `default_for` the types it opens unless the user has chosen another;
-- `control` is the contract of an app the agent may drive, null for one it can only open.

CREATE TABLE world.apps (
    name        text        PRIMARY KEY,
    description text        NOT NULL,
    opens       text[]      NOT NULL DEFAULT '{}',
    default_for text[]      NOT NULL DEFAULT '{}',
    control     jsonb,
    version     text,
    origin      text        NOT NULL DEFAULT 'desktop' CHECK (origin IN ('desktop', 'package', 'default')),
    entry       text,
    icon        text,
    service_id  uuid        REFERENCES world.services ON DELETE SET NULL,
    model       text        NOT NULL,
    vector      vector      NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN world.apps.origin IS 'desktop: declared by the frontend and registered at boot; package: installed from a .agent file, with its version and the entry file its window loads; default: a package the server ships and installs at boot, which nobody uninstalls';
COMMENT ON COLUMN world.apps.opens IS 'types the app handles: a MIME type (application/pdf), an extension (chart.json), or a link''s host (youtube.com)';
COMMENT ON COLUMN world.apps.default_for IS 'the types this app opens by default, one app per type; the user''s own choice overrides it';
COMMENT ON COLUMN world.apps.control IS 'the commands an app accepts and the state it reports, for an app the agent drives; null when it only opens';
COMMENT ON COLUMN world.apps.icon IS 'a package''s icon, a file beside its entry; null when it brought none and the desktop draws its own';
COMMENT ON COLUMN world.apps.service_id IS 'the service the same package installed; null for the desktop''s apps, an app alone, or once the service is uninstalled on its own';
CREATE INDEX apps_by_type ON world.apps USING gin (opens);

-- How each service is proven on each path, and the secrets.

CREATE TABLE world.auth (
    id         uuid  PRIMARY KEY DEFAULT gen_random_uuid(),
    kind       text  NOT NULL CHECK (kind IN ('api', 'webhook', 'websocket')),
    config     jsonb NOT NULL,
    type       text  GENERATED ALWAYS AS (config ->> 'type') STORED
);
COMMENT ON COLUMN world.auth.config IS 'one scheme from security/registry.py, shape fixed by type';

CREATE TABLE world.service_auth (
    service_id uuid NOT NULL REFERENCES world.services ON DELETE CASCADE,
    kind       text NOT NULL CHECK (kind IN ('api', 'webhook', 'websocket')),
    auth_id    uuid NOT NULL REFERENCES world.auth ON DELETE CASCADE,
    PRIMARY KEY (service_id, kind)
);
COMMENT ON TABLE world.service_auth IS 'which auth row proves a service on a path; one row may prove many';

CREATE TABLE world.credentials (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_id    uuid        NOT NULL REFERENCES world.auth ON DELETE CASCADE,
    user_id    uuid,
    secret     bytea,
    expires_at timestamptz,
    config     jsonb       NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE NULLS NOT DISTINCT (auth_id, user_id)
);
COMMENT ON COLUMN world.credentials.user_id IS 'null when the secret is the deployment''s';
COMMENT ON COLUMN world.credentials.secret IS 'encrypted with the master key; null while a sign-in is in progress';
COMMENT ON COLUMN world.credentials.config IS 'CredentialConfig in security/credential.py';
CREATE INDEX credentials_signin ON world.credentials ((config -> 'signin' ->> 'state'));


-- What the user listens for, what arrived, what they were told.

CREATE TABLE world.webhooks (
    id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    service_id   uuid        NOT NULL REFERENCES world.services ON DELETE CASCADE,
    user_id      uuid        NOT NULL,
    label        text        NOT NULL,
    token_hash   text        NOT NULL UNIQUE,
    secret       bytea,
    state        text        NOT NULL CHECK (state IN ('pending_handshake', 'live', 'stopped', 'rejected')),
    config       jsonb       NOT NULL,
    outcome_kind text        GENERATED ALWAYS AS (config -> 'outcome' ->> 'kind') STORED
                             CHECK (outcome_kind IN ('notify', 'action', 'agent')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, label)
);
COMMENT ON COLUMN world.webhooks.secret IS 'the signing secret, encrypted; null until the user pastes it';
COMMENT ON COLUMN world.webhooks.config IS 'WebhookConfig in protocols/webhook/webhook.py';

CREATE TABLE world.timers (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    uuid        NOT NULL,
    label      text        NOT NULL,
    state      text        NOT NULL CHECK (state IN ('live', 'stopped')),
    config     jsonb       NOT NULL,
    vector     vector      NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, label)
);
COMMENT ON COLUMN world.timers.config IS 'TimerConfig in timer/timer.py';
COMMENT ON COLUMN world.timers.vector IS 'the label and the outcome''s words, embedded; searched by an exact scan';

CREATE TABLE world.events (
    id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    webhook_id  uuid        REFERENCES world.webhooks ON DELETE CASCADE,
    timer_id    uuid        REFERENCES world.timers ON DELETE CASCADE,
    type        text        NOT NULL,
    payload     jsonb       NOT NULL,
    dedupe_key  text        NOT NULL,
    state       text        NOT NULL CHECK (state IN ('received', 'done', 'failed')),
    error       text,
    received_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((webhook_id IS NULL) <> (timer_id IS NULL)),
    UNIQUE NULLS NOT DISTINCT (webhook_id, timer_id, dedupe_key)
);
COMMENT ON COLUMN world.events.payload IS 'the body as the vendor sent it; an oversized body is a file and this holds its path';
CREATE INDEX events_received ON world.events (webhook_id, received_at DESC);

CREATE TABLE world.notifications (
    id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id uuid NOT NULL UNIQUE REFERENCES world.events ON DELETE CASCADE,
    message  text NOT NULL,
    read_at  timestamptz
);
