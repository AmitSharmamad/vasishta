"use client";

// The rail a work fold's steps hang on: each tool call numbered within its
// fold, a node on the line, its time as a bar on the fold's own clock. The
// fold (work.tsx) provides the numbers and the clock; a step (steps.tsx) and
// a thought (message.tsx) read them. Outside a fold — the styleguide, a lone
// row — there is no context and the row draws without a number or a bar.
//
// The geometry, in one place so the line runs through every node's centre:
//   number 14px · 10px · node 22px · 10px · sentence   (node centre at 35px)
//   a card hangs at 56px — under its own sentence
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Citation, PointerChip, usePointers } from "./pointers";
import { hashOf } from "@/lib/chat-stream";
import type { Link } from "@/lib/agent-stream";

export type WorkClock = {
  /** A result's hash → the number of the step that made it. */
  numbers: Map<string, number>;
  /** Each tool entry → its number — a running step has no hash yet. */
  order: Map<object, number>;
  /** The fold's clock: its first start and its end (now, while live). */
  span: { start: number; end: number } | null;
  /** Draw the time bars — only when there is time worth seeing: three
   *  timed calls, one of them over a second. */
  bars: boolean;
  /** Each step's links to earlier steps of this fold that its call shows on
   *  its own: the same call again after it failed (a retry), or a file another
   *  step returned (a staged file). */
  links: Map<object, StepLink[]>;
  /** The step the pointer rests on: the steps it came from and led to light up. */
  hovered: object | null;
  hover: (entry: object | null) => void;
  /** The step the fold's mini tree points at: it lights itself in the list. */
  picked?: object | null;
};

export type StepLink = { kind: "retry" | "file"; n: number; from: object };

const WorkContext = createContext<WorkClock | null>(null);

export function WorkProvider({
  value,
  children,
}: {
  value: WorkClock;
  children: ReactNode;
}) {
  return <WorkContext.Provider value={value}>{children}</WorkContext.Provider>;
}

export function useWork(): WorkClock | null {
  return useContext(WorkContext);
}

/** Now, ticking while `active` — the live end of a fold's clock. */
export function useNow(active: boolean): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 200);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [active]);
  return active ? now : null;
}

/** The step's number, right-aligned in its 14px column. */
export function StepNumber({ n }: { n: number | null }) {
  return (
    <span className="w-3.5 shrink-0 text-right text-xs text-line tabular-nums">
      {n ?? ""}
    </span>
  );
}

/** The node on the line: the tool's glyph in a circle, an arc of ink
 *  orbiting it while it runs, red when it failed. */
export function Node({
  state,
  tone,
  children,
}: {
  state: "idle" | "running" | "failed";
  /** "you": the user's step — the saffron ring. */
  tone?: "you";
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "relative z-10 grid size-5.5 shrink-0 place-items-center rounded-full border bg-background",
        tone === "you"
          ? "border-foreground"
          : state === "failed"
              ? "border-danger/50"
              : "border-border",
      )}
    >
      {state === "running" ? <span className="orbit" aria-hidden /> : null}
      {children}
    </span>
  );
}

/** When a step ran, on the fold's clock: a 110px track, the step's slice of it. */
export function TimeBar({
  startedAt,
  endedAt,
  tone = "dim",
}: {
  startedAt?: number;
  endedAt?: number;
  tone?: "dim" | "live" | "danger";
}) {
  const work = useWork();
  const span = work?.span;
  if (!work?.bars) return null;
  if (!span || startedAt === undefined || span.end <= span.start)
    return <span className="w-27.5 shrink-0 max-md:hidden" />;
  const total = span.end - span.start;
  const end = endedAt ?? span.end;
  const left = Math.min(
    100,
    Math.max(0, ((startedAt - span.start) / total) * 100),
  );
  const width = Math.max(
    1.2,
    Math.min(100 - left, ((end - startedAt) / total) * 100),
  );
  return (
    <span
      className="relative h-1 w-27.5 shrink-0 rounded-full bg-wash max-md:hidden"
      aria-hidden
    >
      <span
        className={cn(
          "absolute inset-y-0 rounded-full transition-[width] duration-200",
          tone === "live"
            ? "bg-foreground"
            : tone === "danger"
              ? "bg-danger"
              : "bg-dim",
        )}
        style={{ left: `${left}%`, width: `${width}%` }}
      />
    </span>
  );
}

/** A pointer another step made, as that step's number — "from ②" — that
 *  jumps to the step; for anything else cited, the pointer. Resting on either
 *  opens the cited thing inline, with the judge's answers for it. */
export function FromStep({
  pointer,
  links,
}: {
  pointer: string;
  links?: Link[];
}) {
  const work = useWork();
  const { jump } = usePointers();
  const hash = hashOf(pointer);
  const n = work?.numbers.get(hash);
  if (n === undefined)
    return (
      <Citation pointer={pointer} links={links}>
        <PointerChip pointer={pointer} />
      </Citation>
    );
  return (
    <Citation pointer={pointer} links={links}>
      <Button
        variant="ghost"
        size="xs"
        title={`#${hash}`}
        aria-label={`Step ${n}`}
        onClick={(event) => {
          event.stopPropagation();
          jump(hash);
        }}
        className="h-5 min-w-5 rounded-full bg-wash px-1.5 text-xs leading-none font-semibold text-foreground tabular-nums hover:bg-wash hover:text-foreground"
      >
        {n}
      </Button>
    </Citation>
  );
}

/** The time-bar column's width on a row that has no bar of its own (a
 *  thought), so the time column still lines up — nothing when bars are off. */
export function BarSlot() {
  const work = useWork();
  return work?.bars ? (
    <span className="w-27.5 shrink-0 max-md:hidden" aria-hidden />
  ) : null;
}
