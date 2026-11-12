"use client";

// The hand-off's flying layer, mounted once in the shell: it takes flights
// from lib/hand-off.ts one at a time and flies a chip along a shallow arc
// between the chat and the rail icon (`[data-nav="<href>"]`) — out to the
// page, or in from it. On landing the icon bumps and (going out) keeps its
// dot until the page is visited. Reduced motion, or a rail that is off
// screen, skips the flight and leaves only the dot. White ink only: saffron
// is for what waits on the user, and a flight never asks anything.
import { useEffect, useRef, useState } from "react";
import { type Dest, type Flight, landed, nextFlight, onFlight } from "@/lib/hand-off";
import { Icons, type IconType } from "@/lib/icons";
import { cn } from "@/lib/utils";

const GLYPH: Record<Dest, IconType> = {
  "/memories": Icons.Memory,
  "/webhooks": Icons.Webhook,
  "/clock": Icons.Timer,
  "/services": Icons.Services,
};

const NOUN: Record<Dest, [string, string]> = {
  "/memories": ["memory", "memories"],
  "/webhooks": ["webhook", "webhooks"],
  "/clock": ["timer", "timers"],
  "/services": ["service", "services"],
};

function centre(el: Element): { x: number; y: number; visible: boolean } {
  const r = el.getBoundingClientRect();
  const visible = r.width > 0 && r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, visible };
}

function bump(el: Element) {
  el.classList.remove("nav-bump");
  void (el as HTMLElement).offsetWidth;
  el.classList.add("nav-bump");
}

export function HandOffLayer() {
  const [flight, setFlight] = useState<Flight | null>(null);
  const busy = useRef(false);
  const chip = useRef<HTMLDivElement>(null);

  // Take the next flight whenever one is asked for and none is in the air.
  useEffect(() => {
    const take = () => {
      if (busy.current) return;
      const next = nextFlight();
      if (!next) return;
      busy.current = true;
      setFlight(next);
    };
    const off = onFlight(take);
    take();
    return off;
  }, []);

  useEffect(() => {
    if (!flight) return;
    // The page's own icon when it is on screen, else the profile row, whose menu holds the Setup pages.
    const icon = document.querySelector(`[data-nav="${flight.dest}"]`) ?? document.querySelector('[data-nav="menu"]');
    const done = () => {
      if (icon) bump(icon);
      if (flight.direction === "out" && !flight.dissolve) landed(flight.dest);
      busy.current = false;
      setFlight(null);
      // The next one, a beat later.
      window.setTimeout(() => {
        const next = nextFlight();
        if (next) {
          busy.current = true;
          setFlight(next);
        }
      }, 90);
    };
    const el = chip.current;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!el || !icon || reduce || !flight.at.isConnected) return done();
    const rail = centre(icon);
    const chat = centre(flight.at);
    if (!rail.visible || !chat.visible) return done();

    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const out = flight.direction === "out";
    const a = out ? { x: chat.x - w / 2, y: chat.y - h / 2 } : { x: rail.x - 12, y: rail.y - h / 2 };
    const b = out ? { x: rail.x - 12, y: rail.y - h / 2 } : { x: chat.x - w / 2, y: chat.y - h / 2 };
    const lift = Math.min(120, Math.abs(b.x - a.x) * 0.3 + 40);
    const c = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - lift };
    const frames: Keyframe[] = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      const x = u * u * a.x + 2 * u * t * c.x + t * t * b.x;
      const y = u * u * a.y + 2 * u * t * c.y + t * t * b.y;
      const scale = out ? 1 - 0.45 * t * t : 0.55 + 0.45 * t;
      const opacity = flight.dissolve ? (t < 0.5 ? 1 : 1 - (t - 0.5) * 1.9) : out && t > 0.88 ? 1 - (t - 0.88) * 6 : 1;
      frames.push({ transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: Math.max(0, opacity), offset: t });
    }
    const run = el.animate(frames, { duration: out ? 900 : 780, easing: "cubic-bezier(.45,.05,.3,1)", fill: "forwards" });
    run.onfinish = done;
    return () => run.cancel();
  }, [flight]);

  if (!flight) return null;
  const Glyph = flight.dissolve ? (flight.dest === "/memories" ? Icons.Forget : Icons.ReminderOff) : GLYPH[flight.dest];
  const n = flight.count ?? 1;
  const label = n > 1 ? `${n} ${NOUN[flight.dest][1]}` : flight.label;
  return (
    <div
      ref={chip}
      aria-hidden
      className={cn(
        "pointer-events-none fixed top-0 left-0 z-[60] flex h-7 max-w-72 items-center gap-2 rounded-full border border-foreground/50 bg-card py-0 pr-3 pl-2 text-xs whitespace-nowrap text-foreground opacity-0 shadow-raised",
        n > 1 &&
          "shadow-[4px_4px_0_-1px_var(--card),4px_4px_0_0_rgb(255_255_255/0.18),8px_8px_0_-1px_var(--card),8px_8px_0_0_rgb(255_255_255/0.1)]",
      )}
    >
      <Glyph className="size-3.5 shrink-0" />
      <span className="truncate">{label}</span>
    </div>
  );
}
