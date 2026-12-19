// The chat's entries and the server-sent events they are read from. Per turn
// the order is
//   session → ([memories] → [thinking] → [usage] → tool_call → tool_result [→ *_required | question])*
//            → answer | error → done
// A `shown_memories` event is what the kernel showed the model before that
// step's call; it renders against the step it rode on.
// The agent's server streams them (lib/agent-stream.ts); a held turn
// continues through POST /chats/{id} with the user's decision, which streams
// the same events. Kept free of "use client" so the server page can share the
// types.

import { windows } from "@/atty/windows";
import type { Judgment } from "@/lib/agent-stream";
import type { PermissionCall, PermissionDecision } from "./permission";

/** What a held call is short of, as the agent's server names it. */
export type SignInRefusal = "auth_missing" | "credential_missing" | "sign_in_required" | "credential_expired" | "credential_rejected";

/** An SSE payload. Every field is optional and `unknown` — the shape varies by
 *  event name; consumers narrow (String(), typeof) at the point of use. */
export type EventData = {
  [key: string]: unknown;
};

export type SseEvent = { event: string; data: EventData };

/** Where a first message came from when a subscription's event started the
 *  turn: the service, the event type and the subscription that asked. */
export type WorldSource = { kind: "world"; service: string; subscription: string; event_type: string };

export function worldSourceOf(value: unknown): WorldSource | undefined {
  if (!value || typeof value !== "object") return undefined;
  const v = value as Record<string, unknown>;
  if (v.kind !== "world") return undefined;
  return {
    kind: "world",
    service: String(v.service ?? ""),
    subscription: String(v.subscription ?? ""),
    event_type: String(v.event_type ?? ""),
  };
}

/** Token counts, as the agent's `usage` events report them (per model step)
 *  and `done.usage` totals them (per turn). */
export type Usage = { input: number; output: number; cached: number };
export const NO_USAGE: Usage = { input: 0, output: 0, cached: 0 };

/** Lift a `usage` payload — {input_tokens, output_tokens, cached_tokens?}. */
export function usageOf(data: EventData | null | undefined): Usage {
  return {
    input: Number(data?.input_tokens) || 0,
    output: Number(data?.output_tokens) || 0,
    cached: Number(data?.cached_tokens) || 0,
  };
}

export function addUsage(a: Usage, b: Usage): Usage {
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    cached: a.cached + b.cached,
  };
}

export function hasUsage(u: Usage): boolean {
  return u.input + u.output > 0;
}

/** 840 → "840", 12_345 → "12.3k", 2_000_000 → "2.0M" — the TUI's counter, abbreviated. */
export function fmtTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}k`;
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

/** The compact `↑in ↓out · ⚡cached` line the footer and answer eyebrows share. */
export function usageLine(u: Usage): string {
  const base = `↑${fmtTokens(u.input)} ↓${fmtTokens(u.output)}`;
  return u.cached > 0 ? `${base} · ⚡${fmtTokens(u.cached)}` : base;
}

/** One rendered line of the transcript. `answer.live` marks the still-streaming
 *  block; `tool.result === undefined` marks a call whose result hasn't landed.
 *  A `signin` is a call the world held for a credential — `decided` is what
 *  the user did, undefined while the card is live. */
export type Attachment = {
  staged_file: string;
  content_type: string;
  bytes: number;
  name: string;
  /** A live stream (`staged_file` "stream:<id>") the person can talk into. */
  duplex?: boolean;
};

/** A playback command the audio/video tools issued (`media_command` SSE): the
 *  staged file's facts plus what the viewer's player does with it. */
export type MediaCommand = Attachment & {
  tool: "audio" | "video";
  action: "play" | "pause" | "stop" | "seek";
  /** Seconds: `seek` lands here, `play` starts here; null otherwise. */
  at: number | null;
};

const MEDIA_ACTIONS = ["play", "pause", "stop", "seek"] as const;

/** Lift a `media_command` payload; null when it names no file or no known
 *  action — a malformed command never reaches the player. */
export function mediaCommandOf(data: EventData): MediaCommand | null {
  const action = MEDIA_ACTIONS.find((a) => a === data.action);
  if (!action || typeof data.staged_file !== "string" || !data.staged_file) return null;
  return {
    tool: data.tool === "audio" ? "audio" : "video",
    action,
    at: typeof data.at === "number" ? data.at : null,
    staged_file: data.staged_file,
    name: String(data.name ?? "") || data.staged_file.split("/").pop() || "file",
    content_type: String(data.content_type ?? ""),
    bytes: Number(data.bytes) || 0,
    ...(data.duplex === true ? { duplex: true } : {}),
  };
}

/** A staged file the python/bash tools rewrote under its own basename
 *  (`file_version` SSE): the new file's facts plus the path it replaces. */
export type FileVersion = Attachment & { version_of: string };

/** Lift a `file_version` payload; null when it names no file or no original. */
export function fileVersionOf(data: EventData): FileVersion | null {
  const { staged_file, version_of } = data;
  if (typeof staged_file !== "string" || !staged_file || typeof version_of !== "string" || !version_of)
    return null;
  return {
    staged_file,
    version_of,
    content_type: String(data.content_type ?? ""),
    bytes: Number(data.bytes) || 0,
    name: String(data.name ?? "") || staged_file.split("/").pop() || "file",
  };
}

/** The latest version of a staged file: follow the session's versions from
 *  `file` to the newest path, keeping the name the person knows it by. */
export function latestOf(file: Attachment, versions: FileVersion[]): Attachment {
  let current = file;
  for (let hop = 0; hop < versions.length; hop++) {
    const next = versions.findLast((v) => v.version_of === current.staged_file);
    if (!next) break;
    current = { ...next, name: file.name };
  }
  return current;
}

/** One memory the gate weighed before a call (a `shown_memories` event): the
 *  twelve-hex id the model names it by, its kind, its text, its standing from
 *  the log, the judge's answer, and whether it went into the block. The
 *  standing is absent on a chat read back, which keeps no nearness. */
export type InjectedMemory = {
  id: string;
  kind: "fact" | "procedure";
  body: string;
  nearness?: number | null;
  shown?: number | null;
  named?: number | null;
  last_used?: string | null;
  revised?: string | null;
  /** steers, held, or unjudged when no judge answered: what the code did with the number. */
  answer: string;
  /** The judge's number, 0 to 1; absent when unjudged. */
  strength?: number | null;
  injected: boolean;
  /** The model named it on the reply that followed; known on a chat read back. */
  used?: boolean;
};

/** One service of an install batch as it goes (an `installing` event): its
 *  place in the batch, and once it ends, how many documents or why refused. */
export type Installing = {
  name: string;
  state: "started" | "installed" | "removed" | "refused";
  index: number;
  total: number;
  documents?: number | null;
  refusal?: string | null;
  message?: string | null;
};

export type Entry =
  | {
      kind: "user";
      text: string;
      /** The message's own pointer, as saved; none for one typed this session. */
      pointer?: string;
      attachments?: Attachment[];
      /** Set when the world wrote it: an event that started this turn. */
      source?: WorldSource;
    }
  | {
      kind: "thinking";
      text: string;
      /** When the model step that produced it began (the turn's start, or the
       *  previous tool result landing) and when the block closed — the "thought
       *  for" line once it is folded. A step that streamed no reasoning leaves
       *  an empty block with both stamps: the record of where it thought. */
      startedAt?: number;
      endedAt?: number;
    }
  | {
      /** What the gate weighed before this step's call: the memories that went
       *  into the block first, then the ones held back, each with the judge's
       *  answer. Renders against the step it rode on. */
      kind: "memories";
      memories: InjectedMemory[];
    }
  | {
      kind: "tool";
      callId?: string;
      name: string;
      args: unknown;
      result?: string;
      /** What the judge said of the call's citation, when it cited documents. */
      judgment?: Judgment;
      /** A runnable curl of the wire request, when the agent runs with
       *  VASISHTA_TOOL_DEBUG — streamed live only, never in restored history. */
      curl?: string;
      /** An install's batch as it goes, the latest word per service — streamed
       *  live only, never in restored history. */
      installing?: Installing[];
      /** Wall-clock stamps the console sets as the call opens and its result
       *  lands — the elapsed counter while it runs. Absent on restored history. */
      startedAt?: number;
      endedAt?: number;
    }
  | {
      kind: "answer";
      text: string;
      /** The answer's own pointer, as saved. */
      pointer?: string;
      live?: boolean;
      usage?: Usage;
      model?: string | null;
    }
  | { kind: "error"; text: string }
  | {
      /** A call the world refused for want of a credential, held until the user
       *  connects the service on the card; the refusal names what is short. */
      kind: "signin";
      service: string;
      refusal: SignInRefusal;
      message: string;
      decided?: "connected" | "cancelled";
    }
  | { kind: "approval"; tool: string; service: string; traits: string[] }
  | {
      /** The model's question to the person (the ask tool), typed so the card
       *  renders the control it calls for; `answered` is what went back — null
       *  when the person cancelled it instead. */
      kind: "question";
      question: string;
      ask: AskKind;
      options: string[];
      answered?: Answer | null;
    }
  | {
      /** The bash tool waiting on the person's say over folders of this machine:
       *  the folders, where each will appear inside the sandbox, and the head of
       *  the script that reads them. `decided` is what went back — undefined
       *  while the card is live. */
      kind: "access";
      tool: string;
      paths: string[];
      mounts: string[];
      script: string;
      decided?: AccessDecision;
    }
  | {
      /** A model step's tool calls waiting on the person under the permission
       *  mode — all of them together, one say each. `decided` is what went
       *  back, in call order — undefined while the card is live. */
      kind: "permission";
      calls: PermissionCall[];
      decided?: PermissionDecision[];
    }
  | { kind: "auth"; text: string }
  | { kind: "note"; text: string }
  /** The chat began by continuing another: that chat, the agent's brief, the results it carried. */
  | { kind: "opening"; chat: string; brief: string; pointers: { pointer: string; tool: string; reason: string }[] }
  /** The work went on in another chat. */
  | { kind: "continued"; chat: string };

/** How the person answers an ask — the kinds the agent's ask tool takes. */
export type AskKind = "boolean" | "single" | "multi" | "text";
const ASK_KINDS: readonly string[] = ["boolean", "single", "multi", "text"];
export function askKindOf(value: unknown): AskKind {
  return ASK_KINDS.includes(String(value)) ? (value as AskKind) : "text";
}

/** What goes back: a yes/no, one option, several, or a line of text — any kind
 *  also takes the line of text, for an answer none of the options fits. */
export type Answer = boolean | string | string[];

/** The person's say over the host folders the bash tool asked for: read them
 *  this once, always (kept on file in the runtime home), or not at all. */
export type AccessDecision = "once" | "always" | "reject";


/** What a chat id must match. */
export function isSessionId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value);
}

/** A model spec ("openrouter:deepseek/deepseek-v4-flash-0731") split for display:
 *  the provider prefix and the bare model name after any vendor path. */
/** A model spec, `openrouter:<provider>/<model>`: the provider the mark, the model the label. */
export function modelFace(spec: string): { provider: string; label: string } {
  const i = spec.indexOf(":");
  if (i === -1) return { provider: "", label: spec };
  const rest = spec.slice(i + 1);
  return {
    provider: spec.slice(0, i),
    label: rest.slice(rest.lastIndexOf("/") + 1),
  };
}

/** A failed open of the stream. `status` is the agent's HTTP status, 0 when
 *  the fetch itself failed. */
export class StreamError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
    this.name = "StreamError";
  }
}

export async function* parseSse(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<SseEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let end;
      while ((end = buffer.indexOf("\n\n")) !== -1) {
        const block = parseBlock(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        if (block) yield block;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function parseBlock(block: string): SseEvent | null {
  let event = "message";
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
  }
  if (!data.length) return null;
  try {
    return { event, data: JSON.parse(data.join("\n")) };
  } catch {
    return null;
  }
}

// --- tool-call argument rendering ---

// A tool argument often arrives as JSON-inside-a-string (a REST request body, a
// stringified payload). Recursively parse those so a value renders as real nested
// structure — {"per_page":1} — not a run of escaped \" and \n.
function deepParse(value: unknown): unknown {
  if (typeof value === "string") {
    const t = value.trim();
    if ((t[0] === "{" && t.endsWith("}")) || (t[0] === "[" && t.endsWith("]"))) {
      try {
        return deepParse(JSON.parse(t));
      } catch {
        /* not JSON — leave the string as-is */
      }
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(deepParse);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, deepParse(v)]),
    );
  return value;
}

/** The call's full argument list as a function signature — `key: value` pairs,
 *  object/array values compacted to JSON. Never truncated; the caller wraps. */
/** The call's own arguments: what every call carries first (the reason, the citations) left out. */
export function ownArgs(args: unknown): Record<string, unknown> {
  const { reason, citations, ...rest } = argsOf(args);
  void reason;
  void citations;
  return rest;
}

export function argsSummary(args: unknown): string {
  const val = (v: unknown) => JSON.stringify(deepParse(v)) ?? "";
  if (args === null || typeof args !== "object" || Array.isArray(args))
    return args === undefined ? "" : val(args);
  return Object.entries(args)
    .filter(([key]) => key !== "reason" && key !== "citations") // what every call carries first — shown above the call, not here
    .map(([key, value]) => `${key}: ${val(value)}`)
    .join(", ");
}

/** The call as the model made it — `Name({…})`, the arguments as JSON: on
 *  one line for a row, indented for the card. */
export function callOf(name: string, args: unknown, pretty = false): string {
  const json = args === undefined ? "" : (JSON.stringify(args, null, pretty ? 2 : 0) ?? "");
  return `${name}(${json})`;
}

/** What a call cites: the pointer of the fetch result it read the operation
 *  in, so the row links to the row that minted it. */
export function refsOf(args: unknown): string[] {
  // A world call's citations are whole pointers, kind#hash, each once.
  const cited = argsOf(args).citations;
  const pointers = Array.isArray(cited) ? cited.filter((c): c is string => typeof c === "string") : [];
  return [...new Set(pointers.map((p) => p.trim().toLowerCase()))];
}

/** The pointers a kernel syscall acts on, shown as chips after its sentence
 *  the way a world call's refs are: fold/unfold/offload take a `pointers`
 *  list, read a single `pointer`, spawn a list of `{hash, description}`. Bare,
 *  lowercased, each once — so each links to the row that minted it. */
/** The pointers a call acts on: a read's one, a fold's first and last, an unfold's block. */
export function targetsOf(name: string, args: unknown): string[] {
  const a = argsOf(args);
  const raw = name === "read" ? [a.pointer] : name === "fold" ? [a.first, a.last] : name === "unfold" ? [a.block] : [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const pointer = item.trim().toLowerCase();
    if (pointer) seen.add(pointer);
  }
  return [...seen];
}

const HEX = "0123456789abcdef";
/** What a pointer can name: the word before its hash, as the agent's server stamps it. */
// The closed set, mirrored from the server's one owner, vasishta/pointers.py.
const KINDS = ["user", "answer", "result", "fold", "chat", "memory", "document", "timer", "event"];

/** A message's pointer: its first line, when that line is `[kind#hash]`, the
 *  hash twelve hex characters; the body is what sits under it. */
export function pointerOf(result: string): { hash: string | null; kind: string | null; body: string } {
  const at = result.indexOf("\n");
  const first = at === -1 ? result : result.slice(0, at);
  const inner = first.startsWith("[") && first.endsWith("]") ? first.slice(1, -1) : "";
  const [kind, hash] = inner.split("#");
  const named = KINDS.includes(kind) && hash?.length === 12 && [...hash].every((c) => HEX.includes(c));
  return named ? { hash, kind, body: at === -1 ? "" : result.slice(at + 1) } : { hash: null, kind: null, body: result };
}

/** Whether a tool's result is what a call the agent did not wait for answers at once: the run
 *  goes on, and its real result arrives later for the same call. */
export function stillRunning(result: string): boolean {
  // The server writes that answer one way (`Running` in interrupts.py), so its opening tells it
  // apart without parsing every result on every render.
  return pointerOf(result).body.startsWith('{"running":true');
}

/** The hash out of a pointer as the model writes it, `kind#hash`; a bare hash is its own. */
/** A row's hash, as its pointer names it: its id's first twelve hex characters (pointers.py prefixed). */
export function hashOfId(id: string): string {
  return id.replaceAll("-", "").slice(0, 12);
}

export function hashOf(pointer: string): string {
  return pointer.trim().toLowerCase().split("#").pop() ?? "";
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const WORDLY = `${LETTERS}0123456789_`;

/** A text split around every `kind#hash` written whole in it, so each can be
 *  drawn as a chip: the words between as strings, each pointer as `{pointer}`. */
export function pointersIn(text: string): (string | { pointer: string })[] {
  const out: (string | { pointer: string })[] = [];
  let from = 0;
  let at = text.indexOf("#");
  while (at !== -1) {
    let start = at;
    while (start > 0 && LETTERS.includes(text[start - 1])) start -= 1;
    const kind = text.slice(start, at);
    const hash = text.slice(at + 1, at + 13);
    const edges = !WORDLY.includes(text[start - 1] ?? " ") && !WORDLY.includes(text[at + 13] ?? " ");
    const whole = hash.length === 12 && [...hash].every((c) => HEX.includes(c)) && edges;
    if (KINDS.includes(kind) && whole) {
      if (start > from) out.push(text.slice(from, start));
      out.push({ pointer: `${kind}#${hash}` });
      from = at + 13;
    }
    at = text.indexOf("#", at + 1);
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}

/** A fold in force: the stretch of results it hides, by their pointers, the
 *  block that stands for it, and the reason the model gave. */
export type Fold = { first: string; last: string; block: string; reason: string };

function recordOf(text: string): Record<string, unknown> {
  try {
    return argsOf(JSON.parse(text));
  } catch {
    return {};
  }
}

/** The folds in force, read from the transcript the way the kernel keeps
 *  them: every fold reply adds one — its block is the reply's own pointer,
 *  its stretch and reason are the reply's body — and every unfold reply
 *  takes the block it names away. */
export function foldsOf(entries: Entry[]): Fold[] {
  const folds: Fold[] = [];
  for (const e of entries) {
    if (e.kind !== "tool" || e.result === undefined) continue;
    const { hash, body } = pointerOf(e.result);
    const r = recordOf(body);
    if (e.name === "fold" && hash && typeof r.first === "string" && typeof r.last === "string") {
      folds.push({ first: r.first, last: r.last, block: hash, reason: typeof r.reason === "string" ? r.reason : "" });
    } else if (e.name === "unfold" && typeof r.block === "string") {
      const at = folds.findIndex((f) => f.block === r.block);
      if (at !== -1) folds.splice(at, 1);
    }
  }
  return folds;
}

/** Which fold hides each result: every pointer between a fold's two edges, by
 *  its place in the order of results, either way round — the kernel's rule.
 *  Folds nest: a fold whose own block lies inside a later fold is out of view
 *  too, so each result is answered with the outermost fold over it, the one
 *  the model can see. */
export function hiddenBy(order: string[], folds: Fold[]): Map<string, Fold> {
  const covering = new Map<string, Fold>();
  for (const fold of folds) {
    const a = order.indexOf(fold.first);
    const b = order.indexOf(fold.last);
    if (a === -1 || b === -1) continue;
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) covering.set(order[i]!, fold);
  }
  const hidden = new Map<string, Fold>();
  for (const [name, fold] of covering) {
    let outer = fold;
    while (covering.has(outer.block)) outer = covering.get(outer.block)!;
    hidden.set(name, outer);
  }
  return hidden;
}

/** A tool result as markdown for a person. Three rules, the same for every
 *  text a tool returns, none of them about a tool: a lone `---` line is the
 *  rule between blocks (the tools write it between hits and between docs); a
 *  block that is JSON is fenced and re-indented; within a block a newline
 *  stays a line break — so a line followed by `---` never becomes a heading,
 *  and a title and its snippet don't run together. */
export function resultMarkdown(result: string): string {
  return result
    .split(/^-{3,}\s*$/m)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => jsonFence(block) ?? textBlock(block))
    .join("\n\n---\n\n");
}

/** A block that isn't JSON entire may still carry a JSON line — a doc with a
 *  trailer after it. Each such line is fenced on its own; the text between
 *  keeps its line breaks. */
function textBlock(block: string): string {
  const out: string[] = [];
  let text: string[] = [];
  const flush = () => {
    if (text.length) out.push(text.join("  \n"));
    text = [];
  };
  for (const line of block.split("\n")) {
    const fenced = jsonFence(line.trim());
    if (fenced) {
      flush();
      out.push(fenced);
    } else text.push(line);
  }
  flush();
  return out.join("\n\n");
}

/** The text as a fenced, re-indented JSON block — null when it isn't JSON. */
function jsonFence(text: string): string | null {
  if (!((text[0] === "{" && text.endsWith("}")) || (text[0] === "[" && text.endsWith("]")))) return null;
  try {
    return "```json\n" + JSON.stringify(JSON.parse(text), null, 2) + "\n```";
  } catch {
    return null;
  }
}

// --- the step's sentence and its request, both from the call's arguments ----------
// The row and the request card behind it read the tool's name and arguments
// only. The one thing taken from a result is the envelope's `ok`/`error`,
// which every tool shares; nothing here knows a tool's result format.

/** The call's arguments as a plain record — `{}` for anything that isn't one. */
export function argsOf(args: unknown): Record<string, unknown> {
  return args !== null && typeof args === "object" && !Array.isArray(args)
    ? (args as Record<string, unknown>)
    : {};
}

function str(value: unknown): string {
  if (value === undefined || value === null) return "";
  return typeof value === "string" ? value : String(value);
}

/** An argument that should be a list of strings, as one — `[]` otherwise. */
export function stringsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** A statement's first line, whitespace collapsed — the one-line face of SQL
 *  or a script. */
function firstLine(text: string): string {
  return text.trim().split("\n")[0]?.replace(/\s+/g, " ").trim() ?? "";
}

/** One run of the sentence: plain words, the `ink` object, or a mono `id`. */
export type Part = { text: string; face?: "ink" | "id" };

/** `a`, `a and b`, `a, b and 3 more` — ids in mono between plain joins. */
function listOf(items: string[]): Part[] {
  const id = (text: string): Part => ({ text, face: "id" });
  if (items.length === 0) return [];
  if (items.length === 1) return [id(items[0]!)];
  if (items.length === 2) return [id(items[0]!), { text: " and " }, id(items[1]!)];
  return [id(items[0]!), { text: ", " }, id(items[1]!), { text: ` and ${items.length - 2} more` }];
}

/** A window by the name on the desktop while it is open there. */
const windowTitle = (pointer: string) => windows().find((one) => one.id === pointer.slice(pointer.indexOf("#") + 1))?.title ?? "a window";

/** What the row says: the verb, present while the call runs and past once it
 *  returns, and the rest of the sentence in the agent's voice — `Searched
 *  github for “…”`, `Called github GET /user/orgs`, `Ran tally.py`. */
export function sentenceOf(
  name: string,
  args: unknown,
  running: boolean | "ask",
): { verb: string; rest: Part[] } {
  const a = argsOf(args);
  const verb = (now: string, then: string, ask: string) => (running === "ask" ? ask : running ? now : then);
  const plain = (text: string): Part => ({ text });
  const ink = (text: string): Part => ({ text, face: "ink" });
  const id = (text: string): Part => ({ text, face: "id" });
  switch (name) {
    case "search": {
      const services = stringsOf(a.services);
      return {
        verb: verb("Searching", "Searched", "Search"),
        rest: [plain(services.length ? `${services.join(", ")} for ` : "for "), ink(`“${str(a.query)}”`)],
      };
    }
    case "fetch": {
      const keys = stringsOf(a.keys);
      const count = `${keys.length} ${keys.length === 1 ? "doc" : "docs"}`;
      return {
        verb: verb("Reading", "Read", "Read"),
        rest: [plain(`${count} from ${str(a.service)}, `), ...listOf(keys)],
      };
    }
    case "rest": {
      const { method, path, service } = restRequest(args);
      return { verb: verb("Calling", "Called", "Call"), rest: [plain(`${service} `), id(`${method} ${path}`)] };
    }
    case "python":
      return { verb: verb("Python", "Python", "Run Python"), rest: [id(firstLine(str(a.code)))] };
    case "bash":
      return { verb: verb("Bash", "Bash", "Run"), rest: [id(firstLine(str(a.script)))] };
    case "install": {
      const names = Array.isArray(a.specs) ? a.specs.map((s) => str(argsOf(s).name)).filter(Boolean) : [];
      // A package by its file name: its manifest's name is known only once the call opens it.
      const packages = Array.isArray(a.packages) ? a.packages.map((p) => str(p).slice(str(p).lastIndexOf("/") + 1)).filter(Boolean) : [];
      return {
        verb: verb(a.dry_run ? "Checking" : "Installing", a.dry_run ? "Checked" : "Installed", "Install"),
        rest: [...listOf([...names, ...packages]), ...(a.tool ? [plain(` as ${str(a.tool)}`)] : [])],
      };
    }
    case "update": {
      const names = Array.isArray(a.specs) ? a.specs.map((s) => str(argsOf(s).name)).filter(Boolean) : [];
      return {
        verb: verb(a.dry_run ? "Checking" : "Updating", a.dry_run ? "Checked" : "Updated", "Update"),
        rest: [...listOf(names), ...(a.tool ? [plain(` as ${str(a.tool)}`)] : [])],
      };
    }
    case "uninstall":
      return { verb: verb("Uninstalling", "Uninstalled", "Uninstall"), rest: listOf(stringsOf(a.names)) };
    case "fold":
      return { verb: verb("Folding", "Folded", "Fold"), rest: [] };
    case "unfold":
      return { verb: verb("Unfolding", "Unfolded", "Unfold"), rest: [] };
    case "read":
      return { verb: verb("Reading", "Read", "Read"), rest: a.pointer ? [] : [plain("the table of results")] };
    case "remember": {
      const kind = str(a.kind) || "fact";
      return { verb: verb("Remembering", "Remembered", "Remember"), rest: [plain(`a ${kind}, `), ink(firstLine(str(a.body)))] };
    }
    case "recall":
      return { verb: verb("Recalling", "Recalled", "Recall"), rest: [plain("memories for "), ink(`“${str(a.query)}”`)] };
    case "revise":
      return { verb: verb("Revising", "Revised", "Revise"), rest: [plain("memory "), id(`#${str(a.id)}`)] };
    case "forget":
      return { verb: verb("Forgetting", "Forgot", "Forget"), rest: [plain("memory "), id(`#${str(a.id)}`)] };
    case "webhook": {
      const outcome = argsOf(a.outcome);
      return {
        verb: verb("Listening to", "Listening to", "Listen to"),
        rest: [id(str(a.service)), plain(" as "), ink(str(a.label)), ...(outcome.kind ? [plain(`, ${str(outcome.kind)}`)] : [])],
      };
    }
    case "open":
      return { verb: verb("Opening", "Opened", "Open"), rest: [id(str(a.pointer))] };
    case "grpc":
      return { verb: verb("Calling", "Called", "Call"), rest: [plain(`${str(a.service)} `), id(str(a.method))] };
    case "graphql":
      return { verb: verb("Calling", "Called", "Call"), rest: [plain(`${str(a.service)} `), id(firstLine(str(a.query)))] };
    case "elasticsearch":
      return { verb: verb("Calling", "Called", "Call"), rest: [plain(`${str(a.service)} `), id(`${str(a.method).toUpperCase()} ${str(a.path)}`)] };
    case "postgres":
    case "mysql":
    case "sqlite":
    case "sqlserver":
    case "clickhouse":
    case "snowflake":
    case "bigquery":
      return { verb: verb("Running", "Ran", "Run"), rest: [plain(`on ${str(a.service)} `), id(firstLine(str(a.statement)))] };
    case "mongodb": {
      // A command's name is its first key: {"insert": "customers", ...}.
      const [command, target] = Object.entries(argsOf(a.command))[0] ?? ["", ""];
      return { verb: verb("Running", "Ran", "Run"), rest: [plain(`on ${str(a.service)} `), id(`${command} ${str(target)}`.trim())] };
    }
    case "redis":
      return { verb: verb("Running", "Ran", "Run"), rest: [plain(`on ${str(a.service)} `), id(stringsOf(a.command).join(" "))] };
    case "mouse": {
      const [now, then, ask] = { click: ["Clicking", "Clicked", "Click"], double_click: ["Double-clicking", "Double-clicked", "Double-click"], right_click: ["Right-clicking", "Right-clicked", "Right-click"], scroll: ["Scrolling", "Scrolled", "Scroll"] }[str(a.action)] ?? ["Pointing", "Pointed", "Point"];
      return { verb: verb(now!, then!, ask!), rest: [plain("in "), ink(windowTitle(str(a.window)))] };
    }
    case "keyboard": {
      const keys = stringsOf(a.keys);
      const what = keys.length ? [...keys, str(a.text)].filter(Boolean).join(" ") : `“${firstLine(str(a.text))}”`;
      return { verb: keys.length ? verb("Pressing", "Pressed", "Press") : verb("Typing", "Typed", "Type"), rest: [ink(what), plain(" in "), ink(windowTitle(str(a.window)))] };
    }
    default:
      return { verb: verb("Calling", "Called", "Call"), rest: [plain(`${name} `), id(argsSummary(args))] };
  }
}

export type Pair = [string, string];

/** A mapping argument as display pairs: a list value becomes one pair per
 *  item, a nested object its compact JSON. */
export function pairsOf(value: unknown): Pair[] {
  const out: Pair[] = [];
  for (const [key, item] of Object.entries(argsOf(value))) {
    if (Array.isArray(item)) for (const each of item) out.push([key, str(each)]);
    else if (item !== null && typeof item === "object") out.push([key, JSON.stringify(item)]);
    else out.push([key, str(item)]);
  }
  return out;
}

/** The REST call as a request: the method, the service, the endpoint template
 *  and its path with the placeholders filled, the query string as written,
 *  the pairs behind each, and the body parsed. */
export function restRequest(args: unknown): {
  method: string;
  service: string;
  endpoint: string;
  path: string;
  query: string;
  url: string;
  pathParams: Pair[];
  queryParams: Pair[];
  headers: Pair[];
  body: unknown;
} {
  const a = argsOf(args);
  const method = str(a.method).toUpperCase() || "GET";
  const pathParams = pairsOf(a.path_params);
  const queryParams = pairsOf(a.query_params);
  const values = Object.fromEntries(pathParams);
  const endpoint = str(a.endpoint);
  const path = endpoint.replace(/\{([^}]+)\}/g, (whole, key: string) => values[key] ?? whole);
  const query = queryParams.map(([k, v]) => `${k}=${v}`).join("&");
  return {
    method,
    service: str(a.service),
    endpoint,
    path,
    query,
    url: query ? `${path}?${query}` : path,
    pathParams,
    queryParams,
    headers: pairsOf(a.headers),
    body: a.body === undefined || a.body === null ? undefined : deepParse(a.body),
  };
}

/** The search as the Search leaf would take it: the query with each scope as
 *  a `tag:` term, which is how that leaf composes a scope into `q`. */
export function searchQueryOf(args: unknown): { query: string; services: string[]; limit: string } {
  const a = argsOf(args);
  return { query: str(a.query), services: stringsOf(a.services), limit: str(a.limit) };
}

/** Whether a result is a failure, read off its shape: a refusal, a REST status
 *  of 400 or more, a sandbox exit other than 0. */
export function envelopeOf(body: string): { ok: boolean; error: string } {
  const t = body.trim();
  if (t[0] === "{" && t.endsWith("}")) {
    try {
      const o = JSON.parse(t);
      if (o && typeof o === "object" && typeof o.refusal === "string") return { ok: false, error: o.refusal };
      if (o && typeof o === "object" && typeof o.status === "number" && "elapsed_ms" in o && o.status >= 400)
        return { ok: false, error: `HTTP ${o.status}` };
      if (o && typeof o === "object" && typeof o.exit_code === "number" && o.exit_code !== 0)
        return { ok: false, error: `exit:${o.exit_code}` };
    } catch {
      /* not JSON — a payload */
    }
  }
  return { ok: true, error: "" };
}

export function sizeOf(chars: number): string {
  return chars >= 1024 ? `${(chars / 1024).toFixed(1)} KB` : `${chars} B`;
}
