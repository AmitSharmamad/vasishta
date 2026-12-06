"use client";

// A text file's view: markdown reads formatted (with its source a tab away),
// every other text opens in the read-only editor (CodeMirror) — highlighted by
// its name, JSON pretty-printed and foldable. Client-only — imported through
// next/dynamic with ssr:false.
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Prose } from "@/components/vasishta/markdown";
import type { Attachment } from "@/lib/chat-stream";
import { Segments } from "@/components/chat/request";
import { Failed, Loading } from "@/components/chat/viewer-status";

const CodeView = dynamic(() => import("./code-view").then((m) => m.CodeView), {
  ssr: false,
  loading: () => <Loading label="Loading editor…" />,
});

/** Text bytes rendered before the cut note — the editor virtualises its lines,
 *  so the cap is about memory, not the DOM. */
const TEXT_CAP = 2_000_000;

/** A text file: markdown reads formatted (with its source a tab away), every
 *  other text opens in the read-only editor — highlighted by its name, JSON
 *  pretty-printed and foldable. Fetched once, capped. Remounted per url. */
export function TextView({ url, file }: { url: string; file: Attachment }) {
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const markdown = /\.(md|markdown)$/i.test(file.name) || file.content_type.includes("markdown");
  const [source, setSource] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((body) => {
        if (!cancelled) setText(body);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [url]);
  if (failed) return <Failed label="Could not load this file — download it instead." />;
  if (text === null) return <Loading label="Loading text…" />;
  const cut = text.length > TEXT_CAP;
  const shown = cut ? text.slice(0, TEXT_CAP) : text;
  const note = cut ? (
    <p className="shrink-0 border-t border-border px-4 py-2 text-xs text-muted-foreground">
      Showing the first {(TEXT_CAP / 1024 / 1024).toFixed(0)} MB of {(text.length / 1024 / 1024).toFixed(1)} MB.
    </p>
  ) : null;
  if (markdown) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 border-b border-border px-3 py-2">
          <Segments
            value={source ? "source" : "preview"}
            onChange={(v) => setSource(v === "source")}
            options={[
              { value: "preview", label: "Preview" },
              { value: "source", label: "Source" },
            ]}
          />
        </div>
        {source ? (
          <CodeView text={shown} filename={file.name} contentType={file.content_type} />
        ) : (
          <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
            <Prose source={shown} />
          </div>
        )}
        {note}
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <CodeView text={shown} filename={file.name} contentType={file.content_type} />
      {note}
    </div>
  );
}
