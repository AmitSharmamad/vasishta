"use client";

// The motion atoms a component reaches for, so a running state reads the same
// on every surface. The keyframes and timings are motion.css; this is the
// small set that needs markup or a clock. Classes with no markup of their own
// (rise, swap-in, settle, unfold, draw, shimmer-text, gate-arrive, busy-line,
// packet) are used by name.
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Something is in flight — a turn, a call, a viewer loading. The braille
 *  spinner in a glyph-sized box, in the ink of the text around it. With
 *  `label` it is announced ("Running"); without, it is decoration beside words
 *  that already say so. */
export function Working({ className, label }: { className?: string; label?: string }) {
  return (
    <span
      className={cn("working inline-grid size-3.5 shrink-0 place-items-center leading-none", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}

/** --motion-3: how long a count takes to reach its number. */
const COUNT_MS = 320;

function stillMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** A number that changed: it steps from where it was to where it is over
 *  320ms, eased like the rest. Mounted, it shows its value at once — unless
 *  `from` says it was just counted live (memories applied: from 0), when it
 *  counts up from there. Reduced motion shows the number, still. */
export function Count({
  value,
  from,
  format = String,
}: {
  value: number;
  /** Count up from here on mount (a number that arrived live). */
  from?: number;
  format?: (n: number) => string;
}) {
  const [shown, setShown] = useState(from ?? value);
  const at = useRef(from ?? value);

  useEffect(() => {
    const start = at.current;
    if (start === value) return;
    if (stillMotion()) {
      at.current = value;
      const frame = requestAnimationFrame(() => setShown(value));
      return () => cancelAnimationFrame(frame);
    }
    const began = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / COUNT_MS);
      // --motion-ease, near enough: fast out, soft landing.
      const eased = 1 - Math.pow(1 - t, 3);
      const next = t === 1 ? value : start + (value - start) * eased;
      at.current = next;
      setShown(Number.isInteger(start) && Number.isInteger(value) ? Math.round(next) : next);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <span className="tabular-nums">{format(shown)}</span>;
}
