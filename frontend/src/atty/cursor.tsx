"use client";

// The agent's own pointer, drawn over every window: Vasishta's mark with its name, a
// ring where it clicked and a line from where it came, the keys it pressed, and its
// last acts in a row at the foot. It draws what act.ts did and knows no app. The
// agent never waits for it: a mark outlasts the act that made it, so a fast agent
// still leaves something to read. A tiny external store read through
// useSyncExternalStore, like lib/pauses.ts.
import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Kbd } from "@/components/ui/kbd";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import type { Act, Landed } from "./land";
import { useActs } from "./listen";

/** One act as it is shown: where the pointer was and is, and its words or its keys. */
type Shown = { n: number; kind: Act["kind"]; from: { x: number; y: number }; x: number; y: number; words: string; keys: string[] };

/** The acts kept in the row: what a glance takes in. */
const KEPT = 6;
/** Enough of a typed text to know it by. */
const WORDS_CHARS = 40;
/** The pointer leaves once the agent has been still this long: longer than a model thinks between two acts. */
const STILL_MS = 30_000;
/** The room the pointer's name needs to its right; nearer the edge it hangs to the left. */
const NAME_PX = 144;

const VERB = { move: "Look", click: "Click", double_click: "Double click", right_click: "Right click", scroll: "Scroll", type: "Type", key: "" };
const CLICKS = new Set<Act["kind"]>(["click", "double_click", "right_click"]);
export const CAP: Record<string, string> = { Meta: "⌘", Control: "Ctrl", Escape: "Esc", " ": "Space", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→" };

const NONE: Shown[] = [];
const listeners = new Set<() => void>();
let acts: Shown[] = NONE;
let count = 0;
let still: ReturnType<typeof setTimeout> | undefined;

function set(next: Shown[]) {
  acts = next;
  for (const listener of listeners) listener();
}

/** What a text is shown as: a password only as dots. */
const typed = (text: string, secret: boolean) => (secret ? "••••••" : text.length > WORDS_CHARS ? `${text.slice(0, WORDS_CHARS)}…` : text);

/** Show one act: where it landed, or for a click nothing took, where it pointed. */
export function show(act: Act, landed: Landed | null) {
  const was = acts.at(-1);
  const at = landed ?? ("x" in act ? act : was);
  if (!at) return;
  count += 1;
  const words = act.kind === "type" ? typed(act.text, landed?.secret ?? true) : "x" in act ? typed(landed?.name ?? "", false) : "";
  const keys = act.kind === "key" ? (landed?.secret && act.keys.at(-1)?.length === 1 ? ["•"] : act.keys) : [];
  set([...acts, { n: count, kind: act.kind, from: was ?? at, x: at.x, y: at.y, words, keys }].slice(-KEPT));
  clearTimeout(still);
  still = setTimeout(() => set(NONE), STILL_MS);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const Keys = ({ keys, className }: { keys: string[]; className?: string }) => keys.map((key) => <Kbd key={key} className={className}>{CAP[key] ?? key}</Kbd>);

export function Cursor() {
  useActs();
  const shown = useSyncExternalStore(subscribe, () => acts, () => NONE);
  const last = shown.at(-1);
  if (!last) return null;
  const left = last.x > window.innerWidth - NAME_PX;
  // On the body, above its menus and dialogs, which the agent works too.
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[60] overflow-hidden">
      <svg aria-hidden className="absolute inset-0 size-full fill-none stroke-primary">
        {shown.map((one) =>
          CLICKS.has(one.kind) ? (
            <g key={one.n} className="spent">
              <line x1={one.from.x} y1={one.from.y} x2={one.x} y2={one.y} strokeWidth="2" strokeDasharray="2 8" strokeLinecap="round" />
              <circle cx={one.x} cy={one.y} r="12" strokeWidth="3" />
              <circle cx={one.x} cy={one.y} r="24" strokeWidth="2" />
            </g>
          ) : null,
        )}
      </svg>
      <div aria-hidden className="absolute top-0 left-0" style={{ transform: `translate(${last.x}px, ${last.y}px)` }}>
        <svg viewBox="0 0 24 24" className="size-6 fill-(--agent) stroke-white" strokeWidth="1.5" strokeLinejoin="round">
          <path d="M1 1l15 11.5-7 .8L5.500 20z" />
        </svg>
        <div className={cn("absolute top-5 flex flex-col gap-2", left ? "right-0 items-end" : "left-4 items-start")}>
          <span className="flex items-center gap-2 rounded-full bg-(--agent) py-1 pr-3 pl-1 text-xs font-semibold text-(--agent-ink) shadow-raised">
            <span className="grid size-5 place-items-center rounded-full bg-(--agent-ink) text-(--agent)">
              <Icons.Rings className="size-3.5" />
            </span>
            vasishta
          </span>
          {last.keys.length ? (
            <span key={last.n} className="spent flex gap-1">
              <Keys keys={last.keys} className="h-6 bg-foreground px-2 text-background shadow-raised" />
            </span>
          ) : null}
        </div>
      </div>
      <ol aria-label="What Vasishta just did" className="absolute inset-x-4 bottom-14 flex justify-start gap-2 overflow-hidden max-md:bottom-16">
        {shown.map((one) => (
          <li key={one.n} className="flex h-8 min-w-0 items-center gap-2 rounded-md bg-popover px-2 text-xs text-muted-foreground shadow-raised last:shrink-0">
            {VERB[one.kind]}
            {one.words ? <span className="truncate font-medium text-popover-foreground">{one.words}</span> : null}
            <Keys keys={one.keys} className="bg-secondary text-secondary-foreground" />
          </li>
        ))}
      </ol>
    </div>,
    document.body,
  );
}
