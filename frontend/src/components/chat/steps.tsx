"use client";

// A tool call in the transcript, one line. Human — the console's default —
// reads it as a sentence in the agent's voice on the left: `Searched github
// for “…”`, `Called github GET /user/orgs, [*bb4e0aab9b7f]` — present
// tense while it runs, past once done; Agent, switched for the whole
// transcript from the header, reads it as the call the model made,
// `Rest({"method":"GET",…})`, arguments verbatim. The result side on the
// right is the same in both: the envelope's error if it failed, the pointer
// the kernel stamped on the result, and the chevron that opens it — every
// row starts closed; nothing opens a card but the reader or a jump. A pointer
// is one plain chip wherever a hash appears — `[#hash]` at the end of its own
// row (click copies), `[*hash]` inline where a later call cites it (click jumps
// to the row it names and flashes it once) — the same hash under both, so a
// citation and the row it names read as a pair, and resting on either end rings
// the other. Silence is success: a row that
// worked says nothing more than its sentence. While the call runs a spinner
// and the clock hold the pointer's slot. The row lives on its work fold's
// rail (work.tsx), led by the tool's glyph; the pointer and the chevron wait
// for the hover. Open, a hairline card under it draws the executor boundary. Human: the sentence stays the head, the card
// adds what it lacks of the request — built from the call's arguments in
// the channel's own idiom — then the response rendered as it reads, its
// stamp beside its state. Agent: the call indented as the model made it,
// then the exact string the model received, stamp line and all. Nothing is
// filled.
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Icons } from "@/lib/icons";
import { State } from "@/components/app/state";
import { Button } from "@/components/ui/button";
import { Menu, copyItem, type MenuItem } from "@/components/app/menu";
import {
  argsOf,
  callOf,
  envelopeOf,
  pointerOf,
  refsOf,
  sentenceOf,
  sizeOf,
  stillRunning,
  targetsOf,
  type Attachment,
  type Entry,
  type Installing,
} from "@/lib/chat-stream";
import { usePrefs } from "@/lib/prefs";
import { cn } from "@/lib/utils";
import { destOf, handOff } from "@/lib/hand-off";
import { PointerChip, anchorId, useLitRow, usePointers } from "./pointers";
import { InputBand, RequestCard, Segments } from "./request";
import { ToolGlyph } from "./tool-icons";
import { FromStep, Node, TimeBar, useWork } from "./rail";
import { Clamp, outcomeOf, readResponse } from "./responses";
import { useOpenFiles } from "./tools/kit";

type Tool = Extract<Entry, { kind: "tool" }>;

/** Seconds since the call opened, to a tenth: ticking while it runs, frozen at
 *  the result's landing once it has, null for a row that carries no stamps. */
export function useElapsed(startedAt: number | undefined, endedAt: number | undefined, running: boolean): string | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running || startedAt === undefined) return;
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [running, startedAt]);
  if (startedAt === undefined) return null;
  const end = endedAt ?? (running ? now : undefined);
  return end === undefined ? null : seconds(end - startedAt);
}

/** A span of milliseconds as the transcript writes it: `2.3s`, and `1m 12s` from a minute on. */
export function seconds(ms: number): string {
  const whole = Math.max(0, ms) / 1000;
  if (whole < 60) return `${whole.toFixed(1)}s`;
  return `${Math.floor(whole / 60)}m ${Math.floor(whole % 60)}s`;
}

export function Step({
  entry,
  busy,
  onOpenFile,
  awaited = false,
  defaultOpen = false,
}: {
  entry: Tool;
  /** Start with the card open: a step shown on its own (the pointer tree's stage). */
  defaultOpen?: boolean;
  busy: boolean;
  /** The call stopped for the user's say before it ran — the pause after it on the rail. */
  awaited?: boolean;
  /** Open a staged file a response names, in the file viewer. */
  onOpenFile?: (file: Attachment) => void;
}) {
  const prefs = usePrefs();
  const agent = prefs.view === "agent";
  const [open, setOpen] = useState(defaultOpen);
  // A row that mounted while its call ran was watched live: its ✓ (or ✕)
  // settles in when the result lands. A row read back from history just
  // shows its mark.
  const [watched] = useState(entry.result === undefined && busy);
  // A jump to this step opens it until the reader toggles it again: the
  // jump's serial is remembered on that toggle, so nothing is set in an effect.
  const [dismissed, setDismissed] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const { target, hidden } = usePointers();
  // A call the agent did not wait for has only answered that it runs: its row stays on the
  // wire, whatever the turn does, until its real result takes that answer's place.
  const apart = entry.result !== undefined && stillRunning(entry.result);
  const pending = entry.result === undefined || apart;
  // A call that stopped for the user's say is done waiting once the say came:
  // it re-runs as its own row, so this one never gets a result and must not
  // read as still on the wire while the rest of the turn streams.
  const running = apart || (pending && busy && !awaited);
  const { hash, kind, body } = pointerOf(entry.result ?? "");
  const stamp = hash && kind ? `${kind}#${hash}` : null;
  const envelope = pending ? null : envelopeOf(body);
  const failed = envelope !== null && !envelope.ok;
  const refs = refsOf(entry.args);
  const targets = targetsOf(entry.name, entry.args);
  // What this row references — refs it cites, or the pointers a kernel syscall
  // acts on — so hovering the referenced result's own chip rings this row.
  const lit = useLitRow(hash, [...refs, ...targets]);
  const sentence = sentenceOf(entry.name, entry.args, running);
  // The row reads the reason the call carried first — why the agent made it —
  // and falls back to the sentence only for a call that carried none.
  const reason = typeof argsOf(entry.args).reason === "string" ? String(argsOf(entry.args).reason).trim() : "";
  const work = useWork();
  const own = work?.links.get(entry) ?? [];
  const hovered = work?.hovered ?? null;
  const related =
    (work?.picked != null && work.picked === entry) ||
    (hovered !== null &&
    hovered !== entry &&
    (own.some((l) => l.from === hovered) || (work?.links.get(hovered) ?? []).some((l) => l.from === entry)));
  const number = work?.order.get(entry) ?? (hash !== null ? (work?.numbers.get(hash) ?? null) : null);
  const cited = [...new Set([...refs, ...targets])];
  // A fold's row counts the steps its block hides now — none once it is unfolded.
  const hides = entry.name === "fold" && hash !== null ? [...hidden.values()].filter((f) => f.block === hash).length : 0;
  const outcome = pending ? "" : hides ? `${hides} folded` : outcomeOf(entry.name, body, failed);
  const elapsed = useElapsed(entry.startedAt, entry.endedAt, running);
  // Under a tenth of a second says so, instead of a 0.0s that reads as nothing.
  const took = elapsed === "0.0s" ? "<0.1s" : (elapsed ?? "");
  const reading = pending ? null : readResponse({ name: entry.name, body, failed, args: entry.args, onOpenFile });
  useOpenFiles(reading?.files, onOpenFile, watched);
  const [view, setView] = useState<string | null>(null);
  const current = reading?.views.find((v) => v.key === view) ?? reading?.views[0];
  const jumped = hash !== null && target?.hash === hash && target.n > dismissed;
  const expanded = (open || jumped) && !pending;

  useEffect(() => {
    if (jumped) ref.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [jumped, target?.n]);

  // The hand-off: a call watched live that put something on a page (a memory,
  // a reminder, a live subscription, an installed service) — or took one back
  // (a recall) — flies a chip between this row's node and that page's rail
  // icon, once, when its result lands.
  const node = useRef<HTMLSpanElement>(null);
  const flown = useRef(false);
  useEffect(() => {
    if (!watched || pending || failed || flown.current || !node.current) return;
    flown.current = true;
    let rec: Record<string, unknown> | null = null;
    try {
      const parsed = JSON.parse(body);
      // A list reply, a batch's rows, rides as {rows} so a destination can read it.
      rec = Array.isArray(parsed) ? { rows: parsed } : parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      rec = null;
    }
    const args = entry.args && typeof entry.args === "object" ? (entry.args as Record<string, unknown>) : {};
    const where = destOf(entry.name, args, rec);
    if (!where) return;
    const words = sentence.rest.map((p) => p.text).join("").trim().replace(/^[,·\s]+/, "");
    handOff({ at: node.current.firstElementChild ?? node.current, label: words.length > 40 ? `${words.slice(0, 39)}…` : words || entry.name, ...where });
  }, [watched, pending, failed, body, entry.name, entry.args, sentence.rest]);

  // Copies what is shown: the model's exact text in the Agent view, the body
  // without its stamp in the Human one.
  const copy = () =>
    navigator.clipboard
      .writeText(agent ? (entry.result ?? "") : body)
      .then(() => toast.success("Response copied"))
      .catch(() => toast.error("Couldn't copy — the clipboard was refused"));

  const toggle = () => {
    if (jumped) setDismissed(target?.n ?? 0);
    setOpen(!expanded);
  };

  // A right click on the row: open or close it as a click does, then copy
  // what the call sent (as JSON, or as curl when the world kept one), what came
  // back, and its pointer.
  const stepMenu: MenuItem[] = [
    ...(pending ? [] : [{ label: expanded ? "Collapse" : "Expand", primary: true, onSelect: toggle }]),
    "rule",
    copyItem("Copy input", JSON.stringify(entry.args ?? {}, null, 2)),
    ...(entry.curl ? [copyItem("Copy as curl", entry.curl, "curl")] : []),
    ...(pending ? [] : [{ label: "Copy output", onSelect: () => void copy() }]),
    ...(stamp ? [copyItem("Copy pointer", stamp)] : []),
  ];

  return (
    <div ref={ref} id={hash ? anchorId(hash) : undefined} className="relative scroll-mt-16">
      {jumped ? (
        <span key={target?.n} className="pointer-flash pointer-events-none absolute -inset-x-2 inset-y-0 rounded-md" aria-hidden />
      ) : lit ? (
        <span className="pointer-events-none absolute -inset-x-2 inset-y-0 rounded-md ring-1 ring-foreground/15" aria-hidden />
      ) : null}
      {/* The row on the timeline: the node, then two lines. The sentence the
          agent wrote for the call, at reading size; under it, quietly, which
          step it is, how it came out, how long it took, and the steps it drew
          from. A time bar at the right only when time is worth seeing; the
          chevron on hover. */}
      <Menu label="Step" items={stepMenu}>
        <div
          className={cn(
            "group/step -mx-2 flex items-start gap-2 rounded-lg px-2 py-2 transition-colors hover:bg-wash",
            // Resting on a step lights the steps it came from and the ones it led to.
            related && "bg-wash ring-1 ring-foreground/15 ring-inset",
          )}
          onClick={pending ? undefined : toggle}
          onMouseEnter={() => work?.hover(entry)}
          onMouseLeave={() => work?.hover(null)}
        >
          <span ref={node} className="contents">
            <Node state={running ? "running" : failed ? "failed" : "idle"}>
              {running ? (
                <>
                  <ToolGlyph name={entry.name} className="size-3 shrink-0 text-foreground" />
                  <span className="sr-only">running</span>
                </>
              ) : (
                <ToolGlyph
                  name={entry.name}
                  className={cn(
                    "size-3 shrink-0",
                    failed ? "text-danger" : "text-muted-foreground",
                    watched && entry.name === "Spawn" && "draw",
                  )}
                />
              )}
            </Node>
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <Button
                variant="ghost"
                onClick={(event) => {
                  event.stopPropagation();
                  toggle();
                }}
                disabled={pending}
                aria-expanded={expanded}
                className="h-5.5 min-w-0 shrink justify-start overflow-hidden rounded-none px-0 py-0 text-ui font-normal text-foreground hover:bg-transparent disabled:opacity-100"
              >
                {agent ? (
                  <span className="min-w-0 truncate font-mono text-ui">{callOf(entry.name, entry.args)}</span>
                ) : (
                  <span
                    className={cn("min-w-0 truncate", running && "shimmer-text")}
                    title={reason ? `${sentence.verb} ${sentence.rest.map((p) => p.text).join("")}` : undefined}
                  >
                    {reason ? reason : null}
                    {reason ? null : <>{sentence.verb} </>}
                    {reason
                      ? null
                      : sentence.rest.map((part, i) =>
                          part.face === "id" ? (
                            <span key={i} className="font-mono text-ui">
                              {part.text}
                            </span>
                          ) : (
                            <span key={i} className={cn(part.face !== "ink" && !running && "text-muted-foreground")}>
                              {part.text}
                            </span>
                          ),
                        )}
                  </span>
                )}
              </Button>
              {/* The result's own pointer: on hover only. */}
              {stamp && !expanded ? (
                <span className={cn("shrink-0", !lit && !jumped && "opacity-0 group-hover/step:opacity-100 focus-within:opacity-100")}>
                  <PointerChip pointer={stamp} own />
                </span>
              ) : null}
            </div>
            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              {number !== null ? <span className="text-faint tabular-nums">Step {number}</span> : null}
              {number !== null ? <Dot /> : null}
              {running && entry.installing?.length ? (
                <InstallProgress steps={entry.installing} removing={entry.name === "uninstall"} />
              ) : running ? (
                <span className="packet w-12" aria-hidden />
              ) : pending ? (
                <span className="text-faint">{awaited ? "Waited for you" : "No result"}</span>
              ) : (
                <span key={outcome} className={cn("inline-flex min-w-0 items-center gap-1", watched && "swap-in")}>
                  <span className={cn("truncate", failed && "text-danger")}>{outcome}</span>
                  {/* What the judge said of the citation: the documentation supports the reason, or not. */}
                  {entry.judgment && entry.judgment.support !== "unjudged" ? (
                    <span className="shrink-0 text-faint" title="the judge's word on the cited documentation">
                      · {entry.judgment.support.replace("_", " ")} {entry.judgment.probability.toFixed(2)}
                    </span>
                  ) : null}
                  {/* The judge's word on each document, when the call cited more than one. */}
                  {entry.judgment && Object.keys(entry.judgment.documents ?? {}).length > 1
                    ? Object.entries(entry.judgment.documents ?? {}).map(([pointer, told]) => (
                        <span key={pointer} className={cn("shrink-0", told.support === "does_not" ? "text-danger" : "text-faint")} title={`${pointer}: the judge's word on this document`}>
                          · {pointer} {told.support.replace("_", " ")} {told.probability.toFixed(2)}
                        </span>
                      ))
                    : null}
                  {/* The reason graded against the call: saying one thing and doing another shows here. */}
                  {entry.judgment?.reason && entry.judgment.reason !== "unjudged" ? (
                    <span className={cn("shrink-0", entry.judgment.reason === "fails" ? "text-danger" : "text-faint")} title="the judge's word on the reason: does it say what the call does">
                      · reason {entry.judgment.reason}
                      {entry.judgment.reason_strength != null ? ` ${entry.judgment.reason_strength.toFixed(2)}` : ""}
                    </span>
                  ) : null}
                  {/* Each other citation's answer: the question it took, and whether it held. */}
                  {(entry.judgment?.links ?? [])
                    .filter((l) => l.answer !== "unjudged")
                    .map((l) => (
                      <span key={`${l.question}:${l.pointer}`} className="shrink-0 text-faint" title={`${l.pointer}: ${l.question}`}>
                        · {l.question} {l.answer}
                      </span>
                    ))}
                </span>
              )}
              {took ? (
                <>
                  <Dot />
                  <span className="text-faint tabular-nums">{took}</span>
                </>
              ) : null}
              {/* The steps this one drew from, by number: the results it cites
                  and the pointers a kernel syscall acts on. */}
              {/* A retry of a call that failed, a file another step staged:
                  read off the call itself, by the fold's step numbers. */}
              {!agent
                ? own.map((l, i) => (
                    <span key={i} className="contents">
                      <Dot />
                      <span className={l.kind === "retry" ? "text-warning" : "text-info"}>
                        {l.kind === "retry" ? `retries step ${l.n}` : `file from step ${l.n}`}
                      </span>
                    </span>
                  ))
                : null}
              {!agent && cited.length > 0 ? (
                <>
                  <Dot />
                  <span className="flex shrink-0 items-center gap-1 text-faint">
                    from
                    {cited.map((r) => (
                      <FromStep key={r} pointer={r} links={entry.judgment?.links} />
                    ))}
                  </span>
                </>
              ) : null}
            </div>
          </div>
          <span className="mt-2 flex shrink-0">
            <TimeBar startedAt={entry.startedAt} endedAt={entry.endedAt} tone={running ? "live" : failed ? "danger" : "dim"} />
          </span>
          {pending ? (
            <span className="w-6 shrink-0" />
          ) : (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={(event) => {
                event.stopPropagation();
                toggle();
              }}
              aria-label={expanded ? "Hide the card" : "Show the card"}
              className={cn(
                "mt-1 shrink-0 text-faint hover:bg-transparent hover:text-muted-foreground",
                !expanded && "opacity-0 group-hover/step:opacity-100 focus-visible:opacity-100",
              )}
            >
              <Icons.Disclose
                className={cn("size-4 transition-transform motion-reduce:transition-none", expanded && "rotate-180")}
                aria-hidden
              />
            </Button>
          )}
        </div>
      </Menu>
      {expanded ? (
        // The card hangs under its own sentence: 32px in (the node and its
        // gap), 4px below the row, 12px before the next.
        <div className="unfold mt-1 mb-3 ml-8 overflow-hidden rounded-lg border border-border bg-card shadow-card">
          {/* The input, as the channel would show it — or, for the agent, the
              call as the model made it. */}
          {agent ? (
            <InputBand label="Call" flush>
              <pre className="max-h-[26rem] overflow-auto bg-inset px-3 py-3 font-mono text-ui leading-5 break-words whitespace-pre-wrap text-foreground">
                {callOf(entry.name, entry.args, true)}
              </pre>
            </InputBand>
          ) : (
            <RequestCard name={entry.name} args={entry.args} curl={entry.curl} />
          )}
          {/* The output band: the verdict in the channel's words and its size;
              at the right the views it reads in, copy, and the result's
              pointer — the one place it is shown. */}
          <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1 border-t border-border bg-inset/60 px-3 py-1 text-xs text-muted-foreground">
            {agent || !reading ? (
              <State state={failed ? "error" : "ok"} label={failed ? envelope?.error : "ok"} className="text-xs" />
            ) : (
              reading.status
            )}
            <span className="tabular-nums">{sizeOf(body.length)}</span>
            <span className="flex-1" />
            {!agent && reading && reading.views.length > 1 ? (
              <Segments
                value={current?.key ?? ""}
                onChange={setView}
                options={reading.views.map((v) => ({ value: v.key, label: v.label }))}
              />
            ) : null}
            <Button variant="ghost" size="icon-xs" onClick={copy} aria-label="Copy the result" className="text-muted-foreground">
              <Icons.Copy />
            </Button>
            {stamp ? <PointerChip pointer={stamp} own /> : null}
          </div>
          {/* Human: the result in the shape it came back in. Agent: the string
              the model received, verbatim — stamp line and all. */}
          {agent ? (
            <pre className="max-h-[26rem] overflow-auto border-t border-border px-3 py-3 font-mono text-ui leading-5 break-words whitespace-pre-wrap text-muted-foreground">
              {entry.result || "empty"}
            </pre>
          ) : current ? (
            <div className={cn("border-t border-border", !current.flush && "px-3 py-3")}>
              <Clamp key={current.key} long={current.long}>
                {current.render()}
              </Clamp>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** The quiet separator on a step's meta line. */
/** A running install's or uninstall's batch: a bar of the services ended, how many of all,
 *  the one on the wire now, and how many were refused. */
function InstallProgress({ steps, removing }: { steps: Installing[]; removing?: boolean }) {
  const total = steps[0]?.total ?? 0;
  const ended = steps.filter((s) => s.state !== "started").length;
  const now = steps.find((s) => s.state === "started");
  const refused = steps.filter((s) => s.state === "refused").length;
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span
        className="relative h-1 w-16 shrink-0 overflow-hidden rounded-full bg-wash"
        role="progressbar"
        aria-label={removing ? "Services removed" : "Services installed"}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={ended}
      >
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-foreground transition-[width] duration-200 motion-reduce:transition-none"
          style={{ width: `${total ? (ended / total) * 100 : 0}%` }}
        />
      </span>
      <span className="tabular-nums">
        {ended} of {total}
      </span>
      {now ? (
        <>
          <Dot />
          <span className="shimmer-text min-w-0 truncate">{now.name}</span>
        </>
      ) : null}
      {refused ? (
        <>
          <Dot />
          <span className="text-danger">{refused} refused</span>
        </>
      ) : null}
    </span>
  );
}

function Dot() {
  return (
    <span className="text-line" aria-hidden>
      ·
    </span>
  );
}
