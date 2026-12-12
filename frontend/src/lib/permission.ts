// Permission modes: whether a non-kernel tool call runs, or first asks the
// person. The mode rides every turn request (`permission_mode`), Manual unless
// the person picked another; a request without one (a loop turn, an older
// client) gets the agent's VASISHTA_PERMISSION_MODE. A paused turn arrives as the
// `permission` event (or a pending interrupt carrying `action_requests`) —
// LangChain's HITL request: every call of one model step that needs a say,
// together. The resume carries one approve | reject per call, in order, to
// POST /chats/{id}.

// Two modes: Manual and Auto. Bypass was ruled out; a stored "bypass" reads as Manual (permissionModeOf).
export const PERMISSION_MODES = ["manual", "auto"] as const;
export type PermissionMode = (typeof PERMISSION_MODES)[number];

export const PERMISSION_FACE: Record<PermissionMode, { label: string; hint: string }> = {
  auto: { label: "Auto", hint: "Reads run, writes ask first" },
  manual: { label: "Manual", hint: "Every tool call asks first" },
};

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

/** A tool's own review of its call, or nothing when the description is LangChain's stock one. */
export function reviewOf(description: unknown): string | undefined {
  const text = typeof description === "string" ? description.trim() : "";
  return text && !DEFAULT_DESCRIPTIONS.some((stock) => text.startsWith(stock)) ? text : undefined;
}

export function permissionModeOf(value: unknown): PermissionMode | null {
  return PERMISSION_MODES.includes(value as PermissionMode) ? (value as PermissionMode) : null;
}

/** The calls a HITL request names, in the order the decisions must come back. */
export function permissionCallsOf(data: { [key: string]: unknown }): PermissionCall[] {
  const requests = Array.isArray(data.action_requests) ? data.action_requests : [];
  return requests.map((r) => {
    const request = (r ?? {}) as { name?: unknown; args?: unknown; description?: unknown };
    const review = reviewOf(request.description);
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
