"use client";

// A run review: one chat read back as the work it was. The outcome first (for
// installs: how many went in, on the first try or after retries, and which
// could not); then the story in the agent's own words, each chapter's steps
// under it, every step saying where it came from; then, beside it, the detail
// of whatever is picked. Picking a step lights the steps it came from and led
// to and fades the rest by colour, never by opacity, so faded text still
// reads. Read off the chat's own entries (lib/run-review.ts): no endpoint of
// its own.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icons } from "@/lib/icons";
import { readChat } from "@/lib/agent-stream";
import type { Entry } from "@/lib/chat-stream";
import { pathTo, readRun, related, type Fate, type Link as RunLink, type LinkKind, type Run, type Step } from "@/lib/run-review";
import { cn } from "@/lib/utils";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { CountBadge } from "@/components/app/count-badge";
import { EmptyState, ErrorState } from "@/components/app/empty-state";
import { SkeletonBody } from "@/components/app/page-skeleton";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fold, settle } from "./console";
import { PointerTreeView } from "./pointer-tree";
import { ToolGlyph } from "./tool-icons";
import { useSameEntries } from "./work";

const SHOW = 4;
const FATES: Record<Fate, { label: string; dot: string; bar: string }> = {
  first: { label: "First try", dot: "bg-success", bar: "bg-success" },
  retry: { label: "After retries", dot: "bg-warning", bar: "bg-warning" },
  refused: { label: "Not installable", dot: "bg-danger", bar: "bg-danger" },
};
const KIND_WORD: Record<LinkKind, string> = { retry: "retry", file: "file", fold: "set aside", cites: "uses" };
const CAME_FROM: Record<LinkKind, string> = { retry: "tries again after", file: "installs the file staged by", fold: "sets aside the result of", cites: "uses a result from" };
const LED_TO: Record<LinkKind, string> = { retry: "was retried by", file: "was installed by", fold: "was set aside by", cites: "was used by" };
const TONE_TEXT = { ok: "", warn: "text-warning", bad: "text-danger" } as const;

/** The page, or the chat's Tool of Thoughts pane when it is given a close: reads
 *  the chat the console reads, then draws the review. */
export function RunReview({ chat, onClose }: { chat: string; onClose?: () => void }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const control = new AbortController();
    readChat(chat, control.signal)
      .then((events) => setEntries(settle(events.reduce(fold, []))))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => control.abort();
  }, [chat]);
  if (error)
    return (
      <Frame chat={chat} onClose={onClose} title="Tool of Thoughts">
        <PageBody>
          <ErrorState title="Couldn't read this chat." message={error} />
        </PageBody>
      </Frame>
    );
  if (!entries)
    return (
      <Frame chat={chat} onClose={onClose} title="Tool of Thoughts">
        <PageBody enter={false}>
          <SkeletonBody shape="detail" />
        </PageBody>
      </Frame>
    );
  return <RunReviewView chat={chat} entries={entries} onClose={onClose} />;
}

/** The review's frame: its own page with a way back to the chat, or a pane
 *  beside the chat (a div, the chat being the page) with a close. */
function Frame({
  chat,
  onClose,
  title,
  meta,
  extra,
  children,
}: {
  chat: string;
  onClose?: () => void;
  title: React.ReactNode;
  meta?: string;
  /** A control of the review's own, beside the close. */
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  const header = (
    <PageHeader
      compact={!!onClose}
      back={onClose ? undefined : { href: `/chat/${encodeURIComponent(chat)}`, label: "Chat" }}
      title={title}
      meta={meta}
      actions={
        extra || onClose ? (
          <span className="flex items-center gap-1">
            {extra}
            {onClose ? (
              <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close Tool of Thoughts" className="text-muted-foreground">
                <Icons.Close aria-hidden />
              </Button>
            ) : null}
          </span>
        ) : null
      }
    />
  );
  return onClose ? (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto">
      {header}
      {children}
    </div>
  ) : (
    <Page>
      {header}
      {children}
    </Page>
  );
}

export function RunReviewView({ chat, entries: all, onClose }: { chat: string; entries: Entry[]; onClose?: () => void }) {
  // Words still streaming are not in the review: thinking never, an answer once it is whole.
  // So a turn's tokens rebuild nothing here, the tree's layout included; a step does.
  const entries = useSameEntries(all.filter((e) => e.kind !== "thinking" && !(e.kind === "answer" && e.live)));
  const run = useMemo(() => readRun(entries), [entries]);
  const [pick, setPick] = useState<{ step: number } | { service: string } | null>(null);
  const [filter, setFilter] = useState<Fate | null>(null);
  const [view, setView] = useState("tree");
  /** The tree over the whole window; its own Esc or its shrink button brings it back. */
  const [full, setFull] = useState(false);
  const [opened, setOpened] = useState<Set<number>>(new Set());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && setPick(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const firstAsk = run.chapters.find((c) => c.kind === "ask")?.text.split(/\r?\n/)[0]?.trim() || "Run review";
  const picked = pick && "step" in pick ? pick.step : null;
  const near = useMemo(() => (picked ? related(run, picked) : new Set<number>()), [run, picked]);
  // Picking a step opens every chapter that hides part of its path.
  const open = useMemo(() => {
    if (!picked) return opened;
    const next = new Set(opened);
    for (const n of [picked, ...near]) next.add(run.steps[n - 1]!.chapter);
    return next;
  }, [opened, picked, near, run.steps]);

  const go = (n: number) => {
    setView("story");
    setPick({ step: n });
    requestAnimationFrame(() => document.getElementById(`review-step-${n}`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
  };

  const failed = run.steps.filter((s) => s.tone === "bad").length;
  const installed = run.services.filter((s) => s.fate !== "refused").length;
  const by = (f: Fate) => run.services.filter((s) => s.fate === f);

  return (
    <Frame
      chat={chat}
      onClose={onClose}
      // The ask names the run: up to two lines, so the point isn't cut mid-word.
      title={<span className="line-clamp-2 whitespace-normal">{firstAsk}</span>}
      extra={
        view === "tree" && run.steps.length ? (
          <Button variant="ghost" size="icon-sm" onClick={() => setFull(true)} aria-label="Show the tree full screen" title="Full screen" className="text-muted-foreground">
            <Icons.Enlarge aria-hidden />
          </Button>
        ) : null
      }
      meta={`Tool of Thoughts · ${run.turns} turn${run.turns === 1 ? "" : "s"} · ${run.steps.length} step${run.steps.length === 1 ? "" : "s"}${failed ? ` · ${failed} failed` : ""}`}
    >
      {/* In the pane the body starts close under its title (24px), as a panel does. */}
      <PageBody className={cn("@container", onClose && "pt-6")}>
        {!run.steps.length ? (
          <EmptyState title="Nothing ran in this chat yet" description="A run review shows the steps the agent took. Ask for something that needs a tool." />
        ) : (
          <>
            {run.services.length ? (
              <section aria-label="Outcome" className="rounded-lg bg-card p-5 shadow-card">
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="type-h2 text-foreground">{installed} installed</span>
                  <span className="text-ui text-muted-foreground">of {run.services.length} services tried</span>
                </p>
                <div className="mt-4 mb-3 flex h-1.5 gap-1 overflow-hidden rounded-full" role="img" aria-label={`${by("first").length} on the first try, ${by("retry").length} after retries, ${by("refused").length} not installable`}>
                  {(["first", "retry", "refused"] as Fate[]).map((f) => (
                    <span key={f} className={cn("bar-grow h-full", FATES[f].bar)} style={{ flex: by(f).length }} />
                  ))}
                </div>
                <div role="group" aria-label="Services by outcome" className="flex flex-wrap gap-1">
                  {(["first", "retry", "refused"] as Fate[]).map((f) => (
                    <Button
                      key={f}
                      size="sm"
                      variant={filter === f ? "secondary" : "ghost"}
                      aria-pressed={filter === f}
                      onClick={() => {
                        setFilter(filter === f ? null : f);
                        setView("services");
                      }}
                    >
                      <span className={cn("size-2 rounded-full", FATES[f].dot)} aria-hidden />
                      {FATES[f].label}
                      <CountBadge value={by(f).length} active={filter === f} />
                    </Button>
                  ))}
                </div>
              </section>
            ) : null}

            {/* The tree takes the whole width and opens its own stage; the story and
                the services keep the detail beside them once the review itself is
                wide enough (a container query, so a narrow pane stacks it). */}
            <div className={cn("grid grid-cols-[minmax(0,1fr)] items-start gap-8", run.services.length && "mt-8", view !== "tree" && "@3xl:grid-cols-[minmax(0,1fr)_340px]")}>
              <Tabs value={view} onValueChange={(v) => { setView(v); setPick(null); }} className="min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <TabsList>
                    <TabsTrigger value="tree">Tree</TabsTrigger>
                    <TabsTrigger value="story">Story</TabsTrigger>
                    {run.services.length ? <TabsTrigger value="services">Services</TabsTrigger> : null}
                  </TabsList>
                  {/* A tip, so only where it fits on the tabs' line; narrow, the tabs stand alone. */}
                  <span className="ml-auto hidden text-xs text-muted-foreground @2xl:inline">
                    {view === "tree" ? "Pick anything to see it on its own. Esc closes." : "Pick a step to see what led to it. Esc clears."}
                  </span>
                </div>
                <TabsContent value="story" className="pt-3">
                  <Story run={run} picked={picked} near={near} open={open} onOpen={(c) => setOpened(new Set(open).add(c))} onPick={(n) => setPick({ step: n })} />
                </TabsContent>
                <TabsContent value="tree" className="pt-4">
                  <PointerTreeView entries={entries} chat={chat} full={full} onFull={setFull} />
                </TabsContent>
                {run.services.length ? (
                  <TabsContent value="services" className="pt-1">
                    <Services run={run} filter={filter} onAll={() => setFilter(null)} picked={pick && "service" in pick ? pick.service : null} onPick={(s) => setPick({ service: s })} />
                  </TabsContent>
                ) : null}
              </Tabs>
              {view !== "tree" ? (
                <aside aria-label="Details" aria-live="polite" className="rounded-lg border border-border bg-card p-4 shadow-card @3xl:sticky @3xl:top-24 @3xl:max-h-[calc(100dvh-8rem)] @3xl:overflow-y-auto">
                  <Detail run={run} pick={pick} onGo={go} onClear={() => setPick(null)} />
                </aside>
              ) : null}
            </div>
          </>
        )}
      </PageBody>
    </Frame>
  );
}

function linkWords(run: Run, s: Step): string[] {
  const of = (k: LinkKind) => s.links.filter((l) => l.kind === k);
  const steps = (ls: RunLink[]) => {
    const ns = [...new Set(ls.map((l) => l.from))].sort((a, b) => a - b);
    return ns.length > 1 && ns[ns.length - 1]! - ns[0]! === ns.length - 1 ? `steps ${ns[0]} to ${ns[ns.length - 1]}` : `step${ns.length > 1 ? "s" : ""} ${ns.slice(0, 3).join(", ")}${ns.length > 3 ? ` +${ns.length - 3}` : ""}`;
  };
  const out: string[] = [];
  if (of("retry").length) out.push(`retries ${steps(of("retry"))}`);
  if (of("file").length) out.push(`file from ${steps(of("file"))}`);
  if (of("fold").length) out.push(`sets aside ${steps(of("fold"))}`);
  if (of("cites").length) out.push(`uses ${steps(of("cites"))}`);
  return out;
}

function reasonOf(s: Step): string {
  const a = s.entry.args && typeof s.entry.args === "object" ? (s.entry.args as Record<string, unknown>) : {};
  return typeof a.reason === "string" && a.reason.trim() ? a.reason.trim() : s.entry.name;
}

function Story({ run, picked, near, open, onOpen, onPick }: { run: Run; picked: number | null; near: Set<number>; open: Set<number>; onOpen: (c: number) => void; onPick: (n: number) => void }) {
  const lens = picked !== null;
  return (
    <ol className="relative">
      {run.chapters.map((ch, c) => {
        const lit = !lens || ch.steps.some((n) => n === picked || near.has(n));
        const many = ch.steps.length > SHOW + 1 && !open.has(c);
        const shown = many ? ch.steps.slice(0, SHOW) : ch.steps;
        return (
          <li key={c} className="relative grid grid-cols-[22px_minmax(0,1fr)] gap-x-2 py-3 before:absolute before:top-0 before:bottom-0 before:left-[10.5px] before:w-px before:bg-border first:before:top-6 last:before:bottom-[calc(100%-24px)]">
            <span
              className={cn(
                "relative z-10 mt-px grid size-5.5 place-items-center rounded-full border [&_svg]:size-3",
                ch.kind === "ask" ? "border-foreground bg-foreground text-background" : ch.kind === "answer" ? "border-success bg-success text-background" : "border-border bg-background text-muted-foreground",
                lens && !lit && "border-border bg-secondary text-faint",
              )}
              aria-hidden
            >
              {ch.kind === "ask" ? <Icons.User /> : ch.kind === "answer" ? <Icons.Check /> : <ToolGlyph name={run.steps[(ch.steps[0] ?? 1) - 1]?.entry.name ?? "bash"} />}
            </span>
            <div className="min-w-0">
              {ch.kind === "ask" ? <p className={cn("text-xs text-muted-foreground", lens && !lit && "text-faint")}>You · turn {ch.turn}</p> : null}
              {ch.kind === "answer" ? <p className="text-xs text-muted-foreground">Answer</p> : null}
              <p className={cn("max-w-prose text-ui leading-6 whitespace-pre-line", ch.kind === "say" ? "text-foreground" : "text-foreground", lens && !lit && "text-faint", !ch.text && "text-muted-foreground")}>
                {ch.text ? (ch.kind === "answer" ? ch.text.split(/\n\n+/)[0] : ch.text) : "Working"}
              </p>
              {ch.steps.length ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  {ch.steps.length} step{ch.steps.length > 1 ? "s" : ""}
                </p>
              ) : null}
              {shown.length ? (
                <div className="mt-2 grid grid-cols-[minmax(0,1fr)]">
                  {shown.map((n) => (
                    <StepRow key={n} run={run} step={run.steps[n - 1]!} state={n === picked ? "me" : near.has(n) ? "path" : lens ? "faded" : "rest"} onPick={onPick} />
                  ))}
                  {many ? (
                    <Button variant="ghost" size="sm" className="-ml-2 w-fit text-muted-foreground" onClick={() => onOpen(c)}>
                      Show {ch.steps.length - SHOW} more steps
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function StepRow({ run, step, state, onPick }: { run: Run; step: Step; state: "me" | "path" | "faded" | "rest"; onPick: (n: number) => void }) {
  const faded = state === "faded";
  const bits = linkWords(run, step);
  return (
    <div id={`review-step-${step.n}`} className="min-w-0 scroll-mt-24">
      <Button
        variant="ghost"
        onClick={() => onPick(step.n)}
        aria-pressed={state === "me"}
        className={cn(
          "-ml-2 h-auto w-[calc(100%+0.5rem)] items-start justify-start gap-2 rounded-lg px-2 py-2 text-left font-normal whitespace-normal",
          state === "me" && "bg-secondary ring-1 ring-foreground/30 hover:bg-secondary",
          state === "path" && "bg-wash ring-1 ring-foreground/15",
        )}
      >
        <span className={cn("grid size-5.5 shrink-0 place-items-center rounded-full border border-border [&_svg]:size-3", step.tone === "bad" ? "border-danger/50 text-danger" : "text-muted-foreground", faded && "text-faint")} aria-hidden>
          <ToolGlyph name={step.entry.name} />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("line-clamp-2 text-ui", faded ? "text-faint" : "text-foreground")}>{reasonOf(step)}</span>
          <span className={cn("mt-px flex flex-wrap items-center gap-x-2 text-xs", faded ? "text-faint" : "text-muted-foreground")}>
            <span className="text-faint">Step {step.n}</span>
            <Dot />
            <span className={cn(!faded && TONE_TEXT[step.tone])}>{step.outcome}</span>
            {bits.map((b, i) => (
              <span key={i} className="contents">
                <Dot />
                <span className={cn(!faded && b.startsWith("retries") && "text-warning")}>{b}</span>
              </span>
            ))}
          </span>
        </span>
      </Button>
      {/* An install's services, one chip each: in, refused, or retried later. */}
      {step.rows.length ? (
        <ul className="mt-1 mb-2 ml-8 flex flex-wrap gap-2" aria-label="Services in this batch">
          {step.rows.map((r) => {
            const svc = run.services.find((s) => s.name === r.name);
            const later = !r.ok && svc?.attempts.some((a) => a.step > step.n && a.ok);
            const tone = r.ok ? "ok" : later ? "warn" : "bad";
            const nth = svc ? svc.attempts.filter((a) => !a.dry && a.step <= step.n).length : 1;
            return (
              <li key={r.name} className={cn("inline-flex h-7 items-center gap-2 rounded-full border border-border bg-card px-2 text-ui shadow-card", faded ? "text-faint" : "text-foreground")}>
                {r.ok ? <Icons.Check className={cn("size-3.5", !faded && "text-success")} aria-hidden /> : later ? <Icons.Retry className={cn("size-3.5", !faded && "text-warning")} aria-hidden /> : <Icons.Close className={cn("size-3.5", !faded && "text-danger")} aria-hidden />}
                {r.name}
                {nth > 1 && !r.dry ? <span className="text-xs text-muted-foreground">try {nth}</span> : null}
                <span className="sr-only">{tone === "ok" ? "installed" : tone === "warn" ? "refused, went in on a later try" : `refused: ${r.message ?? r.refusal}`}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function Dot() {
  return (
    <span className="text-line" aria-hidden>
      ·
    </span>
  );
}

function Services({ run, filter, onAll, picked, onPick }: { run: Run; filter: Fate | null; onAll: () => void; picked: string | null; onPick: (s: string) => void }) {
  const groups: Fate[] = filter ? [filter] : ["refused", "retry", "first"];
  return (
    <div>
      {groups.map((f) => {
        const list = run.services.filter((s) => s.fate === f);
        if (!list.length) return null;
        return (
          <section key={f} aria-label={FATES[f].label}>
            <h2 className="type-h3 mt-5 mb-2 flex items-center gap-2">
              <span className={cn("size-2 rounded-full", FATES[f].dot)} aria-hidden />
              {FATES[f].label}
              <CountBadge value={list.length} />
            </h2>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2">
              {list.map((s) => {
                const real = s.attempts.filter((a) => !a.dry);
                const last = real[real.length - 1] ?? s.attempts[s.attempts.length - 1]!;
                return (
                  <li key={s.name}>
                    <Button
                      variant="ghost"
                      onClick={() => onPick(s.name)}
                      aria-pressed={picked === s.name}
                      className={cn("h-auto w-full flex-col items-start gap-2 rounded-lg border border-border bg-card px-3 py-3 text-left font-normal whitespace-normal shadow-card hover:bg-wash", picked === s.name && "bg-secondary ring-1 ring-foreground/30")}
                    >
                      <span className="w-full truncate text-ui font-medium text-foreground">{s.name}</span>
                      <span className="flex items-center gap-1" role="img" aria-label={`${s.attempts.length} attempt${s.attempts.length > 1 ? "s" : ""}`}>
                        {s.attempts.map((a, i) => (
                          <span key={i} className={cn("size-2 rounded-full", a.dry ? "ring-[1.5px] ring-line ring-inset" : a.ok ? "bg-success" : real.slice(-1)[0] === a ? "bg-danger" : "ring-[1.5px] ring-warning ring-inset")} />
                        ))}
                      </span>
                      <span className="line-clamp-2 text-xs text-muted-foreground">{last.ok ? "Installed" : last.message || last.refusal}</span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {filter ? (
        <Button variant="ghost" size="sm" className="mt-4 -ml-2 text-muted-foreground" onClick={onAll}>
          Show every outcome
        </Button>
      ) : null}
    </div>
  );
}

function Detail({ run, pick, onGo, onClear }: { run: Run; pick: { step: number } | { service: string } | null; onGo: (n: number) => void; onClear: () => void }) {
  if (!pick)
    return (
      <div>
        <h2 className="type-h2">Pick a step or a service</h2>
        <p className="mt-1 text-ui text-muted-foreground">You&rsquo;ll see why it ran, traced back to what you asked, every step it came from and led to, and the call itself.</p>
        <h3 className="label-sm mt-5 mb-2">How steps connect</h3>
        <dl className="grid grid-cols-[80px_minmax(0,1fr)] gap-x-2 gap-y-2 text-ui text-muted-foreground">
          {(["file", "retry", "fold", "cites"] as LinkKind[]).map((k) => (
            <div key={k} className="contents">
              <dt>
                <Kind kind={k} />
              </dt>
              <dd>{{ file: "Installs a file another step prepared.", retry: "Tries again after a step that failed.", fold: "Folds finished results out of the agent's working memory.", cites: "Reads a result another step returned." }[k]}</dd>
            </div>
          ))}
        </dl>
      </div>
    );

  const head = (eyebrow: React.ReactNode) => (
    <div className="flex items-center justify-between gap-2">
      <p className="flex items-center gap-2 text-xs text-muted-foreground">{eyebrow}</p>
      <Button variant="ghost" size="sm" onClick={onClear} className="text-muted-foreground">
        Clear
      </Button>
    </div>
  );

  if ("service" in pick) {
    const s = run.services.find((x) => x.name === pick.service);
    if (!s) return null;
    const fails = s.attempts.filter((a) => !a.dry && !a.ok).length;
    return (
      <div>
        {head(
          <>
            <ToolGlyph name="install" className="size-3.5" /> Service
          </>,
        )}
        <h2 className="type-h2 mt-1">{s.name}</h2>
        <StateLine tone={s.fate === "refused" ? "bad" : s.fate === "retry" ? "warn" : "ok"}>
          {s.fate === "refused" ? "Not installable" : s.fate === "retry" ? `Installed after ${fails} failed tr${fails > 1 ? "ies" : "y"}` : "Installed on the first try"}
        </StateLine>
        <h3 className="label-sm mt-5 mb-2">Attempts</h3>
        <ol className="grid gap-1">
          {s.attempts.map((a, i) => (
            <li key={i}>
              <Button variant="ghost" onClick={() => onGo(a.step)} className="-ml-2 h-auto w-[calc(100%+0.5rem)] flex-col items-start gap-0 px-2 py-2 text-left font-normal whitespace-normal">
                <span className="text-ui text-foreground">
                  {a.dry ? "Dry run" : `Try ${s.attempts.filter((x) => !x.dry).indexOf(a) + 1}`}: {a.ok ? (a.dry ? "checks out" : "installed") : "refused"} · step {a.step}
                </span>
                {a.message ? <span className="text-xs text-muted-foreground">{a.message}</span> : null}
              </Button>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  const step = run.steps[pick.step - 1];
  if (!step) return null;
  const ask = [...run.chapters.slice(0, step.chapter + 1)].reverse().find((c) => c.kind === "ask");
  const path = pathTo(run, step.n);
  const ins = step.links;
  const outs = run.outputs.get(step.n) ?? [];
  return (
    <div>
      {head(
        <>
          <ToolGlyph name={step.entry.name} className="size-3.5" />
          {step.entry.name} · step {step.n}
        </>,
      )}
      <h2 className="type-h2 mt-1">{reasonOf(step)}</h2>
      <StateLine tone={step.tone}>{step.outcome}</StateLine>

      <h3 className="label-sm mt-5 mb-2">Why it ran</h3>
      <ol className="relative grid gap-1 before:absolute before:top-2.5 before:bottom-2.5 before:left-[7px] before:w-px before:bg-border">
        <li className="relative grid grid-cols-[15px_minmax(0,1fr)] gap-2">
          <span className="relative z-10 mt-1 size-3.5 rounded-full bg-muted-foreground" aria-hidden />
          <span className="text-ui text-foreground">You asked &ldquo;{(ask?.text ?? "").slice(0, 90)}{(ask?.text.length ?? 0) > 90 ? "…" : ""}&rdquo;</span>
        </li>
        {path.map((p) => (
          <li key={p.n} className="relative grid grid-cols-[15px_minmax(0,1fr)] gap-2">
            <span className={cn("relative z-10 mt-1 size-3.5 rounded-full border", p.n === step.n ? "border-foreground bg-foreground" : "border-line bg-card")} aria-hidden />
            {p.n === step.n ? (
              <span className="text-ui">
                <b className="font-semibold">This step</b>
                {p.kind ? <span className="block text-xs text-muted-foreground">{CAME_FROM[p.kind]} the step above</span> : null}
              </span>
            ) : (
              <Button variant="ghost" onClick={() => onGo(p.n)} className="-mx-2 h-auto flex-col items-start gap-0 px-2 py-1 text-left font-normal whitespace-normal">
                <span className="text-ui text-foreground">{reasonOf(run.steps[p.n - 1]!)}</span>
                {p.kind ? <span className="text-xs text-muted-foreground">{CAME_FROM[p.kind]} the step above</span> : null}
              </Button>
            )}
          </li>
        ))}
      </ol>

      <h3 className="label-sm mt-5 mb-2">Connections</h3>
      <div className="relative pl-4 before:absolute before:top-3.5 before:bottom-3.5 before:left-1.5 before:w-px before:bg-border">
        <p className="mb-1 text-xs text-muted-foreground">{ins.length ? `Came from ${ins.length}` : "Came straight from your message"}</p>
        <Branches run={run} links={ins} words={CAME_FROM} onGo={onGo} />
        <p className="relative my-2 rounded-md bg-secondary px-2 py-2 text-ui font-medium before:absolute before:top-1/2 before:-left-[16px] before:size-2.5 before:-translate-y-1/2 before:rounded-full before:bg-foreground">This step</p>
        <p className="mb-1 text-xs text-muted-foreground">{outs.length ? `Led to ${outs.length}` : "Nothing used it after"}</p>
        <Branches run={run} links={outs} words={LED_TO} onGo={onGo} />
      </div>

      <h3 className="label-sm mt-5 mb-2">The call</h3>
      <details className="rounded-md bg-inset">
        <summary className="cursor-pointer px-3 py-2 text-ui text-muted-foreground hover:text-foreground">Arguments</summary>
        <pre className="max-h-60 overflow-auto px-3 pb-3 font-mono text-xs leading-5 break-words whitespace-pre-wrap text-muted-foreground">{JSON.stringify(step.entry.args, null, 2)}</pre>
      </details>
      <details className="mt-2 rounded-md bg-inset">
        <summary className="cursor-pointer px-3 py-2 text-ui text-muted-foreground hover:text-foreground">Result</summary>
        <pre className="max-h-60 overflow-auto px-3 pb-3 font-mono text-xs leading-5 break-words whitespace-pre-wrap text-muted-foreground">{step.entry.result ?? "No result"}</pre>
      </details>
      <p className="mt-4">
        <Link href={`#review-step-${step.n}`} className="text-xs text-muted-foreground underline decoration-border underline-offset-2 hover:text-foreground">
          Back to the step in the story
        </Link>
      </p>
    </div>
  );
}

function Branches({ run, links, words, onGo }: { run: Run; links: RunLink[]; words: Record<LinkKind, string>; onGo: (n: number) => void }) {
  if (!links.length) return null;
  return (
    <ul className="grid gap-1">
      {links.slice(0, 12).map((l, i) => (
        <li key={i} className="relative before:absolute before:top-1/2 before:-left-3 before:h-px before:w-2.5 before:bg-border">
          <Button variant="ghost" onClick={() => onGo(l.from)} title={`${words[l.kind]}: ${reasonOf(run.steps[l.from - 1]!)}`} className="h-auto w-full justify-start gap-2 px-2 py-1 text-left font-normal">
            <Kind kind={l.kind} />
            <span className="min-w-0 truncate text-ui text-foreground">
              {reasonOf(run.steps[l.from - 1]!)} · step {l.from}
            </span>
          </Button>
        </li>
      ))}
      {links.length > 12 ? <li className="px-2 text-xs text-muted-foreground">and {links.length - 12} more</li> : null}
    </ul>
  );
}

function Kind({ kind }: { kind: LinkKind }) {
  return <span className={cn("inline-flex h-5 shrink-0 items-center rounded-full bg-wash px-2 text-xs", kind === "retry" ? "text-warning" : "text-muted-foreground")}>{KIND_WORD[kind]}</span>;
}

function StateLine({ tone, children }: { tone: "ok" | "warn" | "bad"; children: React.ReactNode }) {
  return (
    <p className={cn("mt-2 inline-flex h-6 items-center gap-2 rounded-full border px-2 text-xs", tone === "ok" ? "border-success/25 bg-success/10 text-success" : tone === "warn" ? "border-warning/25 bg-warning/10 text-warning" : "border-danger/25 bg-danger/10 text-danger")}>
      {tone === "ok" ? <Icons.Check className="size-3" aria-hidden /> : tone === "warn" ? <Icons.Retry className="size-3" aria-hidden /> : <Icons.Close className="size-3" aria-hidden />}
      {children}
    </p>
  );
}
