"use client";

// A timestamp the viewer reads in their OWN timezone. Server-render (and the
// first client paint) show the tz-stable UTC form so hydration matches; once
// on the client we render local time. The client/server split rides
// useSyncExternalStore (as <Shell/> does) so there's no setState-in-effect and
// no hydration mismatch. epoch seconds in, a <time> out. `relative` renders
// "3 h ago" / "in 2 d" with the absolute stamp in the title; past a week it
// falls back to the date.
import { useSyncExternalStore } from "react";

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

function utc(seconds: number): string {
  const iso = new Date(seconds * 1000).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

function localDate(seconds: number): string {
  const d = new Date(seconds * 1000);
  return `${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function localStamp(seconds: number): string {
  const d = new Date(seconds * 1000);
  return `${localDate(seconds)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "just now", "5 min ago", "in 3 h", "2 d ago"; older than a week → the date. */
function relativeStamp(seconds: number, now: number): string {
  const diff = seconds - now;
  const abs = Math.abs(diff);
  const say = (n: number, unit: string) => (diff < 0 ? `${n} ${unit} ago` : `in ${n} ${unit}`);
  if (abs < 45) return diff < 0 ? "just now" : "in a moment";
  if (abs < 3600) return say(Math.round(abs / 60), "min");
  if (abs < 86400) return say(Math.round(abs / 3600), "h");
  if (abs < 7 * 86400) return say(Math.round(abs / 86400), "d");
  return localDate(seconds);
}

const subscribe = () => () => {};
/** false during SSR and the first client paint, true thereafter. */
function useIsClient(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
/** The current minute (epoch seconds, minute-quantised so the snapshot is
 *  stable within a render); 0 on the server. */
function useNowMinute(): number {
  return useSyncExternalStore(
    subscribe,
    () => Math.floor(Date.now() / 60000) * 60,
    () => 0,
  );
}

export function LocalTime({
  seconds,
  relative = false,
  className,
}: {
  seconds: number;
  /** Show the distance from now; the absolute local stamp rides the title. */
  relative?: boolean;
  className?: string;
}) {
  const client = useIsClient();
  const now = useNowMinute();
  if (!client) {
    return (
      <time suppressHydrationWarning className={className}>
        {utc(seconds)}
      </time>
    );
  }
  return (
    <time
      suppressHydrationWarning
      className={className}
      title={relative ? localStamp(seconds) : undefined}
    >
      {relative ? relativeStamp(seconds, now) : localStamp(seconds)}
    </time>
  );
}
