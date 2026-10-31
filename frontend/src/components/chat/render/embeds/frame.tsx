"use client";

// What every embed shares: the host that claims a provider's frame, and the
// plain-link fallback. Each provider file (youtube.tsx, vimeo.tsx, …) reads
// its own link shapes and builds the frame's source from a fixed template
// around the id it read, so a link never becomes an iframe source and no
// other frame can be opened. A link that does not parse draws as a plain
// anchor, never as a frame.
//
// The iframe itself is not rendered here: an answer's host claims a frame in
// lib/floating.ts and reports its box, and the shell's FloatingLayer draws
// the iframe fixed over that box — so popping the player out, scrolling it
// away, or leaving the chat never remounts (and so never restarts) it. What
// the answer holds is the caption row with the pop-out control and the box
// the frame sits over.
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { claimFrame, dock, placeFrame, popOut, releaseFrame, useFrames, type Box } from "@/lib/floating";

/** A link's host, lowercased, without `www.`. */
export function host(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, "");
}

/** A web link as a URL — a bare host gets https — or null. */
export function webUrl(raw: string): URL | null {
  const text = raw.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  return url.protocol === "https:" || url.protocol === "http:" ? url : null;
}

/** The link as the model gave it, when it is at least a web address. */
export function Unplayable({ url, label }: { url: string; label: string }) {
  const web = /^https?:\/\//i.test(url.trim());
  return (
    <p className="text-sm text-muted-foreground">
      {label}{" "}
      {web ? (
        <a href={url.trim()} target="_blank" rel="noopener noreferrer" className="break-all text-foreground underline decoration-border underline-offset-2 hover:decoration-foreground">
          {url.trim()}
        </a>
      ) : (
        <span className="font-mono text-xs break-all">{url}</span>
      )}
    </p>
  );
}

const boxOf = (el: Element): Box => {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
};

/** The nearest ancestor that scrolls — what a docked frame is clipped to. */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const overflow = getComputedStyle(p).overflowY;
    if (overflow === "auto" || overflow === "scroll") return p;
  }
  return null;
}

/**
 * One provider frame. `height` makes it a fixed-height card (Spotify's
 * embed); without it the frame keeps 16:9 inside a bordered box.
 */
export function Frame({ src, title, allow, height, caption }: { src: string; title: string; allow: string; height?: number; caption?: ReactNode }) {
  const key = src;
  const box = useRef<HTMLDivElement>(null);
  const frame = useFrames().get(key);
  const floating = frame?.mode === "floating";
  // Claim the frame for as long as this host is on the page.
  useLayoutEffect(() => {
    claimFrame(key, { src: key, title, allow, height });
    return () => releaseFrame(key);
  }, [key, title, allow, height]);
  // Keep the layer told where the box is: on layout, on any scroll (captured
  // at the window, so the transcript's own scrolling counts) and on resize.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const scroller = scrollParent(el);
    const viewport = (): Box => ({ left: 0, top: 0, width: window.innerWidth, height: window.innerHeight });
    let pending = 0;
    const measure = () => {
      if (pending) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        placeFrame(key, boxOf(el), scroller ? boxOf(scroller) : viewport());
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (scroller) observer.observe(scroller);
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      if (pending) cancelAnimationFrame(pending);
      observer.disconnect();
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [key]);
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="flex min-h-6 items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{caption}</span>
        {floating ? null : (
          <Button type="button" variant="ghost" size="icon-xs" aria-label="Pop the player out" title="Pop the player out" className="text-muted-foreground" onClick={() => popOut(key)}>
            <Icons.PictureInPicture />
          </Button>
        )}
      </figcaption>
      <div
        ref={box}
        className={height ? "overflow-hidden rounded-lg bg-inset" : "aspect-video overflow-hidden rounded-lg border border-border bg-inset"}
        style={height ? { height } : undefined}
      >
        {floating ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center text-sm text-muted-foreground">
            <span>Playing in the floating player</span>
            <Button type="button" variant="outline" size="sm" onClick={() => dock(key)}>
              Bring it back
            </Button>
          </div>
        ) : null}
      </div>
    </figure>
  );
}
