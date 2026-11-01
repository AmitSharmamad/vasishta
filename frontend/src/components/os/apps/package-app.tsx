"use client";

// An installed package's app in its window: the entry file the server serves
// under /apps/<name>/, in an iframe. The server sandboxes every file it serves
// there (Content-Security-Policy: sandbox allow-scripts), so the page runs with
// scripts and an opaque origin, none of ours, wherever it is opened: a process
// of its own. The window speaks to it over postMessage and nothing else: once
// the page says it is ready, the file it was opened on goes in as bytes, since
// the page can reach nothing on this server itself; a file opened later into
// the same window goes in the same way, the page kept running.
import { useCallback, useEffect, useRef } from "react";
import { fileUrl } from "@/lib/files";

/** The file a package's window was opened on, as the address carries it. */
export type Opened = { path: string; name: string; content_type: string };

export function PackageApp({ name, entry, file }: { name: string; entry: string; file: Opened | null }) {
  const frame = useRef<HTMLIFrameElement>(null);
  /** The page has said it is ready, so a file can go in at once. */
  const ready = useRef(false);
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
      const kind = event.data && typeof event.data === "object" ? (event.data as { kind?: unknown }).kind : null;
      if (kind !== "ready") return;
      ready.current = true;
      void handIn();
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [handIn]);
  // Another file into a window whose page is already up.
  useEffect(() => {
    if (ready.current) void handIn();
  }, [handIn]);
  return <iframe ref={frame} title={name} src={`/api/agent/apps/${encodeURIComponent(name)}/${entry}`} className="h-full w-full border-0 bg-white" />;
}
