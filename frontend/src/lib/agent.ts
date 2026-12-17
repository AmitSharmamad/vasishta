// The agent's server (the `vasishta/` package) as the pages read it. `server-only`: it
// holds the server's address, so a client component reaches it through a route
// handler under `app/api/agent/`, or straight through the `/api/agent/*`
// rewrite. Sign-in is the server's cookie, forwarded here on every call.
import "server-only";
import { cookies } from "next/headers";

/** Thrown for anything the page should show as a leaf, not a stack trace. */
export class AgentError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

/** The cookie the agent's server sets at sign-in. httpOnly: the browser sends
 *  it here, and only this server passes it on. */
export const COOKIE = "vasishta";

/** The sign-in cookie as a header for a call to the agent; none when signed out. */
export async function signedIn(): Promise<Record<string, string>> {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? { cookie: `${COOKIE}=${token}` } : {};
}

export function agentBase(): string {
  return process.env.VASISHTA_AGENT_URL ?? "http://127.0.0.1:8000";
}

/** A refusal is `{refusal, message}`; a malformed call is FastAPI's `{detail}`. */
async function detail(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    if (typeof body?.message === "string") return body.message;
    if (typeof body?.detail === "string") return body.detail;
    if (Array.isArray(body?.detail) && typeof body.detail[0]?.msg === "string") {
      return `${body.detail[0].loc?.slice(-1)[0] ?? "body"}: ${body.detail[0].msg}`;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    const headers = { ...(init.headers as Record<string, string> | undefined), ...(await signedIn()) };
    res = await fetch(`${agentBase()}${path}`, { ...init, headers, cache: "no-store" });
  } catch {
    throw new AgentError("cannot reach the agent — is it running?");
  }
  if (!res.ok) {
    throw new AgentError(await detail(res, `the agent replied HTTP ${res.status}`), res.status);
  }
  return res;
}

function json(body: unknown, method: string): RequestInit {
  return { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

// --- sign-in -----------------------------------------------------------------

/** `GET /setup` — true until the admin is made, and the reserved username the
 *  admin signs up with. Open: no cookie needed. */
export type Setup = { required: boolean; admin: string };

export async function setupState(): Promise<Setup> {
  return (await call("/setup")).json();
}

export async function setupRequired(): Promise<boolean> {
  return (await setupState()).required;
}

// --- users -------------------------------------------------------------------

/** Who is signed in, whether they are the admin, and until when. */
export type Me = { id: string; username: string; name: string; admin: boolean; expires_at: string };

/** `GET /me` — the signed-in user; 401 when signed out. */
export async function whoAmI(): Promise<Me> {
  return (await call("/me")).json();
}

/** One user as the list shows them: never a hash. */
export type UserRow = { id: string; username: string; name: string; created_at: string };

/** `GET /users` — everyone, the admin first; the admin's to read. The admin
 *  alone adds the others (`POST /users`, from the page). */
export async function listUsers(): Promise<UserRow[]> {
  return (await call("/users")).json();
}

// --- services ----------------------------------------------------------------

/** What a service's tool needs to reach it; `tool` names the protocol or database. */
export type ServiceConfig = {
  tool: string;
  url?: string;
  version?: string;
  hash?: string;
  [key: string]: unknown;
};

/** The service's api scheme and the signed-in user's credential for it, as the list
 *  shows them. `auth` is the scheme's type (key, basic, oauth, signed, saml,
 *  public) or null when the service names none; `registered` is false only for
 *  an oauth scheme whose app is not on the row yet; `credential` is `expired`
 *  only when nothing can renew it. */
export type Standing = {
  auth: string | null;
  registered: boolean;
  credential: "missing" | "held" | "expired";
  expires_at: string | null;
};

export type ServiceRow = Standing & {
  id: string;
  name: string;
  config: ServiceConfig;
  state: "staged" | "current";
  installed_at: string;
};

export type ServiceDetail = ServiceRow & { spec: string | null };

export type ServiceList = { count: number; total: number; offset: number; services: ServiceRow[] };

/** `GET /services` — a page of services whose name contains `q`, by name. */
export async function listServices(q = "", offset = 0, limit = 50): Promise<ServiceList> {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (offset) params.set("offset", String(offset));
  if (limit) params.set("limit", String(limit));
  const query = params.toString();
  return (await call(`/services${query ? `?${query}` : ""}`)).json();
}

export async function getService(name: string): Promise<ServiceDetail> {
  return (await call(`/services/${encodeURIComponent(name)}`)).json();
}

/** How a service is proven on one path; the config is one scheme, keyed by
 *  `type`, and never carries a secret in the clear. */
export type AuthRow = {
  id: string;
  service_id: string;
  kind: "api" | "webhook" | "websocket";
  config: { type: string; allowed_hosts?: string[]; [key: string]: unknown };
};

/** `null` when the service has no auth row on that path (the agent answers 404). */
export async function getServiceAuth(name: string, kind: AuthRow["kind"]): Promise<AuthRow | null> {
  let res: Response;
  try {
    res = await fetch(`${agentBase()}/services/${encodeURIComponent(name)}/auth/${kind}`, {
      headers: await signedIn(),
      cache: "no-store",
    });
  } catch {
    throw new AgentError("cannot reach the agent — is it running?");
  }
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new AgentError(await detail(res, `the agent replied HTTP ${res.status}`), res.status);
  }
  return res.json();
}

/** `PUT /services/<name>/auth/<kind>` — how the service is proven on that
 *  path, as the user says: one scheme keyed by `type`, or `{service}` to be
 *  proven as another service is, one credential for both. Another type than
 *  the row's drops the credentials held for it; empty `allowed_hosts` means
 *  the service's own host. */
export async function putServiceAuth(
  name: string,
  kind: AuthRow["kind"],
  config: Record<string, unknown>,
): Promise<AuthRow> {
  const path = `/services/${encodeURIComponent(name)}/auth/${kind}`;
  return (await call(path, json(config, "PUT"))).json();
}

/** `DELETE /services/<name>` — the row and everything that hangs off it:
 *  its auth, its credential, its webhooks and their events, its documents. */
export async function uninstallService(name: string): Promise<{ removed: string }> {
  return (await call(`/services/${encodeURIComponent(name)}`, { method: "DELETE" })).json();
}

// --- credentials -------------------------------------------------------------

/** One row of `GET /credentials`: never a secret. */
export type CredentialRow = { service: string; type: string; expires_at: string | null };

export async function listCredentials(): Promise<CredentialRow[]> {
  return (await call("/credentials")).json();
}

/** `PUT /credentials/<name>` — the one secret for the service's api scheme,
 *  sealed for the signed-in user; a PUT replaces. `expiresAt` is an ISO instant. */
export async function putCredential(
  name: string,
  value: string,
  expiresAt?: string | null,
): Promise<{ service: string; expires_at: string | null; updated_at: string }> {
  const body: Record<string, unknown> = { value };
  if (expiresAt) body.expires_at = expiresAt;
  return (await call(`/credentials/${encodeURIComponent(name)}`, json(body, "PUT"))).json();
}

/** `true` when a credential was removed; `false` when none was stored. */
export async function deleteCredential(name: string): Promise<boolean> {
  let res: Response;
  try {
    res = await fetch(`${agentBase()}/credentials/${encodeURIComponent(name)}`, {
      method: "DELETE",
      headers: await signedIn(),
      cache: "no-store",
    });
  } catch {
    throw new AgentError("cannot reach the agent — is it running?");
  }
  if (res.status === 404) return false;
  if (!res.ok) {
    throw new AgentError(await detail(res, `the agent replied HTTP ${res.status}`), res.status);
  }
  return true;
}

/** `PUT /credentials/<name>/app` — the vendor's app the user registered, its
 *  secret sealed into the service's oauth row. */
export async function registerApp(
  name: string,
  clientId: string,
  clientSecret: string,
): Promise<{ service: string; client_id: string }> {
  const body = { client_id: clientId, client_secret: clientSecret };
  return (await call(`/credentials/${encodeURIComponent(name)}/app`, json(body, "PUT"))).json();
}

/** `GET /oauth/<name>` 302s to the vendor; read on the server, the browser is
 *  bounced on by the route handler. A refusal comes back as the reason. */
export async function authorizeUrl(name: string): Promise<{ location: string | null; reason?: string }> {
  let res: Response;
  try {
    res = await fetch(`${agentBase()}/oauth/${encodeURIComponent(name)}`, {
      redirect: "manual",
      headers: await signedIn(),
      cache: "no-store",
    });
  } catch {
    throw new AgentError("cannot reach the agent — is it running?");
  }
  const location = res.headers.get("location");
  if ((res.status === 302 || res.status === 307) && location) return { location };
  return { location: null, reason: await detail(res, "the sign-in could not start") };
}

// --- webhooks ----------------------------------------------------------------

export type WebhookRow = {
  id: string;
  service_id: string;
  user_id: string;
  label: string;
  state: string;
  config: { outcome: { kind: string; [key: string]: unknown }; [key: string]: unknown };
  created_at: string;
};

/** `GET /webhooks` — every webhook the signed-in user registered, no secret. */
export async function listWebhooks(): Promise<WebhookRow[]> {
  return (await call("/webhooks")).json();
}

/** `POST /webhooks/<id>/stop` — the webhook stops taking events; the row stays. */
export async function stopWebhook(id: string): Promise<WebhookRow> {
  return (await call(`/webhooks/${encodeURIComponent(id)}/stop`, { method: "POST" })).json();
}

/** One event a webhook took: what the vendor sent and what became of it. */
export type EventRow = {
  id: string;
  webhook_id: string | null;
  timer_id: string | null;
  type: string;
  payload: Record<string, unknown>;
  dedupe_key: string;
  state: "received" | "done" | "failed";
  error: string | null;
  received_at: string;
};

/** `GET /webhooks/<id>/events` — the webhook's events, newest first. */
export async function listWebhookEvents(id: string): Promise<EventRow[]> {
  return (await call(`/webhooks/${encodeURIComponent(id)}/events`)).json();
}

// --- timers ------------------------------------------------------------------

/** One timer the user set up: its cron line and what a fire does, in its config. */
export type TimerRow = {
  id: string;
  user_id: string;
  label: string;
  state: "live" | "stopped";
  config: { cron: string; outcome: { kind: string; [key: string]: unknown } };
  created_at: string;
  similarity: number | null;
};

/** `GET /timers` — nearest the query when one is given, else by label, paged. */
export async function listTimers(query = "", offset = 0, limit = 50): Promise<TimerRow[]> {
  const params = new URLSearchParams({ offset: String(offset), limit: String(limit) });
  if (query) params.set("query", query);
  return (await call(`/timers?${params}`)).json();
}

/** `POST /timers/<id>/stop` — no more fires; the row and its past fires stay. */
export async function stopTimer(id: string): Promise<TimerRow> {
  return (await call(`/timers/${encodeURIComponent(id)}/stop`, { method: "POST" })).json();
}

/** `DELETE /timers/<id>` — the row and its fires go. */
export async function removeTimer(id: string): Promise<{ removed: string }> {
  return (await call(`/timers/${encodeURIComponent(id)}`, { method: "DELETE" })).json();
}

/** `GET /timers/<id>/events` — the timer's fires, newest first. */
export async function listTimerEvents(id: string): Promise<EventRow[]> {
  return (await call(`/timers/${encodeURIComponent(id)}/events`)).json();
}

// --- notifications -----------------------------------------------------------

/** One message the user is told about one event; `received_at` is the event's. */
export type NotificationRow = {
  id: string;
  event_id: string;
  message: string;
  read_at: string | null;
  received_at: string;
  /** The timer that fired it; none when a webhook's event did. */
  timer_id: string | null;
  /** The chat an agent outcome reported to; none for the other outcomes. */
  chat: string | null;
};

/** `GET /notifications` (unread) or `GET /notifications/all`, newest event first. */
export async function listNotifications(which: "unread" | "all" = "unread"): Promise<NotificationRow[]> {
  return (await call(which === "all" ? "/notifications/all" : "/notifications")).json();
}

/** `POST /notifications/<id>/read` — marks it read; reading it twice is fine. */
export async function readNotification(id: string): Promise<NotificationRow> {
  return (await call(`/notifications/${encodeURIComponent(id)}/read`, { method: "POST" })).json();
}

// --- settings ----------------------------------------------------------------

/** What the server was booted with, every secret masked: keys as a tail, the
 *  database address without its password, the master key as present-or-absent. */
export type Settings = {
  model: string;
  /** The models a chat may run on, as OpenRouter names them. */
  models: string[];
  model_key: string | null;
  embedder_model: string;
  embedder_url: string;
  embedder_key: string | null;
  /** Null throughout when no judge is pinned; cited calls are then logged unjudged. */
  judge_model: string | null;
  judge_url: string | null;
  judge_key: string | null;
  public_url: string;
  address: string;
  port: number;
  files: string;
  out: string;
  dsn: string;
  master_key: boolean;
  sandbox: string;
  sandbox_timeout_s: number;
  sandbox_output_chars: number;
  response_chars: number;
  /** The context window the model is told its fill against, tokens. */
  window_tokens: number;
  /** Whether memories are shown to the model unasked before each call. */
  inject: boolean;
  body_bytes: number;
  spec_bytes: number;
  event_bytes: number;
};

export async function settings(): Promise<Settings> {
  return (await call("/settings")).json();
}

// --- search ------------------------------------------------------------------

/** One hit: an operation of a service, its own one line, the first sentence it says, its fused score. */
export type Hit = { id: string; service: string; key: string; searchable: string; score: number };

/** One page of a search: the hits, how many match in all, how many per service. */
export type Found = {
  query: string;
  services: string[];
  facets: Record<string, number>;
  count: number;
  total: number;
  offset: number;
  hits: Hit[];
  /** By hit id: how often a cited call on it held up, from the click log. */
  used: Record<string, number>;
};

/** A page of hits is at most this many; the server clamps `limit` to it. */
export const SEARCH_LIMIT = 10;

/** `GET /search?q=&services=a,b&offset=&limit=` — the same ranking the agent's
 *  search tool reads; `services` narrows to any of them, in the order given. */
export async function search(q: string, services: string[] = [], offset = 0, limit = SEARCH_LIMIT): Promise<Found> {
  const params = new URLSearchParams({ q });
  if (services.length) params.set("services", services.join(","));
  if (offset) params.set("offset", String(offset));
  params.set("limit", String(Math.min(limit, SEARCH_LIMIT)));
  return (await call(`/search?${params}`)).json();
}

/** One document's row: the id the agent sees in hits, the key, what search matches on, and the content the agent reads, JSON text. */
export type Rendered = { service: string; id: string; key: string; searchable: string; content: string };

/** One document in its service's folder: the id search shows, and its key. */
export type Entry = { id: string; key: string };

/** `GET /services/<name>/documents` — the service's documents in key order; none for an unknown name. */
export async function documents(name: string): Promise<Entry[]> {
  return (await call(`/services/${encodeURIComponent(name)}/documents`)).json();
}

// --- memories ----------------------------------------------------------------

/** One memory the agent keeps, with what the log says of it: how often it
 *  was shown to the model, how often the model then named it, and when last. */
export type MemoryRow = {
  id: string;
  user_id: string;
  kind: "fact" | "procedure";
  body: string;
  /** The agent's own rule for using memory, one at most; shown at every turn's start without the gate. */
  pinned: boolean;
  created_at: string;
  updated_at: string;
  shown: number;
  used: number;
  last_used_at: string | null;
};

/** `GET /memories` — everything the signed-in user keeps, most used first, then last changed. */
export async function listMemories(): Promise<MemoryRow[]> {
  return (await call("/memories")).json();
}

/** One file the sandbox keeps: the path the sandbox opens, its type, its size, the name it came with
 *  (null: the folder keeps only the bytes, named by their content). */
export type AppRow = {
  name: string;
  description: string;
  opens: string[];
  default_for: string[];
  control: Record<string, unknown> | null;
  version: string | null;
  /** The file a package's window loads, under /apps/<name>/; the desktop's own apps have none. */
  entry: string | null;
  origin: "desktop" | "package" | "default";
  updated_at: string;
};

/** `GET /apps` — every app by name: the desktop's own, and the packages installed. */
export async function listApps(): Promise<AppRow[]> {
  return (await call("/apps")).json();
}

export type FileRow = { path: string; content_type: string; bytes: number; name: string | null };

/** `GET /files` — every file the sandbox keeps, newest first. */
export async function listFiles(): Promise<FileRow[]> {
  return (await call("/files")).json();
}

/** `DELETE /memories/<id>` — the agent forgets it; the answer names it by its short id. */
export async function forgetMemory(id: string): Promise<{ id: string }> {
  return (await call(`/memories/${encodeURIComponent(id)}`, { method: "DELETE" })).json();
}

// --- chats -------------------------------------------------------------------

/** One chat as the list shows it: named by its first message, placed by its last checkpoint,
 *  begun at its first. */
export type ChatRow = { id: string; name: string; at: string; started: string };

/** One page of chats: how many this page holds, how many in all, where it starts. */
export type ChatList = { count: number; total: number; offset: number; chats: ChatRow[] };

/** A page of chats is this many unless asked otherwise; the server caps `limit` at 100. */
export const CHATS_PER_PAGE = 10;

/** `GET /chats?offset=&limit=` — a page of chats, latest activity first. */
export async function listChats(offset = 0, limit = CHATS_PER_PAGE): Promise<ChatList> {
  const params = new URLSearchParams();
  if (offset) params.set("offset", String(offset));
  params.set("limit", String(limit));
  return (await call(`/chats?${params}`)).json();
}

/** `GET /chats/<id>` — the chat so far as the events a turn would have streamed. */
export async function readChat(id: string): Promise<Record<string, unknown>[]> {
  return (await call(`/chats/${encodeURIComponent(id)}`)).json();
}

// --- journey -----------------------------------------------------------------

/** A memory as the journey places it: made when, and the chat that wrote it when that is known. */
export type JourneyMemory = {
  id: string;
  kind: "fact" | "procedure";
  body: string;
  created_at: string;
  written_in: string | null;
};

/** One memory in one chat: how often it was shown there, how often the model relied on it. */
export type JourneySeen = { memory: string; chat: string; shown: number; used: number };

/** One document a chat's calls cited. */
export type JourneyCite = { chat: string; service: string; key: string };

/** A chat's first message naming another chat: carried on from it, or only mentioned. */
export type JourneyLink = { source: string; target: string; kind: "continued" | "mentioned" };

/** Everything the journey's timeline draws. */
export type Journey = {
  chats: ChatRow[];
  memories: JourneyMemory[];
  seen: JourneySeen[];
  cited: JourneyCite[];
  links: JourneyLink[];
};

/** `GET /journey` — every chat, memory, memory tally and citation, and the chats' links. */
export async function readJourney(): Promise<Journey> {
  return (await call("/journey")).json();
}

/** `GET /instructions` — what the model is told, as the user may read it. */
export async function instructions(): Promise<string> {
  return (await call("/instructions")).text();
}
