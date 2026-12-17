// What a package's page needs to run the desktop's own app code inside its
// sandboxed window (os/apps/package-app.tsx). The page has an opaque origin and
// carries no sign-in, so it reaches nothing on the agent's server itself: its
// calls of the agent's tools (os/apps/rest.ts fetches /api/agent/tools/<name>)
// go to the window over postMessage as a `call`, and come back as an
// `answer` the window got by making the same request; the window answers only
// the tools that call a service (rest, grpc, graphql), on the package's own
// service. An address outside the app
// (Services, a chat, a github.com page) goes to the window as a `go`.
// The page says `ready` once it listens, and the window answers with its `mode`,
// light or dark, then again at each change.
// An `act` is the agent's click, typing or keys on this page, from the desktop: the
// page lands it on itself (atty/land.ts) and answers what it landed on. It lands without the
// page's focus, which stays with the user; the page answers `focus` when it needs that first.
import { receive, standIn, type Sent } from "@/atty/land";

type Mode = { kind: "mode"; mode: string };
type Answer = { kind: "answer"; id: number; status: number; body: string };

const TOOLS = "/api/agent/tools/";
const waiting = new Map<number, (res: Response) => void>();
let last = 0;

/** Ask the window to open an address: a desktop page, or a page on the web. */
export function openOutside(href: string): void {
  parent.postMessage({ kind: "go", href }, "*");
}

/** Route the page's tool calls through its window, then say the page is ready. */
export function bridged(): void {
  standIn();
  const own = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(TOOLS)) return own(input, init);
    last += 1;
    const id = last;
    const body = typeof init?.body === "string" ? init.body : null;
    parent.postMessage({ kind: "call", id, path: url, method: init?.method ?? "GET", body }, "*");
    return new Promise<Response>((resolve) => waiting.set(id, resolve));
  };
  window.addEventListener("message", (event: MessageEvent) => {
    if (event.source !== parent) return;
    const data = event.data as Partial<Answer> | Sent | Mode | null;
    if (data?.kind === "mode") {
      document.documentElement.dataset.mode = data.mode;
      return;
    }
    if (data?.kind === "act") {
      event.ports[0]?.postMessage(receive(data));
      return;
    }
    if (data?.kind !== "answer" || typeof data.id !== "number") return;
    const resolve = waiting.get(data.id);
    waiting.delete(data.id);
    resolve?.(new Response(data.body ?? "null", { status: data.status ?? 500, headers: { "content-type": "application/json" } }));
  });
  parent.postMessage({ kind: "ready" }, "*");
}
