"use client";

// The forks a stretch of work made (work.tsx), as one list: a line that counts them, then the
// forks. Those that wait on you come first and say what they need, then
// those that run, then those that ended without an answer, then the answered ones by name in a
// grid. A press opens a fork's chat in the pane
// beside the talk and another closes it; the press of a refused one says why. The list folds to
// its line once every fork has ended. A fork made alone is its row, with no line over it.
import { useContext, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Icons } from "@/lib/icons";
import { pointerOf, type Entry } from "@/lib/chat-stream";
import { stateWord } from "@/lib/status";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ForkDot, ForksContext, WAITING, reasonOf, type Fork } from "./forks";
import { anchorId, usePointers } from "./pointers";
import { ToolGlyph } from "./tool-icons";

type Tool = Extract<Entry, { kind: "tool" }>;

/** One fork as the list draws it; `name` is what tells its reason from the others'. */
type Row = { tool: Tool; fork: Fork; name: string };

/** The longest name, in letters, that the grid's narrow columns hold whole. */
const NARROW = 16;

/** How many words these lists begin with in common, leaving each at least one of its own. */
function sharedStart(lists: string[][]): number {
  const most = Math.min(...lists.map((words) => words.length)) - 1;
  let count = 0;
  while (count < most && lists.every((words) => words[count] === lists[0]![count])) count += 1;
  return count;
}

/** Each reason without the words that all of them begin or end with. */
export function namesOf(reasons: string[]): string[] {
  if (reasons.length < 2) return reasons;
  const lists = reasons.map((reason) => reason.split(" "));
  const start = sharedStart(lists);
  const rests = lists.map((words) => words.slice(start));
  const end = sharedStart(rests.map((words) => words.toReversed()));
  return rests.map((words) => words.slice(0, words.length - end).join(" "));
}

/** A fork's button: opens its chat, or says why it made none. It is named by the whole reason. */
function ForkButton({ row, className, children }: { row: Row; className?: string; children: ReactNode }) {
  const { open, onToggle } = useContext(ForksContext);
  const { chat, state, why, needs } = row.fork;
  const reason = reasonOf(row.tool);
  const look: ComponentProps<typeof Button> = {
    variant: "ghost",
    title: reason,
    "aria-label": [reason, stateWord(state), needs].filter(Boolean).join(", "),
    className: cn("tap h-auto justify-start rounded-lg px-3 font-normal hover:bg-wash", className),
  };
  if (why !== undefined)
    return (
      <Popover>
        <PopoverTrigger asChild>
          <Button {...look}>{children}</Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="text-ui">
          {why}
        </PopoverContent>
      </Popover>
    );
  if (chat === null) return <Button {...look} disabled>{children}</Button>;
  const shown = open === chat;
  return (
    <Button {...look} aria-pressed={shown} onClick={() => onToggle(chat)} className={cn(look.className, shown && "bg-wash")}>
      {children}
    </Button>
  );
}

/** Where a fork stands in the list, which a jump to its call's pointer scrolls to and flashes. */
function ForkPlace({ tool, className, children }: { tool: Tool; className?: string; children: ReactNode }) {
  const { target } = usePointers();
  const { hash } = pointerOf(tool.result ?? "");
  const jumped = hash !== null && target?.hash === hash;
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (jumped) ref.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [jumped, target?.n]);
  return (
    <li ref={ref} id={hash ? anchorId(hash) : undefined} className={cn("relative min-w-0 scroll-mt-16", className)}>
      {jumped ? <span key={target.n} className="pointer-flash pointer-events-none absolute inset-0 rounded-lg" aria-hidden /> : null}
      {children}
    </li>
  );
}

/** A fork that has not answered, across the list: its name, then what it needs of you or its state. */
function ForkRow({ row }: { row: Row }) {
  const { open } = useContext(ForksContext);
  const { chat, state, needs } = row.fork;
  const opens = chat !== null && open !== chat;
  return (
    <ForkPlace tool={row.tool} className="col-span-full grid grid-cols-subgrid border-border not-first:border-t">
      <ForkButton row={row} className="col-span-full grid min-h-11 grid-cols-subgrid items-center gap-x-3 text-left">
        <ForkDot state={state} />
        <span className="truncate font-medium text-foreground">{row.name}</span>
        <span className="truncate text-muted-foreground">{needs ?? stateWord(state)}</span>
        {opens ? <Icons.ChevronRight className="size-4 text-faint" aria-hidden /> : <span />}
      </ForkButton>
    </ForkPlace>
  );
}

/** A fork that has answered, in the grid: a check and its name. */
function AnsweredCell({ row }: { row: Row }) {
  return (
    <ForkPlace tool={row.tool}>
      <ForkButton row={row} className="flex min-h-9 w-full items-center gap-2">
        <Icons.Check className="size-3.5 shrink-0 text-success" aria-hidden />
        <span className="truncate text-foreground">{row.name}</span>
      </ForkButton>
    </ForkPlace>
  );
}

function Rows({ unanswered, answered }: { unanswered: Row[]; answered: Row[] }) {
  const narrow = answered.every((row) => row.name.length <= NARROW);
  return (
    <>
      {unanswered.length ? (
        <ul className="grid grid-cols-[auto_fit-content(50%)_minmax(0,1fr)_auto]">
          {unanswered.map((row, i) => (
            <ForkRow key={i} row={row} />
          ))}
        </ul>
      ) : null}
      {answered.length ? (
        <ul className={cn("grid", narrow && "grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]", unanswered.length > 0 && "mt-2 border-t border-border pt-2")}>
          {answered.map((row, i) => (
            <AnsweredCell key={i} row={row} />
          ))}
        </ul>
      ) : null}
    </>
  );
}

/** The line's count: how many wait on you, else how many have answered. While some wait it is
 *  the chat's sign of that (`gate-arrive`), which its tab and the desktop's bar look for. */
function Count({ waiting, answered, all }: { waiting: number; answered: number; all: number }) {
  if (waiting) return <span className="gate-arrive shrink-0 scroll-mt-12 text-accent">{waiting === 1 ? "1 waits for you" : `${waiting} wait for you`}</span>;
  return <span className="shrink-0 text-muted-foreground">{answered === all ? "All answered" : `${answered} of ${all} answered`}</span>;
}

/** The forks among these calls; nothing when there is none. */
export function ForkList({ tools }: { tools: Tool[] }) {
  const { made } = useContext(ForksContext);
  const { target } = usePointers();
  // null: open until every fork has ended. A click makes it the reader's.
  const [open, setOpen] = useState<boolean | null>(null);
  const [dismissed, setDismissed] = useState(0);
  const forks = tools.flatMap((tool) => {
    const fork = made.get(tool);
    return fork ? [{ tool, fork }] : [];
  });
  if (!forks.length) return null;

  const names = namesOf(forks.map(({ tool }) => reasonOf(tool)));
  const rows = forks.map((fork, i) => ({ ...fork, name: names[i]! }));
  const waiting = rows.filter((row) => row.fork.state === WAITING);
  const running = rows.filter((row) => row.fork.state === "running");
  const answered = rows.filter((row) => row.fork.state === "answered");
  const unable = rows.filter((row) => ![...waiting, ...running, ...answered].includes(row));
  const list = <Rows unanswered={[...waiting, ...running, ...unable]} answered={answered} />;
  if (rows.length === 1) return <div className="-mx-3 mt-2">{list}</div>;

  const jumped = target !== null && target.n > dismissed && tools.some((tool) => pointerOf(tool.result ?? "").hash === target.hash);
  const shown = (open ?? waiting.length + running.length > 0) || jumped;
  const toggle = () => {
    if (jumped) setDismissed(target.n);
    setOpen(!shown);
  };
  return (
    <section aria-label="Forked chats" className="mt-2">
      <Button variant="ghost" onClick={toggle} aria-expanded={shown} className="-ml-1 flex h-8 w-full justify-start gap-2 px-1 text-ui font-normal hover:bg-transparent">
        <span className="grid size-6 shrink-0 place-items-center rounded-full border border-border bg-card" aria-hidden>
          <ToolGlyph name="fork" className="size-3 text-muted-foreground" />
        </span>
        <span className="truncate text-foreground">{rows.length} forked chats</span>
        <span className="flex-1" />
        <Count waiting={waiting.length} answered={answered.length} all={rows.length} />
        <Icons.Disclose className={cn("size-3.5 shrink-0 text-faint transition-transform motion-reduce:transition-none", shown && "rotate-180")} aria-hidden />
      </Button>
      {shown ? (
        <div className="unfold ml-8 max-md:ml-0">
          <div className="-mx-3">{list}</div>
        </div>
      ) : null}
    </section>
  );
}
