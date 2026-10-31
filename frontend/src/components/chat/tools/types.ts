// What each tool card is handed: the call's arguments exactly as the model's
// schema names them, the result
// already read back into a typed shape, and the call's lifecycle. Nothing
// here parses the model-facing string — an adapter does that once, when a
// card replaces the old step body; the cards only present.
import type { Json } from "../code";
import type { Attachment } from "@/lib/chat-stream";

export type { Json, Attachment };

/** A failed call, in the envelope's own fields: `code` is the raw signal
 *  ("HTTP 404", "SQLSTATE 42P01", "exit:1", "timeout", "no_provider" …),
 *  `refusal` the agent's refusal name when it refused before the world. */
export type ToolError = {
  code: string;
  message?: string;
  refusal?: string;
  /** How the user fixes it, when the agent knows (credential, authorize). */
  hint?: string;
};

/** One call, as every card takes it. `running` wins over the rest; a call
 *  that is neither running nor failed and carries a result is done. */
export type Call<A, R> = {
  args: A;
  result?: R;
  error?: ToolError;
  running?: boolean;
  /** Milliseconds the call took (or has taken, while it runs). */
  ms?: number;
  /** The kernel's pointer stamped on the result, short hash. */
  pointer?: string;
};

export type Phase = "running" | "ok" | "failed";

export function phaseOf(call: { running?: boolean; error?: ToolError }): Phase {
  if (call.running) return "running";
  return call.error ? "failed" : "ok";
}

// --- world channels -------------------------------------------------------------

export type HttpMethod = "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS";

export type RestArgs = {
  source_id: string;
  method: HttpMethod | string;
  endpoint: string;
  path_params?: Record<string, Json> | null;
  query_params?: Record<string, Json> | null;
  body?: Json;
  headers?: Record<string, string> | null;
};

export type RestResult = {
  /** The exact code when known; a success without one reads as 2xx. */
  status?: number;
  contentType?: string;
  bytes?: number;
  /** The response body: JSON, text, a staged file, or nothing (204 / "ok"). */
  body: Json | Attachment | undefined;
  headers?: Record<string, string>;
};

export type PostgresArgs = {
  source_id: string;
  statement: string;
  params?: Json[] | Record<string, Json> | null;
};

export type PostgresResult =
  | { columns: string[]; rows: Json[][]; truncated?: boolean }
  | { rowcount: number };

/** The searcher's own notes, one per line before the hits. */
export type SearchNote = { kind: "read as" | "corrected" | "scoped"; text: string };

export type SearchArgs = { query: string; tag?: string | string[] | null; k?: number | null };

export type SearchHit = { id: string; title: string; snippet: string; low?: boolean };

export type SearchResult = { notes: SearchNote[]; hits: SearchHit[]; facets: string[] };

export type GetDocsArgs = { ids: string[] };

export type GetDocsResult = { docs: { id: string; markdown: string }[]; missing: string[] };

export type WebArgs = {
  type: "search" | "fetch";
  query?: string | null;
  k?: number | null;
  link?: string | null;
  view?: "auto" | "text" | "links" | "raw" | null;
};

export type WebHit = { title: string; url: string; snippet: string };

export type WebResult =
  | { type: "search"; hits: WebHit[] }
  | {
      type: "fetch";
      url: string;
      /** What the model was shown — extracted markdown, or the raw text. */
      text: string;
      /** The body was clipped for the model; the staged file holds it all. */
      clipped?: boolean;
      staged?: Attachment;
    };

export type WebsocketArgs = {
  action: "describe" | "open" | "close";
  service?: string | null;
  output?: "audio" | "video" | null;
  inputs?: Record<string, string> | null;
  stream?: string | null;
};

export type StreamInput = { name: string; description?: string; required?: boolean; example?: string };

export type WebsocketResult =
  | { action: "describe"; service: string; inputs: StreamInput[]; outputs: ("audio" | "video" | "text")[]; duplex: boolean }
  | {
      action: "open";
      stream: string;
      service: string;
      output: "audio" | "video";
      duplex: boolean;
      /** The vendor event the stream waits on before it plays. */
      waitsFor?: string;
      /** Epoch ms the stream opened, for the live clock. */
      openedAt?: number;
    }
  | { action: "close"; stream: string };

export type WebhookOutcome =
  | { kind: "notify"; message?: string }
  | { kind: "action"; code?: string; mode?: string }
  | { kind: "agent"; instruction?: string; mode?: string };

export type WebhookArgs = {
  service?: string | null;
  events?: string[] | null;
  label?: string | null;
  /** One sentence, in the user's voice: what they get from this subscription. */
  summary?: string | null;
  outcome?: WebhookOutcome | null;
  registration?: Record<string, Json> | null;
};

export type WebhookResult = {
  slug: string;
  service: string;
  state: "live" | "pending-proof" | "stopped" | "rejected";
  events: string[];
  summary?: string;
  kind?: string;
  /** What happens on each event, in words. */
  does?: string;
  /** What the agent may do, in words. */
  may?: string;
};

// --- sandbox --------------------------------------------------------------------

export type PythonArgs = { code: string };
export type BashArgs = { script: string; folders?: string[] | null };

export type SandboxResult = { stdout: string; stderr: string; files: Attachment[]; exit?: number };

// --- the user and the page ----------------------------------------------------

export type AskArgs = {
  question: string;
  kind: "boolean" | "single" | "multi" | "text";
  options?: string[] | null;
};

/** null = the user dismissed the question and the agent moved on. */
export type AskResult = { answer: boolean | string | string[] | null; freeform?: boolean };

// --- presentation ---------------------------------------------------------------

export type ComponentsArgs = { query?: string };

/** One catalog row as the components tool answers it: its props as JSON
 *  Schema when the row was matched, absent in a bare listing. */
export type ComponentRow = { name: string; description: string; props?: Record<string, Json>; children?: boolean };

export type ComponentsResult = { count: number; components: ComponentRow[] };

/** A render call's arguments are json-render's spec itself. */
export type RenderArgs = { root: string; elements: Record<string, { type: string; props?: Record<string, Json>; children?: string[] }> };

export type RenderResult = { elements: number };

export type MediaArgs = {
  staged_file: string;
  action?: "play" | "pause" | "stop" | "seek";
  /** Seconds. */
  at?: number | null;
  name: string;
};

export type ManArgs = { topic?: string | null; offset?: number };

export type ManResult = {
  topic: string | null;
  markdown: string;
  /** 1-based page and total, when the topic spans more than one. */
  page?: number;
  pages?: number;
  /** The topic list, when `man` was called without one. */
  topics?: { name: string; summary: string }[];
};

export type ToolkitArgs = { names: string[] };
export type ToolkitResult = { loaded: string[]; unknown?: string[] };

// --- kernel ---------------------------------------------------------------------

/** One object in the context window, as the residency strip draws it. */
export type Resident = {
  hash: string;
  label: string;
  state: "resident" | "folded" | "offloaded";
  tokens: number;
};

export type PointerArgs = { pointers: string[] };

export type PointerResult = {
  /** The pointers the call moved (folded / unfolded / offloaded). */
  moved: string[];
  /** The window before and after, when the residency map rode along. */
  before?: Resident[];
  after?: Resident[];
  /** The window's capacity, tokens. */
  window?: number;
};

export type ReadArgs = { pointer: string; offset?: number };

export type ReadResult = { text: string; offset: number; end: number; total: number; label?: string };

export type SpawnArgs = { goal: string; pointers: { hash: string; description: string }[] };

export type SpawnResult = {
  spawned: string;
  /** Filled once the child answers on its thread. */
  state?: "queued" | "running" | "done" | "failed";
  answer?: string;
  threadHref?: string;
};

export type MemoryType = "fact" | "procedure";

export type Memory = {
  id: number;
  type: MemoryType;
  body: string;
  tags: string[];
  untrusted?: boolean;
  state?: "live" | "staged" | "revoked";
};

export type RememberArgs = { body: string; memory_type?: MemoryType; tags?: string[] | null; source?: string };
export type RememberResult = { id: number; state: string; untrusted?: boolean };

export type RecallArgs = { query: string; tags?: string[] | null; limit?: number };
export type RecallResult = { memories: Memory[] };

export type ReviseArgs = { memory_id: number; body?: string | null; memory_type?: MemoryType | null; tags?: string[] | null };
/** `before` is the memory as it stood, when the card can show the change. */
export type ReviseResult = { id: number; before?: Memory };

export type ForgetArgs = { memory_id: number };
export type ForgetResult = { id: number; state: "revoked"; memory?: Memory };

export type Timer = { id: number; fire_at: number; message: string; channel: string; tainted?: boolean };

export type RemindArgs = { fire_at: number; message: string; channel?: string | null };
export type RemindResult = { id: number; fire_at: number; channel: string; tainted?: boolean };

export type TimersArgs = { limit?: number | null };
export type TimersResult = { timers: Timer[] };

export type RescheduleArgs = { reminder_id: number; fire_at?: number | null; message?: string | null; channel?: string | null };
export type RescheduleResult = { id: number; before?: Timer; after?: Timer };

export type CancelArgs = { reminder_id: number };
export type CancelResult = { id: number; timer?: Timer };
