"use client";

// The scrolling body of the console: the entries, centred in a reading column,
// and the "Jump to latest" arrow that appears once the reader has scrolled up
// (the console owns the follow rule and the refs; this only renders them).
import { useLayoutEffect, useRef, type RefObject, type UIEventHandler } from "react";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import type { AccessDecision, Answer, Attachment, Entry } from "@/lib/chat-stream";
import type { PermissionDecision } from "@/lib/permission";
import { usePrefs } from "@/lib/prefs";
import { cn } from "@/lib/utils";
import { EntryView, Pending } from "./message";
import { WorkBlock, cutsOf, isPause, isWork, type Work } from "./work";

export function TranscriptView({
  entries,
  busy,
  onSignIn,
  onAnswer,
  onDecide,
  onPermission = () => {},
  scrollRef,
  endRef,
  onScroll,
  showJump,
  onJump,
  empty,
  onOpenFile,
  sessionId,
  onReview,
}: {
  entries: Entry[];
  busy: boolean;
  /** The user's word on a call held for a credential: connected, or not. */
  onSignIn: (connected: boolean) => void;
  onAnswer: (answer: Answer | null) => void;
  /** The person's say over the host folders the bash tool asked for. */
  onDecide: (decision: AccessDecision) => void;
  /** The person's word at the stage a subscription paused on (the webhook
   *  tool) — absent where no webhook tool runs (the playground). */
  /** One approve | reject per tool call a step paused on under the permission
   *  mode — absent where no permission gate runs (the playground). */
  onPermission?: (decisions: PermissionDecision[]) => void;
  scrollRef: RefObject<HTMLDivElement | null>;
  endRef: RefObject<HTMLDivElement | null>;
  onScroll: UIEventHandler<HTMLDivElement>;
  showJump: boolean;
  onJump: () => void;
  /** What an empty transcript shows instead of the list. */
  empty: React.ReactNode;
  /** Open a staged attachment in the file viewer. */
  onOpenFile: (file: Attachment) => void;
  /** The session the entries belong to — answers resolve staged files by it. */
  sessionId?: string;
  /** Opens the chat's Tool of Thoughts pane, once the chat has one and no turn runs. */
  onReview?: () => void;
}) {
  // The show/hide-tool-calls and show/hide-thinking toggles live in the
  // header; off, those rows drop out and the thread reads as the conversation
  // alone — every index below is taken over what remains, so grouping, finals
  // and the tail stay coherent. Thinking off leaves answers only, with a
  // static "Thinking ..." holding the turn's place while it runs.
  const { showTools, showThinking } = usePrefs();
  // The Ask tool's row never shows: its question card is the exchange itself.
  const visible = entries.filter(
    (entry) =>
      (showTools || entry.kind !== "tool") &&
      (showThinking || entry.kind !== "thinking") &&
      !(entry.kind === "tool" && entry.name === "Ask"),
  );
  const last = visible.length - 1;
  // Room under the last line, so a fresh question can scroll to the top of the
  // leaf and its answer fill in beneath: the leaf's height less the last turn
  // (question through the end), less the column's vertical padding. It shrinks
  // as the answer grows and reaches zero once the turn fills the leaf — the
  // list never scrolls past its own end. Written straight to the element in a
  // layout effect, so the room exists by the time the console scrolls the new
  // question up (its effect runs after this one, in the same commit); the
  // observer catches growth that isn't an entry — an opened card, a resize.
  const listRef = useRef<HTMLOListElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const list = listRef.current;
    if (!el || !list) return;
    const measure = () => {
      const spacer = spacerRef.current;
      const end = endRef.current;
      const turns = list.querySelectorAll<HTMLElement>("[data-turn]");
      const turn = turns[turns.length - 1];
      if (!spacer || !end) return;
      const tail = turn ? end.getBoundingClientRect().top - turn.getBoundingClientRect().top : Infinity;
      spacer.style.height = `${Math.max(0, el.clientHeight - tail - 48)}px`;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    observer.observe(list);
    return () => observer.disconnect();
  }, [entries, showTools, showThinking, scrollRef, endRef]);
  const tail = visible[last];
  // The agent's work between two things said — thoughts, memories, tool
  // calls — folds into one line (work.tsx), so the thread reads as the
  // conversation; each run of it is one group, everything else its own.
  // An answered pause (tool calls allowed, a folder, a credential) sitting
  // in the work joins it as a step, so one turn is one fold; a live pause,
  // or one with no work beside it, stands as its own card.
  const workish = (j: number) => isWork(visible[j]) || (isPause(visible[j]) && j !== last);
  // A step that made a file ends its fold, so the file's card stands where it
  // was made; the third number is where the whole run began.
  const groups: Array<[number, number, number]> = [];
  for (let i = 0; i < visible.length; i++) {
    let end = i;
    if (workish(i)) while (end + 1 <= last && workish(end + 1)) end++;
    const run = visible.slice(i, end + 1);
    if (end > i && !run.some((e) => isWork(e))) {
      for (let j = i; j <= end; j++) groups.push([j, j, j]);
    } else {
      let start = i;
      for (const cut of cutsOf(run, busy && end === last)) {
        groups.push([start, i + cut, i]);
        start = i + cut + 1;
      }
      groups.push([start, end, i]);
    }
    i = end;
  }
  // A turn in flight whose tail is work says so in that fold's own line;
  // otherwise — nothing of the model's arriving yet — the thread shows it
  // thinking.
  const pending = busy && !isWork(tail) && !(tail?.kind === "answer" && tail.live);
  // The final answer of each turn — the one that carries the copy/model/token
  // footer. Walking back from the end, the first answer after each user line.
  const finals = new Set<number>();
  let open = true;
  for (let i = last; i >= 0; i--) {
    const kind = visible[i]?.kind;
    if (kind === "user" || kind === "opening") open = true;
    else if (kind === "answer" && open) {
      finals.add(i);
      open = false;
    }
  }
  return (
    <div className="relative min-h-0 flex-1">
      <div ref={scrollRef} onScroll={onScroll} className="relative -mx-3 h-full overflow-y-auto px-3 py-6 [scrollbar-width:none] [mask-image:linear-gradient(to_bottom,transparent,black_24px,black_calc(100%-24px),transparent)] [&::-webkit-scrollbar]:hidden">
        {visible.length === 0 ? (
          <div className="flex h-full items-center justify-center">{empty}</div>
        ) : (
          <div className="mx-auto w-full max-w-3xl">
            {/* One 768px column (about 100 characters of answer a line) for everything — your messages, the work, its cards,
                the answer and the composer share one edge. A 12px beat between the parts of
                a turn; 16px from your message to the work under it; 32px
                between one turn and the next. */}
            {/* Focus in the transcript is a quiet ring — saffron is kept for
                what waits on you. */}
            <ol
              ref={listRef}
              className="flex flex-col gap-3 [--color-ring:rgb(255_255_255/0.3)] [&_:focus-visible]:outline-foreground/30"
            >
              {groups.map(([start, end, from]) => {
                const head = visible[start];
                return (
                  <li
                    key={start}
                    data-turn={head?.kind === "user" || head?.kind === "opening" ? "" : undefined}
                    className={cn(
                      "scroll-mt-6",
                      (head?.kind === "user" || head?.kind === "opening") && start > 0 && "mt-5",
                      (isWork(head) || isPause(head)) && visible[start - 1]?.kind === "user" && "mt-1",
                    )}
                  >
                    {isWork(head) || (isPause(head) && visible.slice(start, end + 1).some((e) => isWork(e))) ? (
                      <WorkBlock
                        entries={visible.slice(start, end + 1).filter((e): e is Work => isWork(e) || isPause(e))}
                        before={visible.slice(from, start).filter((e): e is Work => isWork(e) || isPause(e))}
                        live={busy && end === last}
                        busy={busy}
                        onOpenFile={onOpenFile}
                        onReview={onReview}
                      />
                    ) : (
                      <EntryView
                        entry={head}
                        streaming={busy && start === last}
                        final={finals.has(start)}
                        isLast={start === last}
                        busy={busy}
                        onSignIn={onSignIn}
                        onAnswer={onAnswer}
                        onDecide={onDecide}
                        onPermission={onPermission}
                        onOpenFile={onOpenFile}
                        sessionId={sessionId}
                      />
                    )}
                  </li>
                );
              })}
              {pending ? (
                <li>
                  <Pending />
                </li>
              ) : null}
            </ol>
            <div ref={endRef} />
            <div ref={spacerRef} aria-hidden />
          </div>
        )}
      </div>
      {showJump && visible.length > 0 ? (
        <Button
          variant="secondary"
          size="icon"
          onClick={onJump}
          aria-label="Jump to latest"
          title="Jump to latest"
          className="rise absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full shadow-raised"
        >
          <Icons.ArrowDown />
        </Button>
      ) : null}
    </div>
  );
}
