// A stand-in for the network: a test says what each path answers, and reads back what was asked.
export type Answer = Response | (() => Response | Promise<Response>);

export type Asked = { url: string; method: string; body: string | null };

const answers = new Map<string, Answer>();
export const asked: Asked[] = [];

/** Answers `method path` (or just `path`, for any method) with `answer` until the test ends. */
export function answer(route: string, answer: Answer) {
  answers.set(route, answer);
}

/** A JSON response, 200 unless `status` says otherwise. */
export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function pathOf(url: string): string {
  const parsed = new URL(url, "http://localhost:3000");
  return parsed.pathname + parsed.search;
}

function find(method: string, path: string): Answer | undefined {
  const bare = path.split("?")[0];
  return (
    answers.get(`${method} ${path}`) ??
    answers.get(path) ??
    answers.get(`${method} ${bare}`) ??
    answers.get(bare)
  );
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = input instanceof Request ? input.url : String(input);
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const body = typeof init?.body === "string" ? init.body : null;
  asked.push({ url, method, body });
  const found = find(method, pathOf(url));
  if (found === undefined) return json({ detail: `no answer for ${method} ${pathOf(url)}` }, 404);
  return typeof found === "function" ? found() : found.clone();
}

export function install() {
  globalThis.fetch = fakeFetch as typeof fetch;
}

export function reset() {
  answers.clear();
  asked.length = 0;
}
