"use client";

// The home page's one living picture: a run playing itself, drawn with the
// console's own parts (the rail's nodes and their orbit, the packet on the
// wire, the card that waits on you, the answer arriving). Three sample asks
// take turns; the tabs pick one, which is the one real interaction. The run
// itself is a picture, so it is inert and named once for a screen reader.
// Under reduced motion each run shows its last frame and nothing cycles.
import { useEffect, useState, useSyncExternalStore } from "react";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Node } from "@/components/chat/rail";
import { ToolGlyph } from "@/components/chat/tool-icons";
import { Settled, WaitCard } from "@/components/chat/wait-card";
import { cn } from "@/lib/utils";

type Item =
  | { kind: "step"; tool: string; text: string; outcome: string; ms: number }
  | { kind: "gate"; tool: string; text: string; ms: number }
  | { kind: "answer"; text: string };

type Run = { label: string; ask: string; items: Item[] };

const RUNS: Run[] = [
  {
    label: "Refund",
    ask: "Refund the duplicate charge on order 4417.",
    items: [
      { kind: "step", tool: "search", text: "Find how Stripe refunds a charge", outcome: "2 operations", ms: 1100 },
      { kind: "step", tool: "rest", text: "Read order 4417 from Acme", outcome: "200 · 2 charges", ms: 1300 },
      { kind: "gate", tool: "rest", text: "POST /v1/refunds for ch_3P9", ms: 1700 },
      { kind: "step", tool: "rest", text: "Refund ch_3P9 on Stripe", outcome: "201 · refunded", ms: 1200 },
      { kind: "answer", text: "Refunded ch_3P9, the later of the two charges. $48.00 goes back to the card in 5 to 10 days." },
    ],
  },
  {
    label: "Install",
    ask: "Install the payment services in my fas-apis folder.",
    items: [
      { kind: "step", tool: "bash", text: "List the services in fas-apis", outcome: "4 specs", ms: 1000 },
      { kind: "step", tool: "bash", text: "Stage the four specs as files", outcome: "4 files", ms: 1100 },
      { kind: "step", tool: "install", text: "Install the four payment services", outcome: "3 of 4 in", ms: 1900 },
      { kind: "answer", text: "Adyen, Stripe and Lithic are installed. Chargebee can't be: its spec names no real server URL." },
    ],
  },
  {
    label: "Watch",
    ask: "Tell me when a GitHub issue is labelled bug.",
    items: [
      { kind: "step", tool: "search", text: "Find GitHub's issue events", outcome: "issues.labeled", ms: 1100 },
      { kind: "gate", tool: "webhook", text: "Subscribe to issues on acme/api", ms: 1700 },
      { kind: "step", tool: "webhook", text: "Subscribe to labelled issues", outcome: "live", ms: 1200 },
      { kind: "answer", text: "Done. Every issue labelled bug on acme/api now reaches me, and I'll tell you here." },
    ],
  },
];

const ASK_MS = 700; // the ask lands before the first step
const CHAR_MS = 22; // the answer arrives a character at a time
const HOLD_MS = 3200; // the finished run rests before the next one
const TICK = 50;

const STILL = "(prefers-reduced-motion: reduce)";
function useStill(): boolean {
  return useSyncExternalStore(
    (fn) => {
      const q = window.matchMedia(STILL);
      q.addEventListener("change", fn);
      return () => q.removeEventListener("change", fn);
    },
    () => window.matchMedia(STILL).matches,
    () => false,
  );
}

/** Each item's start and end on the run's own clock, and when it all ends. */
function timeline(run: Run) {
  let at = ASK_MS;
  const spans = run.items.map((item) => {
    const start = at;
    const end = start + (item.kind === "answer" ? item.text.length * CHAR_MS : item.ms);
    at = end + 250;
    return { start, end };
  });
  return { spans, total: at };
}

export function LiveRun() {
  const still = useStill();
  // One clock for the whole picture: which run plays, and how far into it.
  const [play, setPlay] = useState({ which: 0, t: 0 });
  const { which, t } = play;
  const run = RUNS[which]!;
  const { spans, total } = timeline(run);
  const now = still ? Number.POSITIVE_INFINITY : t;

  // At a run's end it rests, then the next ask takes over.
  useEffect(() => {
    if (still) return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      setPlay((p) =>
        p.t + TICK < timeline(RUNS[p.which]!).total + HOLD_MS ? { ...p, t: p.t + TICK } : { which: (p.which + 1) % RUNS.length, t: 0 },
      );
    }, TICK);
    return () => clearInterval(timer);
  }, [still]);

  const pick = (i: number) => setPlay({ which: i, t: 0 });

  // Each step's number in its run, as its row says it.
  const numbers = run.items.map((_, i) => run.items.slice(0, i + 1).filter((x) => x.kind === "step").length);
  return (
    <div className="relative">
      <p className="sr-only">
        A sample run: you ask, the agent works through numbered steps, stops for your approval before it acts on
        the world, then answers.
      </p>
      <div className="live-run overflow-hidden rounded-2xl border border-border bg-card shadow-raised">
        <div className="flex items-center gap-2 px-4 pt-3 pb-2">
          <span className="text-ui text-muted-foreground">Sample run</span>
          <div className="ml-auto flex items-center gap-1" role="group" aria-label="Sample runs">
            {RUNS.map((r, i) => (
              <Button
                key={r.label}
                variant="ghost"
                size="sm"
                aria-pressed={i === which}
                onClick={() => pick(i)}
                className={cn("h-7 rounded-full px-3 text-xs", i === which ? "bg-secondary text-foreground" : "text-muted-foreground")}
              >
                {r.label}
              </Button>
            ))}
          </div>
        </div>
        {/* The progress of this run, so the cycling never surprises. */}
        <div className="mx-4 h-px overflow-hidden bg-border" aria-hidden>
          <div
            className="h-full bg-foreground/60 transition-[width] duration-100 ease-linear"
            style={{ width: `${still ? 100 : Math.min(100, (t / total) * 100)}%` }}
          />
        </div>
        <div inert className="live-run-body relative flex h-[400px] flex-col gap-4 overflow-hidden px-4 pt-5 pb-4 sm:px-5">
          <div key={`${which}-ask`} className="rise ml-auto w-fit max-w-[85%] rounded-xl bg-secondary px-4 py-2.5 text-read text-foreground">
            {run.ask}
          </div>
          <div className="relative flex flex-col gap-1">
            {run.items.map((item, i) => {
              const { start, end } = spans[i]!;
              if (now < start) return null;
              const running = now < end;
              if (item.kind === "answer") {
                const shown = running ? item.text.slice(0, Math.floor((now - start) / CHAR_MS)) : item.text;
                return (
                  <p key={`${which}-${i}`} className="mt-3 text-read leading-6 text-foreground">
                    {shown}
                    {running ? <span className="caret-block ml-0.5 inline-block h-[1em] w-0.5 translate-y-[0.15em] bg-foreground" /> : null}
                  </p>
                );
              }
              if (item.kind === "gate") {
                return (
                  <div key={`${which}-${i}`} className="rise my-1">
                    {running ? (
                      <WaitCard
                        glyph={<Icons.AskPermission />}
                        who="Vasishta"
                        sentence="wants to run a tool call"
                        actions={
                          <>
                            <Button size="sm" variant="ghost" tabIndex={-1}>
                              Reject
                            </Button>
                            <Button size="sm" tabIndex={-1} className={cn(now > end - 500 && "ring-2 ring-foreground/40 ring-offset-2 ring-offset-card")}>
                              Allow
                            </Button>
                          </>
                        }
                      >
                        <div className="flex min-h-10 items-center gap-2.5 rounded-lg bg-inset/60 px-3 py-1.5">
                          <ToolGlyph name={item.tool} className="size-3.5 shrink-0 text-muted-foreground" />
                          <span className="min-w-0 flex-1 truncate font-mono text-ui text-foreground">{item.text}</span>
                        </div>
                      </WaitCard>
                    ) : (
                      <div className="settle">
                        <Settled>You allowed the call</Settled>
                      </div>
                    )}
                  </div>
                );
              }
              return (
                <div key={`${which}-${i}`} className="rise flex items-start gap-2.5 py-1.5">
                  <Node state={running ? "running" : "idle"}>
                    <ToolGlyph name={item.tool} className={cn("size-3 shrink-0", running ? "text-foreground" : "text-muted-foreground")} />
                  </Node>
                  <div className="min-w-0 flex-1">
                    <p className={cn("truncate text-ui", running ? "shimmer-text" : "text-foreground")}>{item.text}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="text-faint tabular-nums">Step {numbers[i]}</span>
                      <span className="text-faint">·</span>
                      {running ? (
                        <span className="packet w-12" />
                      ) : (
                        <span key="done" className="swap-in inline-flex items-center gap-1">
                          <Icons.Check className="size-3 text-success" />
                          {item.outcome}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
