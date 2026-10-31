"use client";

// Every embedded player's iframe, drawn once at the shell and never remounted.
// Docked, a frame sits fixed over its host's box in the transcript, clipped to
// the host's scroll container so it never covers the chat's header or
// composer, and hidden (still playing) once the host scrolls out of view.
// Popped out, the same node sits in a floating card — top-right under the
// page header, dragged anywhere by its title bar — with restore (while the
// host is still on the page) and close. The header and the frame are keyed
// siblings, so switching modes re-styles the wrapper and leaves the iframe
// node where it is.
import { useRef } from "react";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { closeFrame, dock, dropAt, useFrames, type Box, type Frame } from "@/lib/floating";
import { cn } from "@/lib/utils";

const CARD_WIDTH = 320;

/** The clip-path that keeps a docked frame inside its scroll container; null
 *  when nothing of it is visible. */
function inset(box: Box, clip: Box): string | null {
  const top = Math.max(0, clip.top - box.top);
  const left = Math.max(0, clip.left - box.left);
  const bottom = Math.max(0, box.top + box.height - (clip.top + clip.height));
  const right = Math.max(0, box.left + box.width - (clip.left + clip.width));
  if (top + bottom >= box.height || left + right >= box.width) return null;
  return `inset(${top}px ${right}px ${bottom}px ${left}px)`;
}

function FrameView({ frame }: { frame: Frame }) {
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const floating = frame.mode === "floating";
  const clip = frame.box && frame.clip ? inset(frame.box, frame.clip) : null;
  const hidden = !floating && (!frame.box || clip === null);
  const style: React.CSSProperties = floating
    ? frame.spot
      ? { left: frame.spot.x, top: frame.spot.y, width: CARD_WIDTH }
      : { width: CARD_WIDTH }
    : hidden
      ? { left: 0, top: 0, width: 0, height: 0, visibility: "hidden" }
      : { left: frame.box!.left, top: frame.box!.top, width: frame.box!.width, height: frame.box!.height, clipPath: clip ?? undefined };
  return (
    <div
      ref={card}
      role={floating ? "region" : undefined}
      aria-label={floating ? `Playing ${frame.title}` : undefined}
      style={style}
      className={cn(
        "fixed",
        floating
          ? cn("z-50 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-border bg-background shadow-raised", !frame.spot && "top-20 right-4")
          : "z-10",
      )}
    >
      {floating ? (
        <header
          key="bar"
          className="flex cursor-grab touch-none items-center gap-2 border-b border-border px-3 py-1 select-none active:cursor-grabbing"
          onPointerDown={(e) => {
            if (!card.current || (e.target as HTMLElement).closest("button, a")) return;
            const rect = card.current.getBoundingClientRect();
            grab.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!grab.current || !card.current) return;
            const { width, height } = card.current.getBoundingClientRect();
            dropAt(frame.key, {
              x: Math.min(Math.max(0, e.clientX - grab.current.dx), window.innerWidth - width),
              y: Math.min(Math.max(0, e.clientY - grab.current.dy), window.innerHeight - height),
            });
          }}
          onPointerUp={() => {
            grab.current = null;
          }}
          onPointerCancel={() => {
            grab.current = null;
          }}
        >
          <p className="min-w-0 flex-1 truncate text-sm text-foreground" title={frame.title}>
            {frame.title}
          </p>
          {frame.hosted ? (
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Back into the answer" title="Back into the answer" onClick={() => dock(frame.key)}>
              <Icons.OpenPanel className="size-4" aria-hidden />
            </Button>
          ) : null}
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Close player" title="Close player" onClick={() => closeFrame(frame.key)}>
            <Icons.Close className="size-4" aria-hidden />
          </Button>
        </header>
      ) : null}
      <div
        key="frame"
        className={cn("w-full", frame.height === undefined && floating && "aspect-video", !floating && "h-full")}
        style={frame.height !== undefined && floating ? { height: frame.height } : undefined}
      >
        <iframe
          src={frame.src}
          title={frame.title}
          className="h-full w-full"
          allow={frame.allow}
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    </div>
  );
}

export function FloatingLayer() {
  const frames = useFrames();
  if (frames.size === 0) return null;
  return (
    <>
      {[...frames.values()].map((frame) => (
        <FrameView key={frame.key} frame={frame} />
      ))}
    </>
  );
}
