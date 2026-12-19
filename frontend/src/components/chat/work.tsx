"use client";

// One stretch of the agent's work between two things said: its thoughts, the
// memories that rode in, its tool calls. Done, it folds to one line: the
// glyphs of the tools it used, stacked, how long it worked, how many steps,
// and how many failed. Live, the line says what is happening now and the
// timeline stays open and growing; when the turn moves on, it folds away.
//
// Opened, the steps hang on one timeline (rail.tsx): each call a node and
// two lines, the sentence the agent wrote for it and, under it, the step's
// number, its outcome and its time; thoughts and memories sit between them
// as quieter narration. A pointer jump into a closed fold opens it.
//
// The files its sandbox runs made stand under it as cards, open or folded. A
// stretch ends where a step made a file, and the work after it is the next
// fold (cutsOf), so each card stands where its file was made.
//
// Spacing: the folded line is 28px; the timeline sits 24px in, 8px under it;
// a fold that is open breathes 16px before what follows it.
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Menu, copyItem, type MenuItem } from "@/components/app/menu";
import { pointerOf, sentenceOf, envelopeOf, stillRunning, type Attachment, type Entry, type Fold } from "@/lib/chat-stream";
import { stillness } from "@/lib/appearance";
import { readTree } from "@/lib/pointer-tree";
import { cn } from "@/lib/utils";
import { InjectedMemories, Thinking, displayToolName, gist } from "./message";
import { PointerChip, usePointers } from "./pointers";
import { Node, WorkProvider, useNow, type StepLink } from "./rail";
import { filesOf, outcomeOf } from "./responses";
import { Step, useElapsed } from "./steps";
import { ToolGlyph } from "./tool-icons";
import { FileCards } from "./tools/kit";

export type Work = Extract<Entry, { kind: "thinking" | "tool" | "memories" | "permission" | "access" | "signin" }>;
type Tool = Extract<Work, { kind: "tool" }>;
export type Pause = Extract<Entry, { kind: "permission" | "access" | "signin" }>;

/** The entries a fold gathers: everything the agent does that isn't said. */
export function isWork(entry: Entry | undefined): entry is Extract<Entry, { kind: "thinking" | "tool" | "memories" }> {
  return entry?.kind === "thinking" || entry?.kind === "tool" || entry?.kind === "memories";
}

/** A pause for a person that can sit on the rail once it is answered: tool
 *  calls to allow, a folder to read, a credential. A question is not one —
 *  it reads as conversation. */
export function isPause(entry: Entry | undefined): entry is Pause {
  return entry?.kind === "permission" || entry?.kind === "access" || entry?.kind === "signin";
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The files a step made; none while it runs, or when it failed. */
function madeBy(entry: Entry): Attachment[] {
  if (entry.kind !== "tool" || entry.result === undefined || stillRunning(entry.result)) return [];
  const { body } = pointerOf(entry.result);
  return envelopeOf(body).ok ? filesOf(entry.name, body) : [];
}

/** Where a run of work is cut: after each step that made a file no step before
 *  it made. Thoughts alone after the last file stay with it once the run is
 *  done, and nothing is cut past a call still waiting for its result. */
export function cutsOf(run: Entry[], live: boolean): number[] {
  const seen = new Set<string>();
  const cuts: number[] = [];
  for (const [i, entry] of run.entries()) {
    if (entry.kind !== "tool") continue;
    if (entry.result === undefined) break;
    const fresh = madeBy(entry).filter((f) => !seen.has(f.staged_file));
    fresh.forEach((f) => seen.add(f.staged_file));
    const rest = run.slice(i + 1);
    if (fresh.length && (live ? rest.length > 0 : rest.some((e) => e.kind === "tool"))) cuts.push(i);
  }
  return cuts;
}

/** An answered pause on the rail: the saffron person on the node — it was a
 *  person's turn — and what they did, in one line. */
function PauseRow({ entry }: { entry: Pause }) {
  let said: ReactNode;
  if (entry.kind === "permission") {
    const decided = entry.decided ?? [];
    const allowed = decided.filter((d) => d === "approve").length;
    const call = entry.calls[0];
    const phrase = call ? sentenceOf(displayToolName(call.tool), call.args, "ask") : null;
    said =
      entry.calls.length === 1 && phrase ? (
        <>
          {allowed ? "You allowed" : decided.length ? "You rejected" : "Left undecided"}:{" "}
          <span className="text-muted-foreground">
            {phrase.verb.toLowerCase()} {phrase.rest.map((p) => p.text).join("")}
          </span>
        </>
      ) : (
        `You allowed ${allowed} of ${entry.calls.length} calls`
      );
  } else if (entry.kind === "access") {
    said = entry.decided ? `${ACCESS_SAID[entry.decided]} ${entry.paths.join(", ")}` : "Left undecided";
  } else {
    said = entry.decided === "connected" ? `You connected ${entry.service}` : `${entry.service} — not connected`;
  }
  return (
    <div className="-mx-2 flex min-h-9 items-center gap-2 rounded-lg px-2">
      <Node state="idle" tone="you">
        <Icons.NeedsYou className="size-3 text-muted-foreground" aria-hidden />
      </Node>
      <span className="min-w-0 flex-1 truncate text-ui text-foreground">{said}</span>
    </div>
  );
}

const ACCESS_SAID = { once: "You allowed once:", always: "You always allow:", reject: "You didn't allow:" } as const;

/** The rows as the model sees them: a run of steps one fold hides collapses
 *  where it stands, the thoughts between those steps going with it; a run ends
 *  at the last step the fold hides, so a thought leading to a visible step
 *  stays out. */
function foldRows(rows: Work[], hidden: Map<string, Fold>): { fold: Fold | null; rows: Work[] }[] {
  const foldOf = (e: Work) => (e.kind === "tool" && e.result !== undefined ? (hidden.get(pointerOf(e.result).hash ?? "") ?? null) : null);
  const out: { fold: Fold | null; rows: Work[] }[] = [];
  let i = 0;
  while (i < rows.length) {
    const fold = foldOf(rows[i]!);
    if (!fold) {
      out.push({ fold: null, rows: [rows[i]!] });
      i += 1;
      continue;
    }
    let end = i;
    for (let j = i + 1; j < rows.length; j++) {
      const other = foldOf(rows[j]!);
      if (other === fold) end = j;
      else if (other !== null || rows[j]!.kind === "tool") break;
    }
    out.push({ fold, rows: rows.slice(i, end + 1) });
    i = end + 1;
  }
  return out;
}

/** A run of steps the model folded away, where they stood: one line in the
 *  model's own words — the reason it gave — and how many steps it hides,
 *  with the block's pointer linking to the fold that made it. Open, the
 *  steps show dimmed: the reader may look, the model no longer can. A jump
 *  to a hidden step opens the run. */
function FoldedRun({ fold, rows, children }: { fold: Fold; rows: Work[]; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(0);
  const { target } = usePointers();
  const hashes = rows.map((r) => (r.kind === "tool" ? pointerOf(r.result ?? "").hash : null));
  const jumped = target !== null && hashes.includes(target.hash) && target.n > dismissed;
  const shown = open || jumped;
  const steps = rows.filter((r) => r.kind === "tool").length;
  const toggle = () => {
    if (jumped) setDismissed(target?.n ?? 0);
    setOpen(!shown);
  };
  return (
    <div className="relative min-w-0">
      <div className="group/step -mx-2 flex items-start gap-2 rounded-lg px-2 py-2 transition-colors hover:bg-wash" onClick={toggle}>
        <Node state="idle">
          <Icons.Fold className="size-3 shrink-0 text-muted-foreground" aria-hidden />
        </Node>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <Button
              variant="ghost"
              onClick={(event) => {
                event.stopPropagation();
                toggle();
              }}
              aria-expanded={shown}
              className="h-5.5 min-w-0 shrink justify-start overflow-hidden rounded-none px-0 py-0 text-ui font-normal text-foreground hover:bg-transparent"
            >
              <span className="min-w-0 truncate">{fold.reason}</span>
            </Button>
            <span className={cn("shrink-0", !shown && "opacity-0 group-hover/step:opacity-100 focus-within:opacity-100")}>
              <PointerChip pointer={`fold#${fold.block}`} />
            </span>
          </div>
          <p className="mt-1 flex items-center gap-2 text-xs text-faint">
            <Icons.Hide className="size-3 shrink-0" aria-hidden />
            {plural(steps, "step folded away", "steps folded away")}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={(event) => {
            event.stopPropagation();
            toggle();
          }}
          aria-label={shown ? "Hide the folded steps" : "Show the folded steps"}
          className={cn(
            "mt-1 shrink-0 text-faint hover:bg-transparent hover:text-muted-foreground",
            !shown && "opacity-0 group-hover/step:opacity-100 focus-visible:opacity-100",
          )}
        >
          <Icons.Disclose className={cn("size-4 transition-transform motion-reduce:transition-none", shown && "rotate-180")} aria-hidden />
        </Button>
      </div>
      {/* The hidden steps hang a step in under their stub, so the fold reads as a level. */}
      {shown ? <div className="unfold ml-6 flex flex-col gap-1 opacity-60">{children}</div> : null}
    </div>
  );
}

/** The list it was given last time while it holds the same entries, so what is read from it
 *  is read again only when an entry changes, never because the list was copied. */
export function useSameEntries<T>(list: T[]): T[] {
  const [kept, keep] = useState(list);
  const same = kept.length === list.length && list.every((entry, i) => entry === kept[i]);
  if (same) return kept;
  keep(list);
  return list;
}

export function WorkBlock({
  entries,
  before,
  live,
  busy,
  onOpenFile,
  onReview,
}: {
  entries: Work[];
  /** The same run's work in the folds above this one: step numbers and links carry on from it. */
  before: Work[];
  /** This stretch is the end of a turn still in flight. */
  live: boolean;
  busy: boolean;
  onOpenFile: (file: Attachment) => void;
  /** Opens the chat's Tool of Thoughts pane: an open, finished fold offers it at its foot. */
  onReview?: () => void;
}) {
  // null: the fold decides — open while live, folded once done. A click
  // makes it the reader's.
  const [open, setOpen] = useState<boolean | null>(null);
  const [dismissed, setDismissed] = useState(0);
  const { target, hidden } = usePointers();
  // Thinking streams into a new list every batch while the calls stay the same: what is read
  // off the calls is read again only when a call changes.
  const tools = useSameEntries(entries.filter((e): e is Tool => e.kind === "tool"));
  const earlier = useSameEntries(before.filter((e): e is Tool => e.kind === "tool"));
  const hashes = tools.map((t) => pointerOf(t.result ?? "").hash);
  const folded = hashes.filter((h) => h !== null && hidden.has(h)).length;
  const jumped = target !== null && hashes.includes(target.hash) && target.n > dismissed;
  const shown = (open ?? live) || jumped;
  const toggle = () => {
    if (jumped) setDismissed(target?.n ?? 0);
    setOpen(!shown);
  };

  // A thought that streamed no reasoning has nothing to show — its time counts,
  // its row doesn't.
  const tail = entries[entries.length - 1];
  const rows = entries.filter((e) => e.kind !== "thinking" || e.text !== "" || (live && e === tail));
  const thoughts = entries.filter((e) => e.kind === "thinking" && e.text !== "").length;
  // Distinct memories: the same one shown again at the next call counts once.
  const memories = new Set(entries.flatMap((e) => (e.kind === "memories" ? e.memories.filter((m) => m.injected).map((m) => m.id) : []))).size;
  const outcomes = useMemo(
    () =>
      tools.map((t) => {
        if (t.result === undefined || stillRunning(t.result)) return { failed: false, text: "" };
        const { body } = pointerOf(t.result);
        const failed = !envelopeOf(body).ok;
        return { failed, text: outcomeOf(t.name, body, failed) };
      }),
    [tools],
  );
  // A file is kept under its content's name, so the same one made twice is one card.
  const files = useMemo(() => {
    const above = new Set(earlier.flatMap(madeBy).map((f) => f.staged_file));
    return [...new Map(tools.flatMap(madeBy).map((f) => [f.staged_file, f])).values()].filter((f) => !above.has(f.staged_file));
  }, [earlier, tools]);
  const failed = outcomes.filter((o) => o.failed).length;
  const starts = entries.flatMap((e) => ("startedAt" in e && e.startedAt !== undefined ? [e.startedAt] : []));
  const ends = entries.flatMap((e) => ("endedAt" in e && e.endedAt !== undefined ? [e.endedAt] : []));
  const first = starts.length ? Math.min(...starts) : undefined;
  const last = ends.length ? Math.max(...ends) : undefined;
  const clock = useElapsed(first, live || !ends.length ? undefined : last, live);
  const now = useNow(live);

  // Each call's number within the run, by the pointer its result carries —
  // what "from ②" and the trail read.
  const { numbers, order, run } = useMemo(() => {
    const numbers = new Map<string, number>();
    const order = new Map<object, number>();
    const run = [...earlier, ...tools];
    run.forEach((t, i) => {
      order.set(t, i + 1);
      const { hash } = pointerOf(t.result ?? "");
      if (hash) numbers.set(hash, i + 1);
    });
    return { numbers, order, run };
  }, [earlier, tools]);
  const end = live ? (now ?? last) : last;
  const timed = tools.filter((t) => t.startedAt !== undefined && t.endedAt !== undefined);
  const bars = timed.length >= 3 && timed.some((t) => t.endedAt! - t.startedAt! > 1000);
  // Only the time bars read the span: without them, the clock's tick draws no step again.
  const span = useMemo(
    () => (bars && first !== undefined && end !== undefined && end > first ? { start: first, end } : null),
    [bars, first, end],
  );

  // The links a step's own call shows, so the fold says how its steps connect
  // without a click: a call made again after the same call failed retries it;
  // a /files/ path an earlier step returned is that step's staged file.
  const links = useMemo(() => {
    const links = new Map<object, StepLink[]>();
    const keyOf = (t: Tool) => {
      let args: unknown = t.args;
      if (typeof args === "string") {
        try {
          args = JSON.parse(args);
        } catch {
          return `${t.name}:${args}`;
        }
      }
      const rest = args && typeof args === "object" ? { ...(args as Record<string, unknown>) } : args;
      if (rest && typeof rest === "object") delete (rest as Record<string, unknown>).reason;
      return `${t.name}:${JSON.stringify(rest)}`;
    };
    // Each call's key and whether it failed, read once: the search back for a retry only compares.
    const keys = run.map(keyOf);
    const failed = run.map(({ result }) => result !== undefined && !stillRunning(result) && !envelopeOf(pointerOf(result).body).ok);
    const made = new Map<string, number>();
    run.forEach((t, i) => {
      const own: StepLink[] = [];
      for (let j = i - 1; j >= 0; j--) {
        if (failed[j] && keys[j] === keys[i]) {
          own.push({ kind: "retry", n: j + 1, from: run[j]! });
          break;
        }
      }
      const said = typeof t.args === "string" ? t.args : JSON.stringify(t.args ?? "");
      for (const path of new Set(said.match(/\/files\/[\w.-]+/g) ?? [])) {
        const j = made.get(path);
        if (j !== undefined && j !== i) own.push({ kind: "file", n: j + 1, from: run[j]! });
      }
      if (own.length) links.set(t, own);
      for (const path of t.result?.match(/\/files\/[\w.-]+/g) ?? []) if (!made.has(path)) made.set(path, i);
    });
    return links;
  }, [run]);
  const [hovered, hover] = useState<object | null>(null);
  const [picked, pick] = useState<object | null>(null);
  // One value while nothing in it changes, so a step that has not changed is not drawn again.
  const timeline = useMemo(
    () => ({ numbers, order, span, bars, links, hovered, hover, picked }),
    [numbers, order, span, bars, links, hovered, picked],
  );

  const counts = [
    tools.length ? plural(tools.length, "step", "steps") : null,
    thoughts ? plural(thoughts, "thought", "thoughts") : null,
    memories ? plural(memories, "memory", "memories") : null,
    folded ? `${folded} folded` : null,
  ].filter(Boolean);

  // The tools it used, in order, each once: the folded line's glyph stack.
  const used = [...new Set(tools.map((t) => t.name))];

  // What is happening now: the call in flight, the thought being written, or
  // the model reading what came back.
  let nowText = "Thinking";
  let nowGlyph: string | null = null;
  if (live && tail?.kind === "tool" && tail.result === undefined) {
    const s = sentenceOf(tail.name, tail.args, true);
    nowText = [s.verb, ...s.rest.map((p) => p.text)].join(" ");
    nowGlyph = tail.name;
  } else if (live && tail?.kind === "thinking" && gist(tail.text)) {
    nowText = gist(tail.text);
  }
  // The line swaps in when what runs changes, not as a thought's first line
  // grows a token at a time: one key for the whole thought.
  const nowKey = live && tail?.kind === "thinking" ? `thought:${entries.length}` : nowText;

  const openable = rows.length > 0;
  // A right click on the folded line: open or close it as a click does, open
  // the Tool of Thoughts, copy the line's own words.
  const worked = clock && clock !== "0.0s" ? `Worked for ${clock}` : "Worked";
  const foldMenu: MenuItem[] = [
    ...(openable ? [{ label: shown ? "Collapse" : "Expand", primary: true, onSelect: toggle }] : []),
    ...(onReview && !live && tools.length ? [{ label: "Open Tool of Thoughts", onSelect: onReview }] : []),
    "rule",
    ...(live ? [] : [copyItem("Copy summary", [worked, ...counts, failed ? `${failed} failed` : null].filter(Boolean).join(" · "))]),
  ];
  const row = (entry: Work, i: number) => (
    <div key={i} className="rise relative min-w-0" style={{ animationDelay: `${Math.min(i, 8) * 20}ms` }}>
      {entry.kind === "tool" ? (
        <Step entry={entry} busy={busy} onOpenFile={onOpenFile} awaited={entry.result === undefined && isPause(rows[i + 1])} />
      ) : entry.kind === "thinking" ? (
        <Thinking entry={entry} streaming={live && entry === tail} />
      ) : entry.kind === "memories" ? (
        <InjectedMemories entry={entry} live={live} />
      ) : (
        <PauseRow entry={entry} />
      )}
    </div>
  );
  return (
    <div className={cn(shown && openable && "pb-1")}>
      <Menu label="Work" items={foldMenu}>
        {live ? (
          <Button
            variant="ghost"
            onClick={openable ? toggle : undefined}
            aria-expanded={openable ? shown : undefined}
            className={cn(
              "-my-1 -ml-2 h-8 max-w-full justify-start gap-2 px-2 text-ui font-normal hover:bg-transparent has-[>svg]:px-2",
              !openable && "pointer-events-none",
            )}
          >
            <span className="grid size-6 shrink-0 place-items-center rounded-full border border-border bg-card" aria-hidden>
              {/* The glyph of what runs now, settling in as each call takes
                  over — white, the agent's ink; saffron is kept for a person. */}
              <Arriving key={nowGlyph ?? "thinking"} fly={nowGlyph !== null}>
                {nowGlyph ? (
                  <ToolGlyph name={nowGlyph} className={cn("size-3.5 text-foreground", nowGlyph === "Spawn" && "draw")} />
                ) : (
                  <Icons.Thinking className="size-3.5 text-foreground" />
                )}
              </Arriving>
            </span>
            {/* Swap: a new status line comes up from below; the sweep of
                light runs inside it for as long as the work does. */}
            <span key={nowKey} className="swap-in min-w-0 truncate" aria-live="polite">
              <span className="shimmer-text">{nowText}</span>
            </span>
            {clock ? <span className="shrink-0 text-faint tabular-nums">{clock}</span> : null}
            {tools.length ? <span className="shrink-0 text-xs text-faint">· {plural(tools.length, "step", "steps")}</span> : null}
          </Button>
        ) : (
          <div className="flex max-w-full items-center gap-1">
          <Button
            variant="ghost"
            onClick={openable ? toggle : undefined}
            aria-expanded={openable ? shown : undefined}
            className={cn(
              "group/head -my-1 -ml-1 h-8 max-w-full justify-start gap-2 rounded-full py-0 pr-3 pl-1 text-ui font-normal text-muted-foreground hover:bg-wash hover:text-foreground",
              !openable && "pointer-events-none",
            )}
          >
            {used.length ? (
              // The tools it used, stacked like faces: at most three, the rest counted.
              <span className="flex shrink-0 items-center" aria-hidden>
                {used.slice(0, 3).map((name, i) => (
                  <span
                    key={name}
                    className={cn(
                      "grid size-6 place-items-center rounded-full border border-border bg-secondary ring-2 ring-background",
                      i > 0 && "-ml-2",
                    )}
                  >
                    <ToolGlyph name={name} className="size-3 text-muted-foreground" />
                  </span>
                ))}
                {used.length > 3 ? <span className="ml-1 text-xs text-faint tabular-nums">+{used.length - 3}</span> : null}
              </span>
            ) : (
              <span className="grid size-6 shrink-0 place-items-center rounded-full border border-border bg-card" aria-hidden>
                <Icons.Thinking className="size-3 text-muted-foreground" />
              </span>
            )}
            <span className="min-w-0 truncate text-foreground">{worked}</span>
            {counts.length ? <span className="shrink-0 max-md:min-w-0 max-md:shrink max-md:truncate">{counts.join(" · ")}</span> : null}
            {failed ? <span className="shrink-0 text-danger">{failed} failed</span> : null}
            <Icons.Disclose
              className={cn(
                "size-3.5 shrink-0 text-faint transition-transform group-hover/head:text-foreground motion-reduce:transition-none",
                shown && "rotate-180",
                !openable && "invisible",
              )}
              aria-hidden
            />
          </Button>
          {tools.length >= 2 ? <MiniTree entries={entries} onPick={pick} onOpen={onReview} /> : null}
          </div>
        )}
      </Menu>
      {shown && openable ? (
        // The timeline: 24px in, 8px under the folded line; the line runs
        // through the nodes' centres (11px). Rows rise a beat apart as the
        // fold opens, and as each one lands while it is open.
        <WorkProvider value={timeline}>
          <div className="unfold relative mt-2 ml-3 flex flex-col">
            <span aria-hidden className="absolute top-5 bottom-5 left-[10.5px] w-px bg-border" />
            {foldRows(rows, hidden).map((group, g) =>
              group.fold ? (
                <FoldedRun key={`fold-${g}`} fold={group.fold} rows={group.rows}>
                  {group.rows.map((entry) => row(entry, rows.indexOf(entry)))}
                </FoldedRun>
              ) : (
                group.rows.map((entry) => row(entry, rows.indexOf(entry)))
              ),
            )}
          </div>
          {/* The whole run, read back: offered once the work is done, never while it runs. */}
          {onReview && !live && tools.length ? (
            <Button variant="ghost" size="sm" onClick={onReview} className="mt-1 ml-1 text-muted-foreground max-lg:hidden">
              <Icons.Journey aria-hidden />
              Tool of Thoughts
            </Button>
          ) : null}
        </WorkProvider>
      ) : null}
      {files.length ? (
        <div className="mt-3">
          <FileCards files={files} onOpenFile={onOpenFile} />
        </div>
      ) : null}
    </div>
  );
}

/** A step's glyph arriving in the live line: it rises out of the composer,
 *  where you asked from, and settles in its tile. Flown as a ghost over the
 *  page, so the transcript's scroll edge never clips it; a plain settle when
 *  the composer is out of view or motion is off. */
function Arriving({ fly, children }: { fly: boolean; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!fly || !el || stillness()) return;
    const from = document.querySelector('[data-slot="composer"]')?.getBoundingClientRect();
    const to = el.getBoundingClientRect();
    if (!from || from.top > window.innerHeight || to.bottom < 0 || to.top > from.top) return;
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const ghost = el.cloneNode(true) as HTMLElement;
    ghost.setAttribute("aria-hidden", "true");
    Object.assign(ghost.style, {
      position: "fixed",
      left: `${to.left}px`,
      top: `${to.top}px`,
      width: `${to.width}px`,
      height: `${to.height}px`,
      margin: "0",
      zIndex: "60",
      pointerEvents: "none",
    });
    document.body.appendChild(ghost);
    el.style.opacity = "0";
    const flight = ghost.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(1.6)`, opacity: 0 },
        { opacity: 1, offset: 0.2 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 640, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
    const land = () => {
      ghost.remove();
      el.style.opacity = "";
    };
    flight.onfinish = land;
    return () => {
      flight.cancel();
      land();
    };
  }, [fly]);
  return (
    <span ref={ref} className={cn("grid place-items-center", !fly && "settle")}>
      {children}
    </span>
  );
}

/** The fold's steps as a tiny DAG beside its line (lib/pointer-tree.ts): a dot
 *  per step in the order they ran, each tied to the steps it rests on. Resting
 *  on a dot lights it and its ties here and the step in the list; a click
 *  opens the chat read back as its steps. */
function MiniTree({ entries, onPick, onOpen }: { entries: Work[]; onPick: (entry: object | null) => void; onOpen?: () => void }) {
  // Thinking is not in the tree, so a thought streaming in rebuilds nothing.
  const read = useSameEntries(entries.filter((e) => e.kind !== "thinking"));
  const tree = useMemo(() => readTree(read), [read]);
  const [at, setAt] = useState<string | null>(null);
  const steps = tree.nodes.filter((n) => n.kind === "step").slice(0, 8);
  if (steps.length < 2) return null;
  const top = Math.min(...steps.map((n) => tree.depth.get(n.id) ?? 1));
  const spot = new Map(steps.map((n, i) => [n.id, { x: 6 + i * 14, y: 12 + ((((tree.depth.get(n.id) ?? top) - top) % 3) - 1) * 7 }]));
  const ties = steps.flatMap((n) => (tree.drawn.get(n.id) ?? []).filter((t) => spot.has(t.to)).map((t) => ({ from: t.to, to: n.id, weak: t.weak })));
  const near = (id: string) => at !== null && (id === at || ties.some((t) => (t.from === at && t.to === id) || (t.to === at && t.from === id)));
  const width = 12 + (steps.length - 1) * 14;
  const rest = (id: string | null) => {
    setAt(id);
    const node = id ? tree.byId.get(id) : null;
    onPick(node?.step?.entry ?? null);
  };
  const drawing = (
    <svg width={width} height={24} viewBox={`0 0 ${width} 24`} aria-hidden className="pointer-events-auto! size-auto overflow-visible" onPointerLeave={() => rest(null)}>
      {ties.map((t, i) => {
        const a = spot.get(t.from)!;
        const b = spot.get(t.to)!;
        const mid = (a.x + b.x) / 2;
        return (
          <path
            key={i}
            d={`M${a.x} ${a.y} C${mid} ${a.y} ${mid} ${b.y} ${b.x} ${b.y}`}
            fill="none"
            strokeWidth={1.25}
            className={cn("transition-[stroke] duration-200", t.weak ? "stroke-danger" : at !== null && (t.from === at || t.to === at) ? "stroke-foreground" : "stroke-muted-foreground/60")}
          />
        );
      })}
      {steps.map((n) => {
        const { x, y } = spot.get(n.id)!;
        return (
          <g key={n.id} onPointerEnter={() => rest(n.id)}>
            <circle cx={x} cy={y} r={7} fill="transparent" />
            <circle
              cx={x}
              cy={y}
              r={3.5}
              strokeWidth={1.5}
              className={cn("transition-[fill,stroke] duration-200", near(n.id) ? "fill-foreground stroke-foreground" : n.failed ? "fill-secondary stroke-danger" : "fill-secondary stroke-muted-foreground")}
            />
          </g>
        );
      })}
    </svg>
  );
  if (!onOpen) return <span className="shrink-0 max-md:hidden">{drawing}</span>;
  return (
    <Button variant="ghost" size="sm" onClick={onOpen} aria-label="Open the Tool of Thoughts" className="h-8 shrink-0 px-2 max-lg:hidden">
      {drawing}
    </Button>
  );
}
