"use client";

// What a new chat opens on. On the left a centred start: the name, the model
// and the standing prompt, the composer, then ideas, each one a prompt that
// works today. A ready idea sends at once; one that needs a detail from you
// (a file, a repo) lands in the box with the cursor at its end. On the right,
// from lg up, the stage as it will be: a slow reel of the things the agent
// makes (a player, a route, a chart, a live listener), each with the prompt
// that makes it and Try this. The examples are drawn, not fetched: they show
// what the stage holds, never a result the agent produced.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Icons } from "@/lib/icons";
import { Mark } from "@/lib/marks";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BarGraph } from "./render/graphs";
import { StandingPromptDialog } from "./standing-prompt";

export type Idea = {
  id: string;
  glyph: ReactNode;
  /** The prompt, as it is sent. */
  text: string;
  /** What it shows off, under the prompt. */
  hint: string;
  /** Needs a detail from you: the box is filled with this instead of sending. */
  fill?: string;
};

export const IDEAS: Idea[] = [
  { id: "watch", glyph: <Mark slug="google-youtube" />, text: "Play some lo-fi beats from YouTube", hint: "Plays beside the chat while you keep talking" },
  { id: "route", glyph: <Icons.Map aria-hidden />, text: "Show the route from Amsterdam Centraal to Schiphol", hint: "Maps, Docs and Sheets open on the stage" },
  { id: "chart", glyph: <Icons.Chart aria-hidden />, text: "Chart revenue by month from a CSV", hint: "Attach the file, then send", fill: "Chart revenue by month from this CSV" },
  { id: "listen", glyph: <Icons.Webhook aria-hidden />, text: "Ping me whenever a pull request opens on my repo", hint: "Name the repo; it keeps watching after you leave", fill: "Ping me whenever a pull request opens on " },
  { id: "timer", glyph: <Icons.Timer aria-hidden />, text: "Every weekday at 9, send me the top Hacker News story", hint: "Timers that wake it up" },
];

const byId = (id: string) => IDEAS.find((i) => i.id === id)!;

/** What the empty box rolls through on a new chat: its own name, then the ideas. */
export const HINTS = ["Message Vasishta", ...IDEAS.map((i) => i.text)];

const ASK = "What should we do?";

/** The part of the day, read on the client only (the server cannot know the
 *  reader's clock), so the first paint says just the question. */
const never = () => () => {};
function useDayPart(): string | null {
  return useSyncExternalStore(
    never,
    () => {
      const h = new Date().getHours();
      return h < 5 ? "evening" : h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
    },
    () => null,
  );
}

export function NewChatStart({
  prompt,
  composer,
  onPick,
}: {
  prompt: string | null;
  /** The console's composer, placed under the greeting. */
  composer: ReactNode;
  onPick: (idea: Idea) => void;
}) {
  const [open, setOpen] = useState(false);
  const part = useDayPart();
  const hello = (part ? `Good ${part}. ${ASK}` : ASK).split(" ");
  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
      <div className="m-auto w-full max-w-2xl px-4 py-10 sm:px-8">
        <h2 key={part ?? "ask"} className="text-2xl font-semibold text-foreground" aria-label={hello.join(" ")}>
          {hello.map((word, i) => (
            <span key={i} aria-hidden>
              <span className="word-in" style={{ animationDelay: `${i * 70}ms` }}>
                {word}
              </span>{" "}
            </span>
          ))}
        </h2>
        <p className="rise mt-2 text-ui text-muted-foreground [animation-delay:320ms]">
          Ask in plain words. What I make opens on the stage and stays there while we talk.
        </p>
        <p className="rise mt-1 text-xs text-muted-foreground [animation-delay:360ms]">
          {prompt ? (
            <>
              <Button variant="link" size="sm" onClick={() => setOpen(true)} className="h-auto p-0 text-xs text-muted-foreground hover:text-foreground">
                Standing prompt
              </Button>
              <StandingPromptDialog prompt={prompt} open={open} onOpenChange={setOpen} />
            </>
          ) : null}
        </p>
        <div className="rise mt-6 [animation-delay:400ms] [&>form]:max-w-none [&>form]:pb-0">{composer}</div>
        <ul aria-label="Ideas" className="mt-6 grid gap-0.5">
          {IDEAS.map((idea, i) => (
            <li key={idea.id} className="rise" style={{ animationDelay: `${480 + i * 50}ms` }}>
              <IdeaRow idea={idea} onPick={onPick} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function IdeaRow({ idea, onPick }: { idea: Idea; onPick: (idea: Idea) => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={() => onPick(idea)}
      className="group/idea h-auto w-full justify-start gap-3 rounded-lg px-3 py-2.5 text-left font-normal whitespace-normal hover:bg-wash"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-secondary text-muted-foreground transition-[color,background-color,transform] duration-200 ease-(--motion-ease) group-hover/idea:scale-105 group-hover/idea:bg-foreground/10 group-hover/idea:text-foreground group-focus-visible/idea:text-foreground motion-reduce:transition-none [&_svg]:size-4">
        {idea.glyph}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-ui text-foreground">{idea.text}</span>
        <span className="block text-xs text-muted-foreground">{idea.fill ? `Fills the box. ${idea.hint}` : idea.hint}</span>
      </span>
      <Icons.ArrowRight
        className="size-4 shrink-0 -translate-x-1 text-muted-foreground opacity-0 transition-[opacity,transform] duration-200 group-hover/idea:translate-x-0 group-hover/idea:opacity-100 group-focus-visible/idea:translate-x-0 group-focus-visible/idea:opacity-100"
        aria-hidden
      />
    </Button>
  );
}

// ── The stage, previewed ──────────────────────────────────────────────────

const REEL: { idea: string; label: string; draw: (live: boolean) => ReactNode }[] = [
  { idea: "watch", label: "A player", draw: (live) => <PlayerExample live={live} /> },
  { idea: "route", label: "A route", draw: (live) => <RouteExample live={live} /> },
  { idea: "chart", label: "A chart", draw: () => <ChartExample /> },
  { idea: "listen", label: "A listener", draw: (live) => <ListenerExample live={live} /> },
];

/** Where a card sits in the deck, by how far behind the front it is: the
 *  front one full size; the next two stepped up and back, dimmer; the last
 *  out of sight at the very back, where the card that just left waits. */
const DEPTH = [
  { y: 0, z: 0, s: 1, o: 1, b: 1 },
  { y: -58, z: -60, s: 0.9, o: 0.95, b: 0.5 },
  { y: -106, z: -120, s: 0.8, o: 0.6, b: 0.35 },
  { y: -140, z: -180, s: 0.7, o: 0, b: 0.3 },
] as const;

const STILL = "(prefers-reduced-motion: reduce)";
function useStill(): boolean {
  return useSyncExternalStore(
    (fn) => {
      const q = window.matchMedia(STILL);
      q.addEventListener("change", fn);
      return () => q.removeEventListener("change", fn);
    },
    () => window.matchMedia(STILL).matches,
    () => true,
  );
}

export function StagePreview({ onPick, onClose }: { onPick: (idea: Idea) => void; onClose: () => void }) {
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const step = REEL[at];
  const idea = byId(step.idea);
  return (
    <aside aria-label="The stage, with examples" className="stage-in relative z-30 hidden w-[min(600px,46%)] shrink-0 flex-col overflow-hidden border-l border-border bg-inset lg:-mt-14 lg:flex">
      <div className="relative z-10 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-inset px-4 text-ui text-muted-foreground">
        <Icons.Stage className="size-4" aria-hidden />
        Stage
        <span className="ml-auto text-xs">Examples</span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Close the stage" title="Close the stage" onClick={onClose} className="-mr-2 text-muted-foreground">
          <Icons.Close aria-hidden />
        </Button>
      </div>
      <div
        className="flex min-h-0 flex-1 flex-col justify-center gap-8 p-8 xl:p-12"
        data-paused={paused || undefined}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false);
        }}
      >
        <Deck at={at} onSelect={setAt} />
        <div className="flex items-end gap-6">
          <div key={at} className="swap-in min-w-0 flex-1" aria-live="polite">
            <p className="text-xs text-muted-foreground">{idea.hint}</p>
            <p className="mt-1 text-read text-foreground">{idea.text}</p>
          </div>
          <Button type="button" variant="outline" onClick={() => onPick(idea)} className="shrink-0">
            Try this
          </Button>
        </div>
        <div role="group" aria-label="Examples" className="-my-2 flex gap-1">
          {REEL.map((r, i) => (
            <Button
              key={r.idea}
              type="button"
              variant="ghost"
              aria-label={r.label}
              aria-current={i === at ? "true" : undefined}
              onClick={() => setAt(i)}
              className="h-6 flex-1 px-0 hover:bg-transparent"
            >
              <span className="relative h-0.5 w-full overflow-hidden rounded-full bg-foreground/15">
                {i < at ? <span className="absolute inset-0 bg-foreground/60" /> : null}
                {i === at ? (
                  <span key={at} className="reel-fill absolute inset-0 bg-foreground" onAnimationEnd={() => setAt((at + 1) % REEL.length)} />
                ) : null}
              </span>
            </Button>
          ))}
        </div>
      </div>
    </aside>
  );
}

/** The examples as a deck in perspective, on a dot ground. It floats a
 *  little; the pointer tilts it, the ground drifting the other way and a
 *  light following the pointer across the front card; a card behind comes
 *  forward on a click. The front one is the only one alive. Under reduced
 *  motion it stands still. */
function Deck({ at, onSelect }: { at: number; onSelect: (i: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const still = useStill();
  const lean = (x: number, y: number) => {
    const el = box.current;
    if (!el) return;
    el.style.setProperty("--ry", `${-3 + x * 12}deg`);
    el.style.setProperty("--rx", `${4 - y * 10}deg`);
    el.style.setProperty("--gx", `${-x * 14}px`);
    el.style.setProperty("--gy", `${-y * 14}px`);
    el.style.setProperty("--lx", `${(x + 0.5) * 100}%`);
    el.style.setProperty("--ly", `${(y + 0.5) * 100}%`);
  };
  return (
    <div
      ref={box}
      aria-hidden
      onPointerMove={(e) => {
        if (still) return;
        const r = e.currentTarget.getBoundingClientRect();
        lean((e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5);
      }}
      onPointerLeave={() => lean(0, 0)}
      className="relative w-full pt-28 [perspective:1200px]"
    >
      {/* The ground: a dot grid that fades out from the middle and drifts against the tilt. */}
      <div
        className="pointer-events-none absolute -inset-16 [background-image:radial-gradient(color-mix(in_oklab,var(--color-ink)_13%,transparent)_1px,transparent_1px)] [background-size:20px_20px] [mask-image:radial-gradient(closest-side,black_45%,transparent)] transition-transform duration-500 ease-out"
        style={{ transform: "translate3d(var(--gx,0px), var(--gy,0px), 0)" }}
      />
      <div className="deck-float relative">
        <div
          className="relative aspect-[16/11] w-full transition-transform duration-500 ease-out [transform-style:preserve-3d]"
          style={{ transform: "rotateX(var(--rx,4deg)) rotateY(var(--ry,-3deg))" }}
        >
          {REEL.map((r, i) => {
            const d = (i - at + REEL.length) % REEL.length;
            const p = DEPTH[d];
            const behind = d === 1 || d === 2;
            return (
              <div
                key={r.idea}
                data-deck-behind={d ? "" : undefined}
                onClick={behind ? () => onSelect(i) : undefined}
                className={cn("absolute inset-0", behind ? "cursor-pointer" : "pointer-events-none", d === 0 && "pointer-events-auto")}
                style={{
                  transform: `translate3d(0, ${p.y}px, ${p.z}px) scale(${p.s})`,
                  opacity: p.o,
                  filter: d ? `brightness(${p.b})` : undefined,
                  zIndex: 10 - d,
                  // The card that just left fades where it was, then slips to the back unseen.
                  transition:
                    d === 3
                      ? "opacity 280ms var(--motion-ease), transform 0ms linear 300ms, filter 0ms linear 300ms"
                      : "transform 760ms var(--motion-ease), opacity 600ms var(--motion-ease), filter 600ms var(--motion-ease)",
                }}
              >
                <div className="reel-in relative h-full" style={{ animationDelay: `${(3 - d) * 90}ms` }}>
                  {/* The front card is redrawn as it arrives, so its route draws and its bars grow again. */}
                  <div key={d === 0 ? `front-${at}` : r.idea} className="h-full">
                    {r.draw(d === 0 && !still)}
                  </div>
                  {d === 0 ? (
                    <span
                      className="pointer-events-none absolute inset-0 rounded-xl"
                      style={{ background: "radial-gradient(420px circle at var(--lx,30%) var(--ly,20%), rgb(255 255 255 / 0.07), transparent 45%)" }}
                    />
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** The frame every example sits in: the stage's own card, lifted. */
function Shot({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative h-full overflow-hidden rounded-xl border border-border bg-card shadow-raised shadow-[0_32px_64px_-24px_rgb(0_0_0/0.75)]", className)}>
      {children}
    </div>
  );
}

function PlayerExample({ live }: { live: boolean }) {
  return (
    <Shot className="bg-background">
      {/* A poster lit from the top left, the way a video still reads. */}
      <div className="absolute inset-0 bg-[radial-gradient(90%_70%_at_18%_12%,rgb(255_255_255/0.10),transparent_60%),radial-gradient(70%_60%_at_100%_100%,rgb(255_255_255/0.05),transparent_70%)]" />
      <div className="absolute inset-x-6 top-6 flex items-center gap-3">
        <span className="grid size-8 place-items-center rounded-full bg-secondary text-xs font-medium text-foreground">L</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">lofi hip hop radio, beats to relax and study to</p>
          <p className="text-xs text-muted-foreground">Lofi Girl</p>
        </div>
        <span className="flex items-center gap-1.5 rounded-full bg-background/70 px-2 py-0.5 text-xs text-foreground">
          {live ? (
            <span className="flex h-2.5 items-end gap-px">
              <span className="eq-bar w-0.5 bg-danger" />
              <span className="eq-bar w-0.5 bg-danger [animation-delay:-0.3s]" />
              <span className="eq-bar w-0.5 bg-danger [animation-delay:-0.6s]" />
            </span>
          ) : (
            <span className="size-1.5 rounded-full bg-danger" />
          )}
          Live
        </span>
      </div>
      <span className="absolute inset-0 m-auto grid size-14 place-items-center rounded-full bg-white/10 ring-1 ring-white/15 backdrop-blur-sm">
        <Icons.Play className="ml-0.5 size-5 fill-current text-foreground" />
      </span>
      <div className="absolute inset-x-6 bottom-5 flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
        <span className="relative h-1 flex-1 overflow-hidden rounded-full bg-white/15">
          <span className={cn("absolute inset-y-0 left-0 w-2/5 rounded-full bg-foreground", live && "reel-progress")} />
        </span>
        1:24:07
      </div>
    </Shot>
  );
}

const ROUTE = "M352 70 C 320 110, 300 150, 250 178 S 140 222, 96 258";

function RouteExample({ live }: { live: boolean }) {
  return (
    <Shot className="bg-inset">
      <svg viewBox="0 0 440 302" className="absolute inset-0 size-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
        <path d="M-10 92 C 90 70, 170 120, 260 96 S 400 60, 460 80 L 460 132 C 380 118, 300 150, 230 146 S 80 118, -10 140 Z" className="fill-foreground/[0.05]" />
        <g className="stroke-foreground/10" strokeWidth="1.5" fill="none">
          <path d="M60 -10 L110 320" />
          <path d="M210 -10 L180 320" />
          <path d="M330 -10 L350 320" />
          <path d="M-10 210 L460 186" />
          <path d="M-10 260 L460 250" />
        </g>
        <rect x="236" y="196" width="70" height="44" rx="6" className="fill-foreground/[0.04]" />
        <path d={ROUTE} pathLength={1} className="route-draw stroke-info" strokeWidth="4" strokeLinecap="round" fill="none" />
        <circle cx="352" cy="70" r="7" className="fill-foreground" />
        <circle cx="96" cy="258" r="10" className="fill-info/25" />
        <circle cx="96" cy="258" r="6" className="fill-info" />
        {/* The train on its way, once the route has drawn. */}
        {live ? (
          <circle r="5" className="fill-foreground">
            <animateMotion dur="5s" begin="1.8s" repeatCount="indefinite" path={ROUTE} calcMode="spline" keyTimes="0;1" keySplines="0.4 0 0.2 1" />
          </circle>
        ) : null}
      </svg>
      <div className="absolute top-4 left-4 rounded-lg border border-border bg-popover px-3 py-2 shadow-raised">
        <p className="text-sm font-medium text-foreground">17 min by train</p>
        <p className="text-xs text-muted-foreground">Amsterdam Centraal to Schiphol</p>
      </div>
    </Shot>
  );
}

function ChartExample() {
  return (
    <Shot className="flex flex-col justify-end p-6">
      <p className="mb-1 text-xs text-muted-foreground">revenue.csv</p>
      {/* The bars rise as the card comes forward. */}
      <div className="wipe-up">
        <BarGraph
          title="Revenue by month, in thousands"
          data={[
            { label: "May", value: 38 },
            { label: "Jun", value: 52 },
            { label: "Jul", value: 47 },
            { label: "Aug", value: 66 },
            { label: "Sep", value: 71 },
            { label: "Oct", value: 88 },
          ]}
        />
      </div>
    </Shot>
  );
}

const EVENTS = [
  "#482 Fix the checkout redirect",
  "#483 Add dark mode to settings",
  "#484 Cache the pricing page",
  "#485 Bump the API client",
];

function ListenerExample({ live }: { live: boolean }) {
  // While it is the front card, a new pull request arrives every few seconds.
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => setN((i) => i + 1), 2600);
    return () => clearInterval(timer);
  }, [live]);
  const latest = EVENTS[n % EVENTS.length];
  return (
    <Shot className="flex flex-col p-6">
      <div className="flex items-center gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-secondary text-foreground">
          <Mark slug="github" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">Pull requests on acme/web</p>
          <p className="text-xs text-muted-foreground">Webhook</p>
        </div>
        <span className="flex items-center gap-1.5 text-xs text-foreground">
          <span className="pulse-live size-1.5 rounded-full bg-success" />
          Listening
        </span>
      </div>
      <dl className="mt-6 grid grid-cols-[4rem_1fr] gap-y-3 text-ui">
        <dt className="text-muted-foreground">When</dt>
        <dd className="text-foreground">A pull request opens</dd>
        <dt className="text-muted-foreground">Then</dt>
        <dd className="text-foreground">Message you in this chat</dd>
      </dl>
      <div key={n} className="rise mt-auto rounded-lg border border-border bg-background/60 px-3 py-2.5">
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Icons.Webhook className="size-3.5" aria-hidden />
          Just now
        </p>
        <p className="mt-1 text-ui text-foreground">{latest} was opened</p>
      </div>
    </Shot>
  );
}
