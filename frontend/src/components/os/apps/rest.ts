// The agent's own tools, called directly as a desktop app's click: `tool` makes
// any one call, and `rest` is the rest tool's (a service by name, a method, an
// endpoint with its path and query parts, a body). The Terminal calls through
// here, and so do the packaged apps (apps/), their calls answered by their window.

export type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

/** What a call came back as: the service's answer, or why it did not run. */
export type Answer<T> =
  | { ok: true; status: number; body: T }
  | { ok: false; status?: number; body?: unknown; refusal?: string; message: string };

/** Refusals that mean the service is not set up for the agent yet. */
export const UNCONNECTED = new Set(["auth_missing", "credential_missing", "sign_in_required", "credential_expired", "credential_rejected", "unknown_service"]);

/** What any tool's direct call came back as: its answer, why it did not run, or that it waits on you. */
export type Called = { ok: true; status: number; out: Record<string, unknown> } | { ok: false; refusal?: string; message: string };

/** One direct call of a tool by its name, as the agent makes it (POST /tools/<name>, through
 *  the console's proxy). The server binds the host and attaches what the call needs, so an
 *  app never holds a token. Every app calls a tool through here. */
export async function tool(name: string, fields: object): Promise<Called> {
  const res = await fetch(`/api/agent/tools/${encodeURIComponent(name)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(fields),
  }).catch(() => null);
  if (!res) return { ok: false, message: "The agent's server didn't answer." };
  const out = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!out) return { ok: false, message: `The call failed (HTTP ${res.status}).` };
  if (typeof out.refusal === "string") return { ok: false, refusal: out.refusal, message: typeof out.message === "string" ? out.message : out.refusal };
  if (typeof out.pending === "string") return { ok: false, refusal: "pending", message: `${name} waits for your approval.` };
  if (res.status >= 400) return { ok: false, message: typeof out.detail === "string" ? out.detail : `The call failed (HTTP ${res.status}).` };
  return { ok: true, status: res.status, out };
}

export async function rest<T>(
  service: string,
  reason: string,
  method: Method,
  endpoint: string,
  part: { path?: Record<string, string>; query?: Record<string, string>; body?: object } = {},
): Promise<Answer<T>> {
  const called = await tool("rest", {
    reason,
    service,
    method,
    endpoint,
    path_params: part.path ?? {},
    query_params: part.query ?? {},
    ...(part.body ? { body: part.body } : {}),
  });
  if (!called.ok) return { ok: false, refusal: called.refusal, message: called.message };
  const out = called.out as { status?: number; body?: unknown; file?: { path: string } };
  const status = out.status ?? 0;
  if (status >= 400) {
    const said = (out.body as { message?: string } | null)?.message;
    return { ok: false, status, body: out.body, message: `${service} answered ${status}${said ? `: ${said}` : ""}` };
  }
  // A direct call comes back whole; only a binary or cut answer is still a file.
  if (out.body == null && out.file) return { ok: false, status, message: `${service} answered with a file (${out.file.path}), not data` };
  return { ok: true, status, body: out.body as T };
}
