// The fetch a desktop app calls its service with: the rest tool's call
// in, the rest tool's answer out, field for field (vasishta/world/protocols/rest,
// call.py and result.py). The answer comes as it came, for every status, so a 404
// is an answer and only a call that did not run is not. A long answer comes back
// whole: the server turns offloading to a file off for an app's call, and `file`
// is left for a binary or cut body.
import { tool, type Called } from "@/components/os/apps/rest";

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
type Scalar = string | number | boolean;

export type RestCall = {
  /** Why the call is made, in plain words, as the agent says it on every call. */
  reason: string;
  service: string;
  method: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS";
  /** The path as the service's document writes it, `/memos/{memo}`: its values go in path_params. */
  endpoint: string;
  path_params?: Record<string, Scalar>;
  query_params?: Record<string, Scalar | Scalar[]>;
  body?: { [key: string]: Json } | Json[];
  headers?: Record<string, string>;
};

export type RestResponse<T> = {
  status: number;
  reason: string;
  url: string;
  elapsed_ms: number;
  headers: Record<string, string>;
  body: T;
  file: { path: string; content_type: string; bytes: number; name: string | null } | null;
  ended: "closed" | "deadline" | "cap" | "dropped";
};

/** One call of a service: its answer, or why the call did not run. */
export async function fetch<T>(call: RestCall): Promise<{ ok: true; out: RestResponse<T> } | Extract<Called, { ok: false }>> {
  const called = await tool("rest", call);
  return called.ok ? { ok: true, out: called.out as RestResponse<T> } : called;
}
