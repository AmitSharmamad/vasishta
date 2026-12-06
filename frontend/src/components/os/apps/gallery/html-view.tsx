"use client";

// An HTML file's view: the page itself, live, in a sandboxed frame. The bytes
// are fetched as text and handed to the frame as its document, so the page
// runs its scripts on an opaque origin of its own — never this app's, never
// the user's cookie. Client-only — imported through next/dynamic with ssr:false.
import { useEffect, useState } from "react";
import { Failed, Loading } from "@/components/chat/viewer-status";

/** An HTML page the agent wrote, drawn live. Fetched once; remounted per url. */
export function HtmlView({ url, title }: { url: string; title: string }) {
  const [html, setHtml] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((body) => {
        if (!cancelled) setHtml(body);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [url]);
  if (failed) return <Failed label="Could not load this page — download it instead." />;
  if (html === null) return <Loading label="Loading page…" />;
  return (
    <iframe
      title={title}
      srcDoc={html}
      sandbox="allow-scripts allow-forms allow-popups allow-modals"
      referrerPolicy="no-referrer"
      className="min-h-0 w-full flex-1 border-0 bg-white"
    />
  );
}
