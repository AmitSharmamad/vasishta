"use client";

// A file of pages, as Documents and Slides show it: every page one under
// another, drawn by @silurus/ooxml in the browser (its own wasm, no other
// host), the text selectable and the links live, and one small bar for the
// page and the zoom. Read-only. Remounted per URL by its host, so a new
// version is a fresh read.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Failed, Loading } from "@/components/chat/viewer-status";
import { Icons } from "@/lib/icons";

/** What this view asks of the library's viewer, a document's or a deck's. */
type Viewer = {
  load(url: string): Promise<void>;
  zoomIn(): void;
  zoomOut(): void;
  destroy(): void;
};

/** A viewer in its box, the zoom it opens at and returns to, and how it goes to a page; `onPage` hears
 *  the page in view and how many there are. */
export type Open = (box: HTMLElement, onPage: (index: number, total: number) => void) => { viewer: Viewer; fit: () => void; goTo: (index: number) => void };

export function Pages({ url, open, what, page }: { url: string; open: Open; what: string; page: string }) {
  const box = useRef<HTMLDivElement>(null);
  const opened = useRef<ReturnType<Open> | null>(null);
  const [state, setState] = useState<"loading" | "shown" | "failed">("loading");
  const [at, setAt] = useState({ index: 0, total: 0 });
  useEffect(() => {
    let cancelled = false;
    const made = open(box.current!, (index, total) => setAt({ index, total }));
    opened.current = made;
    // Fitted once it is read, and again whenever the window changes size.
    const sized = new ResizeObserver(() => made.fit());
    made.viewer.load(url).then(
      () => {
        if (cancelled) return;
        sized.observe(box.current!);
        setState("shown");
      },
      () => !cancelled && setState("failed"),
    );
    return () => {
      cancelled = true;
      sized.disconnect();
      made.viewer.destroy();
    };
  }, [url, open]);
  return (
    <div className="relative min-h-0 flex-1 bg-wash">
      <div ref={box} className="absolute inset-0" />
      {state === "shown" ? (
        <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-md border border-border bg-popover p-1 shadow-raised">
          <Button variant="ghost" size="icon-xs" disabled={at.index === 0} onClick={() => opened.current?.goTo(at.index - 1)} aria-label={`Previous ${page}`}>
            <Icons.ChevronLeft />
          </Button>
          <span className="px-1 text-xs text-muted-foreground tabular-nums" aria-live="polite">
            {at.index + 1} / {at.total}
          </span>
          <Button variant="ghost" size="icon-xs" disabled={at.index + 1 >= at.total} onClick={() => opened.current?.goTo(at.index + 1)} aria-label={`Next ${page}`}>
            <Icons.ChevronRight />
          </Button>
          <Button variant="ghost" size="icon-xs" onClick={() => opened.current?.viewer.zoomOut()} aria-label="Zoom out">
            <Icons.ZoomOut />
          </Button>
          <Button variant="ghost" size="icon-xs" onClick={() => opened.current?.fit()} aria-label="Reset zoom">
            <Icons.Replay />
          </Button>
          <Button variant="ghost" size="icon-xs" onClick={() => opened.current?.viewer.zoomIn()} aria-label="Zoom in">
            <Icons.ZoomIn />
          </Button>
        </div>
      ) : (
        <div className="absolute inset-0 bg-background">
          {state === "failed" ? <Failed label={`Could not read this ${what}. Download it instead.`} /> : <Loading label={`Loading ${what}…`} />}
        </div>
      )}
    </div>
  );
}
