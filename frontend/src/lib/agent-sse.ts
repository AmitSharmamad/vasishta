// The agent's streaming replies piped to the browser as they are, the chat's
// id on the X-Chat header kept, a refusal turned into a `{detail}`.
import "server-only";
import { agentBase, signedIn } from "@/lib/agent";

const SSE_HEADERS = {
  "content-type": "text/event-stream; charset=utf-8",
  "cache-control": "no-cache, no-transform",
  connection: "keep-alive",
  "x-accel-buffering": "no",
};

export function fail(status: number, detail: string): Response {
  return new Response(JSON.stringify({ detail }), { status, headers: { "content-type": "application/json" } });
}

/** POST the body to the agent's path and pipe its event stream back. */
export async function pipeTurn(path: string, body: unknown, signal: AbortSignal): Promise<Response> {
  let upstream: Response;
  try {
    upstream = await fetch(`${agentBase()}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(await signedIn()) },
      body: JSON.stringify(body),
      signal,
    });
  } catch {
    return fail(502, "cannot reach the agent — is it running?");
  }
  if (!upstream.ok || !upstream.body) {
    let detail = `the agent replied HTTP ${upstream.status}`;
    try {
      const payload = await upstream.json();
      if (typeof payload?.message === "string") detail = payload.message;
      else if (typeof payload?.detail === "string") detail = payload.detail;
    } catch {
      /* non-JSON upstream body */
    }
    return fail(upstream.status || 502, detail);
  }
  const chat = upstream.headers.get("x-chat");
  return new Response(upstream.body, { headers: chat ? { ...SSE_HEADERS, "x-chat": chat } : SSE_HEADERS });
}
