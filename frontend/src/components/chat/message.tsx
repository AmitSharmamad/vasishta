"use client";

// One transcript entry of each kind: the user's bubble, the agent's answer
// (markdown, copyable), a collapsible thinking block, a tool call (its own
// file, steps.tsx), the sign-in pause (signin-card.tsx: the call the world
// held for a credential, fixed in place, then run again), the model's question to the user (the ask tool's card, which takes the
// answer), the bash tool's ask to read folders of this machine (the access
// card, which takes the decision), the taint approval pointer, and the
// error / auth / note rows.
import Link from "next/link";
import { useDeferredValue, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { Icons } from "@/lib/icons";
import { serviceHref } from "@/lib/gate";
import { handOff } from "@/lib/hand-off";
import { Count } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Prose } from "@/components/vasishta/markdown";
import { Menu, copyItem } from "@/components/app/menu";
import { useOpenHref } from "@/components/os/open";
import { usePackages } from "@/components/os/packages";
import { FileMenu } from "@/components/os/apps/open-with";
import {
  fmtTokens,
  modelFace,
  sentenceOf,
  type AccessDecision,
  type Answer,
  type Attachment,
  type WorldSource,
  type Entry,
  type InjectedMemory,
  type Usage,
} from "@/lib/chat-stream";
import { isGlobal } from "@/lib/pauses";
import type { PermissionDecision } from "@/lib/permission";
import { ContinuedLine, OpeningCard } from "./continued";
import { Step, seconds } from "./steps";
import { SignInCard } from "./signin-card";
import { Caret } from "./caret";
import { cn } from "@/lib/utils";
import { Mark } from "@/lib/marks";
import { Settled, WaitCard } from "./wait-card";
import { RequestCard, specsOf } from "./request";
import { usePointers } from "./pointers";
import { ToolGlyph } from "./tool-icons";
import { Frame, plural } from "./tools/kit";
import { Kind } from "./tools/memory";

export { Caret };

/** "1.2k in, 340 out" — and the cached count when there is one. */
/** Tokens as three glyphs the eye learns once: in, out, cached. */
function UsageMeter({ u }: { u: Usage }) {
  const item = "inline-flex items-center gap-1";
  return (
    <span className="flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
      <span className={item} title="Input tokens">
        <Icons.TokensIn className="size-3" aria-hidden />
        <span className="sr-only">in </span>
        {fmtTokens(u.input)}
      </span>
      <span className={item} title="Output tokens">
        <Icons.TokensOut className="size-3" aria-hidden />
        <span className="sr-only">out </span>
        {fmtTokens(u.output)}
      </span>
      {u.cached > 0 ? (
        <span className={item} title="Cached tokens">
          <Icons.Database className="size-3" aria-hidden />
          <span className="sr-only">cached </span>
          {fmtTokens(u.cached)}
        </span>
      ) : null}
    </span>
  );
}

/** One transcript line, dispatched by kind. `streaming` is true only for the last
 *  entry while a turn is in flight — it keeps the live thinking block open and the
 *  answer's caret blinking; `isLast`/`busy` let a pause know whether it's still the
 *  thing the thread is waiting on. */
export function EntryView({
  entry,
  streaming,
  final,
  isLast,
  busy,
  onSignIn,
  onAnswer,
  onDecide,
  onPermission,
  onOpenFile,
  sessionId,
}: {
  entry: Entry;
  streaming?: boolean;
  /** This answer closes its turn — only it carries the copy/model/tokens footer. */
  final?: boolean;
  isLast: boolean;
  busy: boolean;
  /** The user's word on a held call: connected and run it again, or not. */
  onSignIn: (connected: boolean) => void;
  onAnswer: (answer: Answer | null) => void;
  onDecide: (decision: AccessDecision) => void;
  onPermission: (decisions: PermissionDecision[]) => void;
  onOpenFile: (file: Attachment) => void;
  /** The session the entry belongs to — answers resolve staged files by it. */
  sessionId?: string;
}) {
  switch (entry.kind) {
    case "user":
      return (
        <UserMessage text={entry.text} attachments={entry.attachments} source={entry.source} onOpenFile={onOpenFile} />
      );
    case "thinking":
      return <Thinking entry={entry} streaming={streaming} />;
    case "memories":
      return <InjectedMemories entry={entry} />;
    case "tool":
      return <Step entry={entry} busy={busy} onOpenFile={onOpenFile} />;
    case "answer":
      return <AssistantAnswer entry={entry} final={final} latest={isLast} sessionId={sessionId} />;
    case "error":
      return <ErrorNotice text={entry.text} />;
    case "auth":
      return <AuthNotice text={entry.text} />;
    case "signin":
      return <SignInCard entry={entry} isLast={isLast} busy={busy} onDecide={onSignIn} />;
    case "approval":
      return <ApprovalNotice entry={entry} />;
    case "question":
      return <QuestionCard entry={entry} isLast={isLast} busy={busy} onAnswer={onAnswer} />;
    case "access":
      return <AccessCard entry={entry} isLast={isLast} busy={busy} onDecide={onDecide} />;
    case "permission":
      return <PermissionCard entry={entry} isLast={isLast} busy={busy} onDecide={onPermission} />;
    case "note":
      return <Note text={entry.text} />;
    case "opening":
      return <OpeningCard entry={entry} />;
    case "continued":
      return <ContinuedLine chat={entry.chat} />;
  }
}

/** The user's own words, right-aligned in a quiet bubble; staged files ride as
 *  chips under the text that open in the file viewer (the bytes live
 *  server-side — the chip carries the staged facts). */
export function UserMessage({
  text,
  attachments,
  source,
  onOpenFile,
}: {
  text: string;
  attachments?: Attachment[];
  source?: WorldSource;
  onOpenFile: (file: Attachment) => void;
}) {
  return (
    <div className="rise ml-auto w-fit max-w-[85%] md:max-w-[75%]">
      {source ? (
        // The world wrote this one: the event that started the turn, named
        // by its service and type, for the subscription that asked.
        <p className="label-sm mb-1 flex items-center justify-end gap-2 text-muted-foreground">
          <Icons.Webhook className="size-3" aria-hidden />
          <span>
            {source.service} {source.event_type} · {source.subscription}
          </span>
        </p>
      ) : null}
      {text ? (
        // Markdown, as the user typed it: every line break kept, fenced code
        // and inline code set on the page ground so they read inside the bubble.
        // A right click copies it as typed.
        <Menu label="Your message" items={[Object.assign(copyItem("Copy", text, "message"), { primary: true })]}>
          <div className="rounded-xl bg-secondary px-4 py-2 text-foreground [&_code]:bg-background [&_pre]:bg-background [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&>div>:first-child]:mt-0 [&>div>:last-child]:mb-0">
            <Prose source={text} size="answer" breaks chips />
          </div>
        </Menu>
      ) : null}
      {attachments?.length ? (
        <ul className="mt-2 flex flex-wrap justify-end gap-2" aria-label="Attached files">
          {attachments.map((a, i) => (
            <li key={`${a.staged_file}-${i}`}>
              <FileMenu file={{ path: a.staged_file, name: a.name, content_type: a.content_type }} onOpen={() => onOpenFile(a)}>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => onOpenFile(a)}
                  title={`Open ${a.name}`}
                  className="max-w-full rounded-full font-mono break-all"
                >
                  <Icons.Attach className="size-3" aria-hidden />
                  <span className="truncate">{a.name}</span>
                </Button>
              </FileMenu>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** The agent's answer, rendered as markdown as it streams; a blinking caret trails
 *  the still-arriving text inline (inside the prose, not after it — a sibling
 *  block would sit on its own line). A turn's text arrives in segments around its tool
 *  calls — each is prose, and only the final one carries the footer: copy, the
 *  model it ran on, and the tokens in/out (cached, when any). */
export function AssistantAnswer({
  entry,
  final = true,
  latest = true,
  sessionId,
}: {
  entry: Extract<Entry, { kind: "answer" }>;
  final?: boolean;
  /** The thread's last answer keeps its footer in view; earlier ones show it on hover or focus. */
  latest?: boolean;
  sessionId?: string;
}) {
  const model = entry.model ? modelFace(entry.model).label : null;
  const copy = () =>
    navigator.clipboard
      .writeText(entry.text)
      .then(() => toast.success("Answer copied"))
      .catch(() => toast.error("Couldn't copy — the clipboard was refused"));
  const open = useOpenHref();
  // The answer as it reads: the drawn prose's own text, without the footer.
  const root = useRef<HTMLDivElement>(null);
  const plain = () => {
    const prose = root.current?.firstElementChild;
    const item = copyItem("Copy as plain text", prose instanceof HTMLElement ? prose.innerText : entry.text, "answer");
    item.onSelect();
  };
  // An earlier answer's footer shows on hover; the menu can keep it in view.
  const [revealed, reveal] = useState(false);
  const footed = final && !entry.live;
  return (
    // The agent's prose: 14px, the same size as your messages, across the
    // one 800px column everything in the conversation shares.
    <Menu
      label="Answer"
      items={[
        { label: "Copy answer", primary: true, onSelect: () => void copy() },
        { label: "Copy as plain text", onSelect: plain },
        "rule",
        ...(sessionId ? [{ label: "Review run", onSelect: () => open(`/chat/${encodeURIComponent(sessionId)}/review`) }] : []),
        "rule",
        ...(footed && !latest && !revealed && (model || entry.usage) ? [{ label: "Show model and tokens", onSelect: () => reveal(true) }] : []),
      ]}
    >
      <div ref={root} className="group [&>div>*:first-child]:mt-0 [&>div>*:last-child]:mb-0">
        <Prose source={entry.text} size="answer" live={entry.live} sessionId={sessionId} />
        {footed ? (
          <div
            className={cn(
              "mt-2 flex items-center gap-3 transition-opacity",
              !latest && !revealed && "pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-within:opacity-100",
            )}
          >
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={copy}
              aria-label="Copy answer"
              className="text-muted-foreground"
            >
              <Icons.Copy />
            </Button>
            {model ? <span className="text-xs text-muted-foreground">{model}</span> : null}
            {entry.usage ? <UsageMeter u={entry.usage} /> : null}
          </div>
        ) : null}
      </div>
    </Menu>
  );
}

/** The agent's reasoning, as a row on its work fold's rail (work.tsx): a
 *  brain, the thought's first line ("Thinking…" while it streams), and how
 *  long it took on the right. Open while it streams — the text arriving under
 *  it as the model writes — then folded to the row; click toggles it back. */
export function Thinking({ entry, streaming }: { entry: Extract<Entry, { kind: "thinking" }>; streaming?: boolean }) {
  // Open only while live; the reader's toggle is the one way it stays open.
  const [open, setOpen] = useState(false);
  const show = open || Boolean(streaming);
  const { text, startedAt, endedAt } = entry;
  const took = startedAt !== undefined && endedAt !== undefined ? seconds(endedAt - startedAt) : null;
  // A step that streamed no reasoning: the stamped line alone, nothing to open.
  const bare = text === "" && !streaming;
  // The markdown follows the text at a lower priority: parsing a long thought
  // again on each token yields to input and paint instead of blocking them.
  const written = useDeferredValue(text);
  return (
    <div>
      {/* Narration between the steps: no number, no node — the thinking
          glyph small in the node's column, the first line faint and italic,
          its time in the steps' time column. */}
      <Button
        variant="ghost"
        onClick={bare ? undefined : () => setOpen((o) => !o)}
        aria-expanded={bare ? undefined : show}
        className={cn(
          "group/thought -mx-2 h-auto min-h-9 w-[calc(100%+1rem)] justify-start gap-2 rounded-lg px-2 py-2 text-left font-normal hover:bg-wash has-[>svg]:px-2",
          bare && "pointer-events-none",
        )}
      >
        <span className="relative z-10 grid size-5.5 shrink-0 place-items-center rounded-full bg-background" aria-hidden>
          <Icons.Thinking className="size-3.5 text-faint" />
        </span>
        <span className={cn("min-w-0 flex-1 truncate text-ui", streaming ? "shimmer-text" : "text-muted-foreground")}>
          {streaming ? "Thinking…" : gist(text) || "Thought"}
        </span>
        <span className="shrink-0 text-xs text-faint tabular-nums">{took && !streaming ? took : ""}</span>
        <span className="grid size-6 shrink-0 place-items-center" aria-hidden>
          {bare ? null : (
            <Icons.Disclose
              className={cn(
                "size-4 text-faint transition-transform motion-reduce:transition-none",
                show ? "rotate-180" : "opacity-0 group-hover/thought:opacity-100",
              )}
            />
          )}
        </span>
      </Button>
      {show && !bare ? (
        // The thought as the model wrote it — markdown, a step quieter than
        // the answer, under its row. While it streams, the tail stays in view
        // under a fade and the block never grows past a dozen lines.
        <div
          className={cn(
            "mt-1 mb-2 ml-8 border-l border-border pl-4",
            streaming && "flex max-h-72 flex-col-reverse overflow-hidden [mask-image:linear-gradient(to_bottom,transparent,black_3rem)]",
          )}
        >
          <div className="text-muted-foreground [&_:is(p,li,h1,h2,h3,strong)]:text-muted-foreground [&>div>*:first-child]:mt-0 [&>div>*:last-child]:mb-0">
            <Prose source={written} live={Boolean(streaming)} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** The thought's first line, for its folded row — enough to say what it was about. */
export function gist(text: string): string {
  const line = text.replace(/[*_`#>]/g, "").split(/\n+/).map((l) => l.trim()).find(Boolean) ?? "";
  return line.length > 120 ? `${line.slice(0, 120)}…` : line;
}

/** The memories the kernel showed the model before this step's call. The
 *  memory glyph with the count, closed — a click opens each memory with the id
 *  the model names it by, its kind and its text. */
export function InjectedMemories({
  entry,
  live = false,
}: {
  entry: Extract<Entry, { kind: "memories" }>;
  /** Landed in a turn still in flight: the count runs up from 0. */
  live?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const went = entry.memories.filter((m) => m.injected);
  const held = entry.memories.filter((m) => !m.injected);
  const n = went.length;
  // The hand-off, inward: memories shown in a live turn fly in
  // from the Memories icon to this row, once.
  const glyph = useRef<HTMLSpanElement>(null);
  const flown = useRef(false);
  useEffect(() => {
    if (!live || flown.current || !glyph.current || n === 0) return;
    flown.current = true;
    const first = went[0];
    const line = (first.body.split("\n")[0] ?? "").trim();
    handOff({
      at: glyph.current,
      dest: "/memories",
      direction: "in",
      count: n,
      label: `${first.kind} · ${line.length > 32 ? `${line.slice(0, 31)}…` : line}`,
    });
  }, [live, n, went]);
  return (
    <div>
      {/* Narration on the rail, like a thought: the memory glyph in the
          node's column, what went in and what was held back faint, the
          chevron in the steps' column. */}
      <Button
        variant="ghost"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="group/mem -mx-2 h-auto min-h-9 w-[calc(100%+1rem)] justify-start gap-2 rounded-lg px-2 py-2 text-left font-normal hover:bg-wash has-[>svg]:px-2"
      >
        <span ref={glyph} className="relative z-10 grid size-5.5 shrink-0 place-items-center rounded-full bg-background" aria-hidden>
          <Icons.Memory className="size-3.5 text-faint" />
        </span>
        <span className="min-w-0 flex-1 truncate text-ui text-muted-foreground">
          {n ? (
            <>
              <Count value={n} from={live ? 0 : undefined} /> {n === 1 ? "memory" : "memories"} in context
            </>
          ) : (
            "No memory in context"
          )}
          {held.length ? <span className="text-faint"> · {plural(held.length, "memory", "memories")} held back</span> : null}
        </span>
        <span className="grid size-6 shrink-0 place-items-center" aria-hidden>
          <Icons.Disclose
            className={cn(
              "size-4 text-faint transition-transform motion-reduce:transition-none",
              open ? "rotate-180" : "opacity-0 group-hover/mem:opacity-100",
            )}
          />
        </span>
      </Button>
      {open ? (
        // Under the row, the gate's work before this call: the memories that
        // went into the block, then the ones the judge held back and why.
        <div className="mt-1 mb-2 ml-8">
          <Frame
            phase="ok"
            head={
              <>
                <Icons.Memory className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="text-muted-foreground">Weighed before this call</span>
              </>
            }
            aside={<span>{plural(entry.memories.length, "memory", "memories")}</span>}
          >
            {went.length ? (
              <ol className="divide-y divide-border-muted border-t border-border">
                {went.map((m) => (
                  <ShownMemory key={m.id} memory={m} />
                ))}
              </ol>
            ) : null}
            {held.length ? (
              <>
                <p className="label-sm border-t border-border px-3 pt-3 pb-1 text-faint">Held back</p>
                <ol className="divide-y divide-border-muted">
                  {held.map((m) => (
                    <ShownMemory key={m.id} memory={m} />
                  ))}
                </ol>
              </>
            ) : null}
          </Frame>
        </div>
      ) : null}
    </div>
  );
}

/** Past this many characters a memory's text is cut to three lines until asked for. */
const LONG_MEMORY = 280;

/** What the gate did with the judge's number, in the user's words. */
const ANSWERS: Record<string, string> = {
  steers: "rings a bell",
  held: "held back",
  unjudged: "no judge",
};

/** One weighed memory as a note: its id and kind, the judge's answer, its standing, then its
 *  text, a long one cut short. One held back reads faint. */
function ShownMemory({ memory }: { memory: InjectedMemory }) {
  const [whole, setWhole] = useState(false);
  const long = memory.body.length > LONG_MEMORY;
  const standing = [
    typeof memory.nearness === "number" ? `${memory.nearness.toFixed(2)} near` : null,
    typeof memory.shown === "number" ? `shown ${memory.shown}` : null,
    typeof memory.named === "number" ? `named ${memory.named}` : null,
    memory.last_used ? `last used ${memory.last_used}` : null,
    memory.revised ? `revised ${memory.revised}` : null,
    memory.used ? "named on this reply" : null,
  ].filter((s): s is string => s !== null);
  return (
    // A right click copies its text or the id the model names it by. Opening
    // it or forgetting it is the Memories page's: that page knows a memory by
    // its whole id, the window only by this short one.
    <Menu label="Memory" items={[copyItem("Copy text", memory.body), copyItem("Copy id", memory.id)]}>
      <li className={cn("grid gap-2 px-3 py-3", !memory.injected && "opacity-70")}>
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-mono text-xs text-foreground">#{memory.id}</span>
          <Kind type={memory.kind} />
          <span className={cn("text-xs", memory.answer === "steers" ? "text-foreground" : "text-faint")}>
            {ANSWERS[memory.answer] ?? memory.answer}
            {typeof memory.strength === "number" ? <span className="text-faint tabular-nums"> · {memory.strength.toFixed(2)}</span> : null}
          </span>
        </header>
        {standing.length ? <p className="text-xs text-faint tabular-nums">{standing.join(" · ")}</p> : null}
        <p className={cn("text-ui leading-6 break-words whitespace-pre-wrap text-foreground", long && !whole && "line-clamp-3")}>
          {memory.body}
        </p>
        {long ? (
          <Button
            variant="link"
            size="xs"
            onClick={() => setWhole((w) => !w)}
            aria-expanded={whole}
            className="h-auto justify-self-start p-0 text-xs text-muted-foreground"
          >
            {whole ? "Show less" : "Show all"}
          </Button>
        ) : null}
      </li>
    </Menu>
  );
}

/** The turn is in flight and the model hasn't said anything yet — between the
 *  message and its first token, or after an answer while it reads on. The same
 *  face as a live work fold's line (work.tsx), which takes over the moment the
 *  first thought or call arrives. */
export function Pending() {
  return (
    <p className="rise flex h-6 items-center gap-2 text-ui" aria-live="polite">
      <span className="grid size-6 shrink-0 place-items-center rounded-md border border-border bg-card shadow-card" aria-hidden>
        <Icons.Thinking className="size-3.5 text-foreground" />
      </span>
      <span className="shimmer-text">Thinking</span>
    </p>
  );
}

export function ApprovalNotice({ entry }: { entry: Extract<Entry, { kind: "approval" }> }) {
  return (
    <WaitCard
      glyph={<Mark slug={entry.service} className="size-3.5" />}
      who={<span className="font-mono">{entry.tool}</span>}
      sentence={`on ${entry.service} waits for your approval${entry.traits.length ? ` (${entry.traits.join(", ")})` : ""}`}
      actions={
        <Button size="sm" asChild>
          <Link href="/admin/notifications">
            Open Notifications <Icons.ArrowRight />
          </Link>
        </Button>
      }
    >
      <p className="text-ui text-muted-foreground">
        A sensitive write from a turn that read untrusted data. Approve it in Notifications and the thread
        continues from there — or ask again here to start fresh.
      </p>
    </WaitCard>
  );
}

/** The question in the agent's voice — the same prose its answers read in. */
function Said({ text }: { text: string }) {
  return (
    <div className="max-w-[95%] [&>div>*:first-child]:mt-0 [&>div>*:last-child]:mb-0">
      <Prose source={text} />
    </div>
  );
}

/** An answer as one line of the settled row: Yes/No, the option, the options
 *  joined, or the line of text. */
function answerFace(answer: Answer): string {
  if (typeof answer === "boolean") return answer ? "Yes" : "No";
  return Array.isArray(answer) ? answer.join(", ") : answer;
}

/** The model's question to the user (the ask tool). Live at the end of the
 *  thread it shows the control its kind calls for — Yes/No, one of the options,
 *  any of them, a line of text — and, under every kind but text, a plain field,
 *  so an answer none of the options fits can still be typed and sent; Cancel
 *  sends the question back unanswered and the model moves on. Answered,
 *  cancelled, or left behind by a newer message, it settles into the question
 *  and the reply bubble. The question reads as the agent's own prose, its
 *  controls straight under it; the Ask tool's row is left out of the thread
 *  (the transcript filters it) — this is the whole exchange. */
export function QuestionCard({
  entry,
  isLast,
  busy,
  onAnswer,
}: {
  entry: Extract<Entry, { kind: "question" }>;
  isLast: boolean;
  busy: boolean;
  onAnswer: (answer: Answer | null) => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [text, setText] = useState("");
  const typed = text.trim();
  const live = isLast && entry.answered === undefined;

  if (!live) {
    // Settled, the exchange reads as conversation: the question as the agent
    // said it, then the user's reply in their bubble — or, with no reply,
    // a quiet line saying why.
    const answered = entry.answered;
    const said = answered !== undefined && answered !== null;
    return (
      <div className="flex flex-col gap-3">
        <Said text={entry.question} />
        {said ? (
          <div className="ml-auto w-fit max-w-[85%] rounded-xl bg-secondary px-4 py-2 text-prose break-words whitespace-pre-wrap text-foreground md:max-w-[75%]">
            {answerFace(answered)}
          </div>
        ) : (
          <p className="text-ui text-muted-foreground">
            {answered === null ? "Cancelled — the agent moved on" : "Left unanswered"}
          </p>
        )}
      </div>
    );
  }

  const send = (value: Answer) => {
    if (!busy) onAnswer(value);
  };
  const cancel = () => {
    if (!busy) onAnswer(null);
  };
  const sendText = (event: FormEvent) => {
    event.preventDefault();
    if (typed) send(typed);
  };
  // Enter sends, Shift+Enter breaks the line — the composer's convention.
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (typed) send(typed);
    }
  };
  const chosen = entry.options.filter((option) => picked.includes(option));

  // A live question waits on the user: the one card every pause wears. One
  // choice sends on its click; several are ticked and sent; text is typed.
  const own = entry.ask !== "text";
  return (
    <WaitCard
      glyph={<Icons.Ask className="size-3.5" aria-hidden />}
      who="Vasishta"
      sentence="asks"
      actions={
        <>
          <Button size="sm" variant="ghost" disabled={busy} onClick={cancel}>
            Cancel
          </Button>
          {entry.ask === "multi" ? (
            <Button size="sm" disabled={busy || chosen.length === 0} onClick={() => send(chosen)}>
              Send {chosen.length > 0 ? `${chosen.length} ` : ""}selected
            </Button>
          ) : (
            <Button size="sm" disabled={busy || !typed} onClick={() => typed && send(typed)}>
              Send
            </Button>
          )}
        </>
      }
    >
      <div className="text-read leading-6 text-foreground [&>div>*:first-child]:mt-0 [&>div>*:last-child]:mb-0">
        <Prose source={entry.question} />
      </div>
      {entry.ask === "boolean" ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => send(true)}>
            Yes
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => send(false)}>
            No
          </Button>
        </div>
      ) : entry.ask === "single" ? (
        <div className="flex flex-col gap-2">
          {entry.options.map((option) => (
            <Button
              key={option}
              variant="outline"
              disabled={busy}
              onClick={() => send(option)}
              className="h-auto min-h-10 justify-start rounded-lg bg-transparent px-3 py-2 text-left font-normal whitespace-normal hover:bg-wash dark:bg-transparent dark:hover:bg-wash"
            >
              <Icons.RadioOff className="size-3.5 text-faint" aria-hidden />
              {option}
            </Button>
          ))}
        </div>
      ) : entry.ask === "multi" ? (
        <div className="flex flex-col gap-2">
          {entry.options.map((option) => (
            <Label
              key={option}
              className="flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 font-normal hover:bg-wash"
            >
              <Checkbox
                checked={picked.includes(option)}
                disabled={busy}
                onCheckedChange={(checked) =>
                  setPicked((prev) => (checked === true ? [...prev, option] : prev.filter((p) => p !== option)))
                }
              />
              {option}
            </Label>
          ))}
        </div>
      ) : null}
      <form onSubmit={sendText} className="grid gap-2">
        {own ? <Label className="label-sm">Or in your own words</Label> : null}
        {own ? (
          <Input value={text} onChange={(event) => setText(event.target.value)} placeholder="Type an answer" disabled={busy} />
        ) : (
          <Textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKey}
            rows={3}
            placeholder="Your answer"
            disabled={busy}
          />
        )}
      </form>
    </WaitCard>
  );
}

/** What a settled access card says the user decided. */
const DECIDED: Record<AccessDecision, string> = {
  once: "Allowed this once",
  always: "Always allowed — kept in ~/.vasishta/host-read.txt",
  reject: "Not allowed — the agent moved on",
};

/** The bash tool asking to read folders of this machine. Live at the end of
 *  the thread it names each folder (and where it appears inside the sandbox,
 *  read-only) with the head of the script that will read it, and takes the
 *  decision: this once, always (kept on file in the runtime home, one line per
 *  folder, delete a line to revoke), or not at all — which the model reads as a
 *  refusal and does not retry. Decided, or left behind by a newer message, it
 *  settles into the folders and a quiet line saying what was said. The Bash
 *  row itself stays in the thread: once allowed, its result lands there. */
export function AccessCard({
  entry,
  isLast,
  busy,
  onDecide,
}: {
  entry: Extract<Entry, { kind: "access" }>;
  isLast: boolean;
  busy: boolean;
  onDecide: (decision: AccessDecision) => void;
}) {
  const live = isLast && entry.decided === undefined;
  const decide = (decision: AccessDecision) => {
    if (!busy) onDecide(decision);
  };
  const script = entry.script.trim().split("\n")[0]?.trim() ?? "";
  const n = entry.paths.length;
  if (!live) {
    return (
      <Settled tone={entry.decided && entry.decided !== "reject" ? "done" : "declined"} meta={entry.paths.join(", ")}>
        {entry.decided ? DECIDED[entry.decided] : "Left undecided"}
      </Settled>
    );
  }
  return (
    <WaitCard
      glyph={<Icons.HostFolder className="size-3.5" aria-hidden />}
      who="Vasishta"
      sentence={`wants to read ${n === 1 ? "a folder" : `${n} folders`} on this machine`}
      actions={
        <>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => decide("reject")}>
            Don&apos;t allow
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => decide("always")}>
            Always allow
          </Button>
          <Button size="sm" disabled={busy} onClick={() => decide("once")}>
            Allow once
          </Button>
        </>
      }
    >
      <ul className="flex flex-col gap-2">
        {entry.paths.map((path, i) => (
          <li key={path} className="grid gap-1">
            <span className="font-mono text-ui break-all text-foreground">{path}</span>
            <span className="text-xs text-faint">
              read-only{entry.mounts[i] ? `, as ${entry.mounts[i]}` : ""}
            </span>
          </li>
        ))}
      </ul>
      {script ? (
        <p className="truncate font-mono text-xs text-muted-foreground" title={entry.script}>
          for {script}
        </p>
      ) : null}
    </WaitCard>
  );
}

/** A model step's tool calls waiting on the user under the permission mode.
 *  Each call reads as the model made it; one call takes Approve / Reject, several
 *  take a say each (or all at once) and go back together, in call order — a
 *  rejected call reaches the model as refused and is not retried. A call that
 *  changes the whole machine is asked in the desktop's dialog (lib/pauses.ts),
 *  and the card only points there. Decided, or left behind by a newer message, it settles into the calls
 *  and what was said. */
export function PermissionCard({
  entry,
  isLast,
  busy,
  onDecide,
}: {
  entry: Extract<Entry, { kind: "permission" }>;
  isLast: boolean;
  busy: boolean;
  onDecide: (decisions: PermissionDecision[]) => void;
}) {
  const live = isLast && entry.decided === undefined;
  // A call that changes the whole machine is asked in the desktop's dialog only.
  const drawn = entry.calls.some(isGlobal);
  const { checks } = usePointers();
  const [picked, setPicked] = useState<(PermissionDecision | undefined)[]>(() => entry.calls.map(() => undefined));
  const send = (decisions: PermissionDecision[]) => {
    if (!busy) onDecide(decisions);
  };
  const every = (decision: PermissionDecision) => send(entry.calls.map(() => decision));
  const pick = (i: number, decision: PermissionDecision) =>
    setPicked((prev) => prev.map((d, j) => (j === i ? decision : d)));
  const ready = picked.every((d): d is PermissionDecision => d !== undefined);
  const single = entry.calls.length === 1;
  if (!live) {
    const decided = entry.decided ?? [];
    const allowed = decided.filter((d) => d === "approve").length;
    const names = entry.calls.map((c) => c.tool).join(", ");
    const call = single ? entry.calls[0]! : null;
    const done = call && displayToolName(call.tool) === "install" ? installOf(call.args) : null;
    const gone = call && displayToolName(call.tool) === "uninstall" ? uninstallOf(call.args) : null;
    const renewed = call && displayToolName(call.tool) === "update" ? updateOf(call.args) : null;
    const what = call ? plainSentence(displayToolName(call.tool), call.args) : "";
    const one = done && done.services.length === 1 && !done.dry ? done.services[0]!.name : null;
    return (
      <Settled
        tone={decided.length === 0 ? "declined" : allowed > 0 ? "done" : "declined"}
        meta={single ? undefined : names}
        action={
          one && allowed ? (
            <Button variant="ghost" size="sm" asChild className="h-7 text-muted-foreground">
              <Link href={serviceHref(one)}>Open {one}</Link>
            </Button>
          ) : null
        }
      >
        {decided.length === 0
          ? "Left undecided"
          : done
            ? allowed
              ? `You allowed ${done.dry ? "checking" : "installing"} ${installedNames(done)}`
              : `You didn't ${done.dry ? "check" : "install"} ${installedNames(done)}`
            : gone
              ? allowed
                ? `You allowed uninstalling ${gone.join(", ")}`
                : `You didn't uninstall ${gone.join(", ")}`
              : renewed
              ? allowed
                ? `You allowed ${renewed.dry ? "checking" : "updating"} ${renewed.names.join(", ")}`
                : `You didn't ${renewed.dry ? "check" : "update"} ${renewed.names.join(", ")}`
              : single
              ? allowed
                ? `You allowed: ${what}`
                : `You rejected: ${what}`
              : `You allowed ${allowed} of ${entry.calls.length} calls`}
      </Settled>
    );
  }
  // One call: the header says what it will do, in the sentence its step will
  // use, and the body shows the call itself, open, with no Details to click.
  // An install says what you get and its buttons say so too.
  const only = single ? entry.calls[0]! : null;
  const onlyName = only ? displayToolName(only.tool) : "";
  const install = onlyName === "install" ? installOf(only!.args) : null;
  const uninstall = onlyName === "uninstall" ? uninstallOf(only!.args) : null;
  const update = onlyName === "update" ? updateOf(only!.args) : null;
  return (
    <WaitCard
      glyph={only ? <CallMark tool={onlyName} args={only.args} /> : <Icons.AskPermission className="size-3.5" aria-hidden />}
      who="Vasishta"
      sentence={
        install ? (
          <>
            wants to {install.dry ? "check" : "install"} <span className="text-foreground">{installedNames(install)}</span>
          </>
        ) : uninstall ? (
          <>
            wants to uninstall <span className="text-foreground">{uninstall.join(", ")}</span>
          </>
        ) : update ? (
          <>
            wants to {update.dry ? "check" : "update"} <span className="text-foreground">{update.names.join(", ")}</span>
          </>
        ) : only ? (
          <AskSentence tool={onlyName} args={only.args} />
        ) : (
          `wants to run ${entry.calls.length} tool calls`
        )
      }
      actions={
        drawn ? (
          <span className="text-ui text-muted-foreground">Waiting for you in the dialog</span>
        ) : single ? (
          <>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => every("reject")}>
              {install ? (install.dry ? "Don't check" : "Don't install") : uninstall ? "Don't uninstall" : update ? (update.dry ? "Don't check" : "Don't update") : "Reject"}
            </Button>
            <Button size="sm" disabled={busy} onClick={() => every("approve")}>
              {install ? (install.dry ? "Check" : "Install") : uninstall ? "Uninstall" : update ? (update.dry ? "Check" : "Update") : "Allow"}
            </Button>
          </>
        ) : (
          <>
            {!ready ? (
              <span className="mr-auto text-ui text-muted-foreground tabular-nums">
                {picked.filter((d) => d !== undefined).length} of {entry.calls.length} decided
              </span>
            ) : null}
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => every("reject")}>
              Reject all
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => every("approve")}>
              Allow all
            </Button>
            <Button size="sm" disabled={busy || !ready} onClick={() => ready && send(picked)}>
              Send
            </Button>
          </>
        )
      }
    >
      {drawn ? null : only ? (
        install ? (
          <InstallPreview install={install} review={only.review} checks={checks} />
        ) : uninstall ? (
          <UninstallPreview names={uninstall} review={only.review} />
        ) : update ? (
          <UpdatePreview update={update} review={only.review} checks={checks} />
        ) : (
          <div className="flex flex-col gap-2">
            {only.review ? <p className="text-ui leading-5 whitespace-pre-wrap text-muted-foreground">{only.review}</p> : null}
            <div className="overflow-hidden rounded-lg border border-border-muted">
              <RequestCard name={onlyName} args={only.args} />
            </div>
          </div>
        )
      ) : (
      <ul className="flex flex-col gap-2">
        {entry.calls.map((call, i) => (
          <CallRow
            key={i}
            tool={call.tool}
            args={call.args}
            review={call.review}
            said={single ? undefined : picked[i]}
            busy={busy}
            onPick={single || drawn ? undefined : (decision) => pick(i, decision)}
          />
        ))}
      </ul>
      )}
    </WaitCard>
  );
}

/** What a call acts on, as the card's one mark: the service's own, else the tool's glyph. */
function CallMark({ tool, args }: { tool: string; args: unknown }) {
  const a = args !== null && typeof args === "object" ? (args as Record<string, unknown>) : {};
  const specs = tool === "install" || tool === "update" ? specsOf(a.specs) : [];
  const service =
    typeof a.source_id === "string" ? a.source_id : typeof a.service === "string" ? a.service : specs.length === 1 ? specs[0]!.name : typeof a.name === "string" && tool === "install" ? a.name : "";
  return service ? <Mark slug={service} className="size-3.5" /> : <ToolGlyph name={tool} className="size-3.5" />;
}

/** The call's sentence as plain words, for a settled line: "run python reconcile.py". */
function plainSentence(tool: string, args: unknown): string {
  const sentence = sentenceOf(tool, args, "ask");
  return [sentence.verb.toLowerCase(), ...sentence.rest.map((p) => p.text)].join(" ").replace(/\s+/g, " ").trim();
}

/** "wants to install spotify as rest": the call's own sentence, lower case after "wants to". */
function AskSentence({ tool, args }: { tool: string; args: unknown }) {
  const sentence = sentenceOf(tool, args, "ask");
  return (
    <>
      wants to {sentence.verb.toLowerCase()}{" "}
      {sentence.rest.map((part, j) =>
        part.face === "id" ? (
          <span key={j} className="font-mono text-foreground">
            {part.text}
          </span>
        ) : part.face === "ink" ? (
          <span key={j} className="text-foreground">
            {part.text}
          </span>
        ) : (
          <span key={j}>{part.text}</span>
        ),
      )}
    </>
  );
}

type Install = { services: { name: string; file: string }[]; packages: string[]; kind: string; dry: boolean };

/** An install's call, read for a person: which services, through which protocol, which .agent
 *  packages (by their file names: a manifest's name is known only once it is opened), a check or for real. */
function installOf(args: unknown): Install {
  const a = args !== null && typeof args === "object" ? (args as Record<string, unknown>) : {};
  const listed = specsOf(a.specs);
  const services = listed.length ? listed : typeof a.name === "string" ? [{ name: a.name, file: typeof a.file === "string" ? a.file : "" }] : [];
  const packages = (Array.isArray(a.packages) ? a.packages : []).filter((p): p is string => typeof p === "string").map((p) => p.slice(p.lastIndexOf("/") + 1));
  return { services, packages, kind: typeof a.tool === "string" ? a.tool : "", dry: a.dry_run === true };
}

/** What an install names: its services, then its packages by their file names. */
const installedNames = (install: Install) => [...install.services.map((s) => s.name), ...install.packages].join(", ");

/** An uninstall's call: the names it removes, services and packages alike. */
function uninstallOf(args: unknown): string[] {
  const a = args !== null && typeof args === "object" ? (args as Record<string, unknown>) : {};
  return (Array.isArray(a.names) ? a.names : []).filter((n): n is string => typeof n === "string");
}

/** What allowing an uninstall does: each name as a tile — a package (its app goes too) or a
 *  service, told apart by the packages installed — then the consequence in one line. */
function UninstallPreview({ names, review }: { names: string[]; review?: string }) {
  const packages = new Map(usePackages().map((row) => [row.name, row]));
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-1">
        {names.map((name) => {
          const app = packages.get(name);
          return (
            <li key={name} className="flex items-center gap-3 rounded-lg bg-inset/60 px-3 py-2">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-foreground [&_svg]:size-4" aria-hidden>
                {app ? <Icons.Add /> : <Mark slug={name} className="size-4" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-read font-medium text-foreground">{name}</span>
                <span className="block text-ui text-muted-foreground">{app ? `A package${app.version ? ` ${app.version}` : ""}: its app, and any service it brought` : "A service"}</span>
              </span>
            </li>
          );
        })}
      </ul>
      {review ? <p className="text-ui leading-5 whitespace-pre-wrap text-muted-foreground">{review}</p> : null}
      <p className="text-ui leading-5 text-muted-foreground">
        Their documents, credentials and webhooks go with them, and a package&apos;s app leaves Apps. Reinstall to bring {names.length === 1 ? "it" : "them"} back.
      </p>
    </div>
  );
}

/** The protocol in the words of the Services page. */
const PROTOCOL: Record<string, string> = { rest: "REST API", postgres: "PostgreSQL", sql: "SQL", websocket: "WebSocket", cli: "CLI" };

/** What allowing an install does: each service as a tile (its mark, its name,
 *  the protocol it speaks), then the consequence in one line. The staged
 *  file's path stays in the tile's title; it is a hash, not a word. */
function InstallPreview({ install, review, checks }: { install: Install; review?: string; checks: Map<string, string> }) {
  const protocol = PROTOCOL[install.kind] ?? install.kind;
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-1">
        {install.services.map((s) => (
          <li key={s.name} title={s.file || undefined} className="flex items-center gap-3 rounded-lg bg-inset/60 px-3 py-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-foreground" aria-hidden>
              <Mark slug={s.name} className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-read font-medium text-foreground">{s.name}</span>
              <span className="block text-ui text-muted-foreground">
                {[protocol, checks.get(s.name) ?? (s.file ? "from a staged spec" : "")].filter(Boolean).join(" · ")}
              </span>
            </span>
          </li>
        ))}
        {install.packages.map((file) => (
          <li key={file} className="flex items-center gap-3 rounded-lg bg-inset/60 px-3 py-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-foreground [&_svg]:size-4" aria-hidden>
              <Icons.Add />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-mono text-ui text-foreground">{file}</span>
              <span className="block text-ui text-muted-foreground">A package: a service, an app, or both</span>
            </span>
          </li>
        ))}
      </ul>
      {review ? <p className="text-ui leading-5 whitespace-pre-wrap text-muted-foreground">{review}</p> : null}
      <p className="text-ui leading-5 text-muted-foreground">
        {install.dry
          ? "A dry run: it reads what it is given and reports what it would add. Nothing is installed."
          : install.packages.length
            ? `Their apps go in Apps and their services in Services. You can remove ${install.services.length + install.packages.length === 1 ? "it" : "them"} later.`
            : install.kind === "cli"
              ? `${install.services.length === 1 ? "It is" : "They are"} downloaded once, then ${install.services.length === 1 ? "its" : "their"} commands run in the sandbox with no network. You can remove ${install.services.length === 1 ? "it" : "them"} later in Services.`
              : `Its operations become tools Vasishta can call. You can remove ${install.services.length === 1 ? "it" : "them"} later in Services.`}
      </p>
    </div>
  );
}

type Update = { names: string[]; kind: string; dry: boolean };

/** An update's call, read for a person: which installed services, through which protocol, a check or for real. */
function updateOf(args: unknown): Update {
  const a = args !== null && typeof args === "object" ? (args as Record<string, unknown>) : {};
  return { names: specsOf(a.specs).map((s) => s.name), kind: typeof a.tool === "string" ? a.tool : "", dry: a.dry_run === true };
}

/** What allowing an update does: each service as a tile (its mark, its name, what its dry run
 *  counted), then the consequence in one line. */
function UpdatePreview({ update, review, checks }: { update: Update; review?: string; checks: Map<string, string> }) {
  const protocol = PROTOCOL[update.kind] ?? update.kind;
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-1">
        {update.names.map((name) => (
          <li key={name} className="flex items-center gap-3 rounded-lg bg-inset/60 px-3 py-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-foreground" aria-hidden>
              <Mark slug={name} className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-read font-medium text-foreground">{name}</span>
              <span className="block text-ui text-muted-foreground">{[protocol, checks.get(name) ?? "from a staged spec"].filter(Boolean).join(" · ")}</span>
            </span>
          </li>
        ))}
      </ul>
      {review ? <p className="text-ui leading-5 whitespace-pre-wrap text-muted-foreground">{review}</p> : null}
      <p className="text-ui leading-5 text-muted-foreground">
        {update.dry
          ? "A dry run: it reads the new spec and counts what would change. Nothing is written."
          : `Only ${update.names.length === 1 ? "its" : "their"} operations change. The sign-in and your saved credentials stay as they are.`}
      </p>
    </div>
  );
}

/** One call asked about: what it will do, in the same plain sentence its step
 *  row will use, with the service's mark — and, on Details, its input drawn the
 *  way its tool card draws it. Never the raw call. */
function CallRow({
  tool,
  args,
  review,
  said,
  busy,
  onPick,
}: {
  tool: string;
  args: unknown;
  /** The tool's own account of the call, shown before the user decides. */
  review?: string;
  said?: PermissionDecision;
  busy: boolean;
  onPick?: (decision: PermissionDecision) => void;
}) {
  const [open, setOpen] = useState(false);
  const name = displayToolName(tool);
  const a = args !== null && typeof args === "object" ? (args as Record<string, unknown>) : {};
  const service = typeof a.source_id === "string" ? a.source_id : typeof a.service === "string" ? a.service : "";
  const sentence = sentenceOf(name, args, "ask");
  return (
    <li className="overflow-hidden rounded-lg bg-inset/60">
      <div className="flex min-h-10 flex-wrap items-center gap-2 px-3 py-2">
        {service ? (
          <Mark slug={service} className="size-3.5 text-muted-foreground" />
        ) : (
          <ToolGlyph name={name} className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        {/* On a phone the sentence takes its own line; the controls wrap under it. */}
        <span className="min-w-0 flex-1 text-ui text-muted-foreground max-sm:basis-[calc(100%-1.5rem)]">
          {sentence.verb}{" "}
          {sentence.rest.map((part, j) =>
            part.face === "id" ? (
              <span key={j} className="font-mono text-foreground">
                {part.text}
              </span>
            ) : part.face === "ink" ? (
              <span key={j} className="text-foreground">
                {part.text}
              </span>
            ) : (
              <span key={j}>{part.text}</span>
            ),
          )}
        </span>
        <Button
          size="xs"
          variant="ghost"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="h-6 px-2 font-normal text-muted-foreground max-sm:h-8"
        >
          Details
          <Icons.Disclose className={cn("size-3 transition-transform", open && "rotate-180")} aria-hidden />
        </Button>
        {onPick ? (
          <span className="flex gap-1 rounded-md bg-wash p-1">
            <Button
              size="xs"
              variant="ghost"
              disabled={busy}
              onClick={() => onPick("approve")}
              aria-pressed={said === "approve"}
              className={cn("h-6 px-2 font-normal max-sm:h-8 max-sm:px-3", said === "approve" ? "bg-secondary text-foreground" : "text-muted-foreground")}
            >
              Allow
            </Button>
            <Button
              size="xs"
              variant="ghost"
              disabled={busy}
              onClick={() => onPick("reject")}
              aria-pressed={said === "reject"}
              className={cn("h-6 px-2 font-normal max-sm:h-8 max-sm:px-3", said === "reject" ? "bg-secondary text-foreground" : "text-muted-foreground")}
            >
              Reject
            </Button>
          </span>
        ) : null}
      </div>
      {review ? (
        <p className="border-t border-border-muted px-3 py-2 font-mono text-ui whitespace-pre-wrap text-foreground">
          {review}
        </p>
      ) : null}
      {open ? (
        <div className="unfold border-t border-border-muted bg-card">
          <RequestCard name={name} args={args} />
        </div>
      ) : null}
    </li>
  );
}

/** A tool's name as the transcript shows it: the signature's own, as the agent names it. */
export function displayToolName(tool: string): string {
  return tool;
}

export function ErrorNotice({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-2 text-sm text-danger">
      <Icons.Warning className="mt-1 size-4 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">{text}</span>
    </p>
  );
}

/** The sign-in was refused — nothing a message can fix. */
function AuthNotice({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-2 text-sm text-danger">
      <Icons.Denied className="mt-1 size-4 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">{text}</span>
      <Button variant="link" size="sm" asChild className="h-auto p-0 text-muted-foreground">
        <Link href="/login">Sign in</Link>
      </Button>
    </p>
  );
}

function Note({ text }: { text: string }) {
  return <p className="text-ui text-muted-foreground">{text}</p>;
}
