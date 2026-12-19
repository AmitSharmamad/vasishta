// Pauses: a tool call whose tool says it confirms asks the user first; the
// server decides which, by the tool's traits. A paused turn arrives as the
// `permission` event (or a pending interrupt carrying `action_requests`) —
// LangChain's HITL request: every call of one model step that needs a say,
// together. The resume carries one approve | reject per call, in order, to
// POST /chats/{id}.

export type PermissionDecision = "approve" | "reject";

/** One call the model step paused on: the tool, the arguments it would run
 *  with, and — when the tool reviews its own call (install, uninstall) — what
 *  it will do, in the tool's words. */
export type PermissionCall = {
  tool: string;
  args: unknown;
  review?: string;
  /** Its tool says the call reaches past the chat (the server's `reaches`): the desktop's dialog asks it. */
  reaches?: boolean;
};

/** LangChain's own description of a held call is a stock line plus the raw
 *  call; only a tool's own review is worth showing. */
const DEFAULT_DESCRIPTIONS = ["Tool call needs your approval", "Tool execution requires approval"];

/** The database tools. The document such a call rests on describes a table, not what the call
 *  does, so its summary is no review of the call. */
const DATABASES = new Set(["postgres", "mysql", "sqlite", "sqlserver", "clickhouse", "snowflake", "bigquery", "mongodb", "redis", "elasticsearch"]);

/** A tool's own review of its call, or nothing when the description is LangChain's stock one
 *  or a database table's summary. */
export function reviewOf(tool: string, description: unknown): string | undefined {
  const text = typeof description === "string" ? description.trim() : "";
  if (!text || DATABASES.has(tool)) return undefined;
  return DEFAULT_DESCRIPTIONS.some((stock) => text.startsWith(stock)) ? undefined : text;
}

/** The calls a HITL request names, in the order the decisions must come back. */
export function permissionCallsOf(data: { [key: string]: unknown }): PermissionCall[] {
  const requests = Array.isArray(data.action_requests) ? data.action_requests : [];
  return requests.map((r) => {
    const request = (r ?? {}) as { name?: unknown; args?: unknown; description?: unknown };
    const review = reviewOf(String(request.name ?? ""), request.description);
    return { tool: String(request.name ?? "a tool"), args: request.args ?? {}, ...(review ? { review } : {}) };
  });
}

/** True when a decisions list is well formed: approve | reject, at least one. */
export function decisionsOk(value: unknown): value is PermissionDecision[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((d) => d === "approve" || d === "reject")
  );
}
