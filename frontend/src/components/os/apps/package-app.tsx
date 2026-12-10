"use client";

// An installed package's app in its window: the entry file the server serves
// under /apps/<name>/, in an iframe. The server sandboxes every file it serves
// there (Content-Security-Policy: sandbox allow-scripts), so the page runs with
// scripts and an opaque origin, none of ours, wherever it is opened: a process
// of its own. The files are behind sign-in like every route: the iframe's own
// request is ours and carries the cookie, while a request the sandboxed page
// made would not, so a package's page is one file with its script and style
// inside it (apps/build.ts). The window speaks to it over postMessage and nothing else: once
// the page says it is ready, the file it was opened on goes in as bytes, since
// the page can reach nothing on this server itself; a file opened later into
// the same window goes in the same way, the page kept running. The window also
// says whether it is light or dark, then and at each change, so the page matches it.
// Sound is allowed in it (`allow`), as in any window here, so a song the agent's click
// starts is heard.
//
// The page asks the window for two things (apps/bridge.ts). A `call` of the
// agent's tools, which the window makes for it and answers: only the tools that
// call a service (rest, grpc and graphql, whichever its service speaks), and only
// on the package's own service, the one it installed beside its app; anything
// else is refused, so a package's app reaches no other service of the user's.
// The page has no other way to its service: the browser keeps a sandboxed page
// from the machine's own addresses. And a `go` to an address: a desktop page opens in its window (Connect
// opens Services), a page on the web in a tab of its own.
import { useCallback, useEffect, useRef } from "react";
import { fileUrl } from "@/lib/files";
import { usePrefs } from "@/lib/prefs";
import { useOpenHref } from "../open";

/** The tools a package's page may call through its window: those that call a service. */
const SERVICE_TOOLS = ["rest", "grpc", "graphql"].map((name) => `/api/agent/tools/${name}`);

type Call = { kind: "call"; id: number; path: string; method: string; body: string | null };
type Answer = { status: number; body: string };

const refusal = (message: string): Answer => ({ status: 403, body: JSON.stringify({ refusal: "not_allowed", message }) });

/** A page's call, made for it when it is a service tool on the package's own service, else refused. */
async function answered(name: string, call: Call): Promise<Answer> {
  if (!SERVICE_TOOLS.includes(call.path) || call.method !== "POST" || !call.body) return refusal("a package's app calls only the rest, grpc and graphql tools");
  let service: unknown;
  try {
    service = (JSON.parse(call.body) as { service?: unknown }).service;
  } catch {
    return refusal("the call is not JSON");
  }
  if (service !== name) return refusal(`a package's app calls only its own service, ${name}`);
  const res = await fetch(call.path, { method: "POST", headers: { "content-type": "application/json" }, body: call.body }).catch(() => null);
  if (!res) return { status: 502, body: JSON.stringify({ message: "cannot reach the agent — is it running?" }) };
  return { status: res.status, body: await res.text() };
}

/** The file a package's window was opened on, as the address carries it. */
export type Opened = { path: string; name: string; content_type: string };

export function PackageApp({ name, entry, file }: { name: string; entry: string; file: Opened | null }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const go = useOpenHref();
  /** The page has said it is ready, so a file can go in at once. */
  const ready = useRef(false);
  const { theme } = usePrefs();
  /** Light or dark as the window is drawn: a look that is dark in both modes says dark. */
  const tellMode = useCallback(() => {
    const at = frame.current;
    if (!at) return;
    at.contentWindow?.postMessage({ kind: "mode", mode: getComputedStyle(at).colorScheme === "light" ? "light" : "dark" }, "*");
  }, []);
  const handIn = useCallback(async () => {
    const page = frame.current?.contentWindow;
    if (!page || !file) return;
    const res = await fetch(fileUrl({ staged_file: file.path, name: file.name, content_type: file.content_type, bytes: 0 }));
    if (!res.ok) return;
    const bytes = await res.arrayBuffer();
    // "*": the sandboxed page has an opaque origin, so no named origin would match it.
    page.postMessage({ kind: "open", name: file.name, type: file.content_type, bytes }, "*", [bytes]);
  }, [file]);
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      const page = frame.current.contentWindow;
      const data = event.data && typeof event.data === "object" ? (event.data as Record<string, unknown>) : null;
      if (data?.kind === "ready") {
        ready.current = true;
        tellMode();
        void handIn();
      } else if (data?.kind === "call" && typeof data.id === "number" && typeof data.path === "string") {
        const call = { kind: "call", id: data.id, path: data.path, method: typeof data.method === "string" ? data.method : "GET", body: typeof data.body === "string" ? data.body : null } satisfies Call;
        void answered(name, call).then((answer) => page?.postMessage({ kind: "answer", id: call.id, ...answer }, "*"));
      } else if (data?.kind === "go" && typeof data.href === "string") {
        const href = data.href;
        if (href.startsWith("/") && !href.startsWith("//")) go(href);
        else if (href.startsWith("https://")) window.open(href, "_blank", "noopener");
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [handIn, name, go, tellMode]);
  // Another file into a window whose page is already up.
  useEffect(() => {
    if (ready.current) void handIn();
  }, [handIn]);
  // The look changed: on the next frame, once the page around it wears it (lib/appearance.tsx).
  useEffect(() => {
    const next = requestAnimationFrame(() => ready.current && tellMode());
    return () => cancelAnimationFrame(next);
  }, [theme, tellMode]);
  return <iframe ref={frame} title={name} allow="autoplay *" src={`/api/agent/apps/${encodeURIComponent(name)}/${entry}`} className="h-full w-full border-0 bg-background" />;
}
