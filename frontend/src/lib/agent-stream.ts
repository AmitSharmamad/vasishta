// The chat's wire, browser side: the agent's server streams a turn as
// server-sent events of a few kinds, and a kept chat reads back as the same
// kinds in a list. The proxies under /api/agent/chats stand between, since
// the browser cannot name the agent's server. Kept free of "use client" so a
// server page can share the types.
import { parseSse, StreamError, type SseEvent, type InjectedMemory, type Installing, type SignInRefusal } from "./chat-stream";

/** The judge's word on a cited call: whether the cited documentation supports the call's reason. */
export type Judgment = {
  support: "supports" | "partly" | "does_not" | "cannot_tell" | "unjudged";
  probability: number;
  arguments_follow: number;
  /** By pointer, the judge's word on each cited document; the three above are the weakest of them. */
  documents?: Record<string, Told>;
  /** One answer per question each citation took: the user's words ask for the
   *  call, a memory instructs it or is needed for it, a result is acted on. */
  links?: Link[];
  /** Whether the reason says what the call does, and the judge's number for it. */
  reason?: "holds" | "fails" | "unjudged";
  reason_strength?: number | null;
  /** Whether it is the best next step after the chain so far, and the judge's number for it. */
  step?: "holds" | "fails" | "unjudged";
  step_strength?: number | null;
};

/** The judge's word on one cited document: whether it supports the reason, and how surely. */
export type Told = { support: Judgment["support"]; probability: number; arguments_follow: number };

/** One citation's answer to one of the judge's fixed questions. */
export type Link ={ pointer: string; question: string; answer: "holds" | "fails" | "unjudged"; strength: number | null };

/** One event of a turn, as the agent's server sends it. */
export type AgentEvent =
  | { kind: "message"; content: string }
  | { kind: "text"; content: string }
  | { kind: "thinking"; content: string }
  /** The memories the kernel showed the model before its next call. */
  | { kind: "shown_memories"; memories: InjectedMemory[] }
  /** One service of an install batch as it goes: started, then installed or refused. */
  | { kind: "installing" | "uninstalling" } & Installing
  | { kind: "usage"; input: number; output: number; cached: number }
  | { kind: "tool_call"; id: string; name: string; call: Record<string, unknown> }
  | { kind: "tool_result"; id: string; name: string; result: string; judgment?: Judgment | null }
  | { kind: "ask"; name: string; call: Record<string, unknown>; description: string; reaches: boolean }
  | { kind: "signin"; service: string; refusal: SignInRefusal; message: string }
  | { kind: "answer"; content: string }
  | { kind: "error"; message: string }
  /** How this chat began when it continued another: that chat, the brief, the results carried. */
  | { kind: "opening"; chat: string; brief: string; pointers: { pointer: string; tool: string; reason: string }[] }
  /** The work went on in another chat: its id, how it opens, and the message that moved with it. */
  | { kind: "continued"; chat: string; brief: string; pointers: { pointer: string; tool: string; reason: string }[]; text: string | null };

const KINDS = new Set(["message", "text", "thinking", "shown_memories", "installing", "uninstalling", "usage", "tool_call", "tool_result", "ask", "signin", "answer", "error", "opening", "continued"]);

function eventOf(item: SseEvent): AgentEvent | null {
  const kind = String(item.data.kind ?? item.event);
  return KINDS.has(kind) ? ({ ...item.data, kind } as AgentEvent) : null;
}

/** A file the agent's server keeps for this chat, as `POST /files` names it. */
export type Kept = { path: string; content_type: string; bytes: number; name: string };

/** What the user sends: words, the paths of files already up, and the model to run on. */
export type Outgoing = { text: string; files?: string[]; model?: string | null };

/** The user's answer to a pause, and the model to carry on with. */
export type Choice = { approve: boolean; model?: string | null };

/** The turn's stream, and the chat's id off the X-Chat header once the server answers. */
export type Turn = { id: Promise<string>; events: AsyncGenerator<AgentEvent> };

function turn(url: string, body: Outgoing | Choice, signal?: AbortSignal): Turn {
  let tell: (id: string) => void = () => {};
  let fail: (error: Error) => void = () => {};
  const id = new Promise<string>((ok, no) => {
    tell = ok;
    fail = no;
  });
  async function* events(): AsyncGenerator<AgentEvent> {
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal,
      });
    } catch (error) {
      fail(error as Error);
      if ((error as Error).name === "AbortError") throw error;
      throw new StreamError("cannot reach the console's own server", 0);
    }
    if (!res.ok || !res.body) {
      let detail = `the agent replied HTTP ${res.status}`;
      try {
        const payload = await res.json();
        if (typeof payload?.detail === "string") detail = payload.detail;
      } catch {
        /* non-JSON error body */
      }
      const error = new StreamError(detail, res.status);
      fail(error);
      throw error;
    }
    tell(res.headers.get("x-chat") ?? "");
    for await (const item of parseSse(res.body)) {
      const event = eventOf(item);
      if (event) yield event;
    }
  }
  return { id, events: events() };
}

/** A new chat and its first turn: `POST /chats`. */
export function openChat(message: Outgoing, signal?: AbortSignal): Turn {
  return turn("/api/agent/chats", message, signal);
}

/** The next message on a chat, or the decision a paused turn waits for: `POST /chats/{id}`. */
export function resumeChat(id: string, body: Outgoing | Choice, signal?: AbortSignal): Turn {
  return turn(`/api/agent/chats/${encodeURIComponent(id)}`, body, signal);
}

/** The chat so far, as the events a turn would have streamed: `GET /chats/{id}`. */
export async function readChat(id: string, signal?: AbortSignal): Promise<AgentEvent[]> {
  const res = await fetch(`/api/agent/chats/${encodeURIComponent(id)}`, { signal });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new StreamError(String(body?.detail ?? body?.error ?? `HTTP ${res.status}`), res.status);
  }
  const list = (await res.json()) as SseEvent["data"][];
  return list.map((data) => eventOf({ event: String(data.kind), data })).filter((e): e is AgentEvent => e !== null);
}

/** The chat's running turn from its first event, as it streams: `GET /chats/{id}/turn`.
 *  None when no turn runs. With `wait`, the server holds the call that many seconds for the
 *  chat's next turn to begin. Leaving it only stops the reading; the turn runs on. */
export async function followChat(id: string, signal?: AbortSignal, wait = 0): Promise<Turn | null> {
  const res = await fetch(`/api/agent/chats/${encodeURIComponent(id)}/turn?wait=${wait}`, { signal });
  const body = res.body;
  if (!res.ok || !body) return null;
  const events = async function* (): AsyncGenerator<AgentEvent> {
    for await (const item of parseSse(body)) {
      const event = eventOf(item);
      if (event) yield event;
    }
  };
  return { id: Promise.resolve(res.headers.get("x-chat") ?? id), events: events() };
}

/** A message for a chat whose turn is running: `POST /chats/{id}`. The server holds it for
 *  that turn, which takes it in before its next model call. The reply is that turn's stream,
 *  left unread here: the page that sent it already reads the turn. */
export async function tellChat(id: string, message: Outgoing): Promise<void> {
  const res = await fetch(`/api/agent/chats/${encodeURIComponent(id)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(message),
  });
  if (res.ok) {
    await res.body?.cancel();
    return;
  }
  const payload = await res.json().catch(() => null);
  throw new StreamError(String(payload?.detail ?? `the agent replied HTTP ${res.status}`), res.status);
}

/** The chat's running turn cut where it is: `POST /chats/{id}/stop`. */
export async function stopChat(id: string): Promise<void> {
  await fetch(`/api/agent/chats/${encodeURIComponent(id)}/stop`, { method: "POST" });
}

/** One of the user's chats running now, as the ps tool lists it. */
export type ProcessRow = { chat: string; here: boolean; parent: string | null; children: string[]; asked: string; calls: string[]; model: string | null };

/** `GET /ps` — the user's chats running now, then the list again each time a turn begins or ends. */
export async function* listProcesses(signal: AbortSignal): AsyncGenerator<ProcessRow[]> {
  const res = await fetch("/api/agent/ps", { signal });
  if (!res.ok || !res.body) throw new StreamError(`the agent replied HTTP ${res.status}`, res.status);
  for await (const item of parseSse(res.body)) yield item.data as unknown as ProcessRow[];
}

/** One file up to the agent's server, its facts back; the path is what a message cites. */
export async function uploadFile(file: File): Promise<Kept> {
  const res = await fetch(`/api/agent/files?name=${encodeURIComponent(file.name)}`, {
    method: "POST",
    headers: file.type ? { "content-type": file.type } : undefined,
    body: file,
  });
  if (!res.ok) {
    let detail = `upload failed with HTTP ${res.status}`;
    try {
      const payload = await res.json();
      if (typeof payload?.detail === "string") detail = payload.detail;
      else if (typeof payload?.error === "string") detail = payload.error;
    } catch {
      /* non-JSON error body */
    }
    throw new StreamError(detail, res.status);
  }
  const data = await res.json();
  return {
    path: String(data.path ?? ""),
    content_type: String(data.content_type ?? file.type ?? "application/octet-stream"),
    bytes: Number(data.bytes ?? file.size ?? 0),
    name: String(data.name ?? file.name),
  };
}
