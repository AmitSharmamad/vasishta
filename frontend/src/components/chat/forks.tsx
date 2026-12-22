"use client";

// The chats this one forked, and where each stands. The fork calls show as one list under the
// work they stand in (fork-list.tsx), and never as steps there; a forked chat opens in the pane
// beside the talk (beside.tsx), one at a time and never by itself. Once you have answered the one
// open there, the next that waits on you takes its place. A forked chat has no input bar, since the chat that forked it runs it, through
// tell and stop; its task is one line that opens on a press.
import { createContext, useEffect, useMemo, useState } from "react";
import { Icons } from "@/lib/icons";
import { hashOf, pointerOf, type Entry, type SignInRefusal } from "@/lib/chat-stream";
import { readChat, type AgentEvent, type ProcessRow } from "@/lib/agent-stream";
import { stateWord, toneOf } from "@/lib/status";
import { cn } from "@/lib/utils";
import { StatusDot } from "@/components/app/status-dot";
import { Button } from "@/components/ui/button";

/** What a fork call came to: the chat it made and where that stands; no chat while the running
 *  list has yet to name it, or when the call made none, and then `why` says so. `needs` is what one that waits on you needs. */
export type Fork = { chat: string | null; state: string; why?: string; needs?: string };

/** What each fork call came to, the chat open beside the talk, and what a press on one does. */
export type Forks = { made: Map<Entry, Fork>; open: string | null; onToggle: (chat: string) => void };

export const ForksContext = createContext<Forks>({ made: new Map(), open: null, onToggle: () => {} });

type Tool = Extract<Entry, { kind: "tool" }>;

/** How a forked chat's first message begins, as the server writes it. */
const FORKED = "Forked from ";

/** Where a forked chat stands while it is held for you, as the server says it. */
export const WAITING = "waiting on the user";

function bodyOf(result: string): unknown {
  try {
    return JSON.parse(pointerOf(result).body);
  } catch {
    return null;
  }
}

function recordOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** Whether a fork's result says its chat still runs: a fork not waited on answers so at once. */
export function forkRuns(result: string): boolean {
  const { state } = recordOf(bodyOf(result));
  return state === "running" || state === WAITING;
}

/** Where the chat's join and stop calls last left each chat they name. */
function settledStates(tools: Tool[]): Map<string, string> {
  const states = new Map<string, string>();
  for (const { name, result } of tools) {
    if (result === undefined) continue;
    const body = bodyOf(result);
    if (name === "join" && Array.isArray(body)) for (const row of body.map(recordOf)) states.set(hashOf(String(row.chat)), String(row.state));
    const { chats } = recordOf(body);
    if (name === "stop" && Array.isArray(chats)) for (const chat of chats) states.set(hashOf(String(chat)), "stopped");
  }
  return states;
}

/** A fork call that made no chat, in the words its result gives. */
function madeNone(result: string): Fork {
  const { refusal, message } = recordOf(bodyOf(result));
  return { chat: null, state: refusal ? "refused" : "failed", why: message ? String(message) : pointerOf(result).body };
}

/** What each fork call came to. Its chat is named by its result, or, while the call waits for
 *  it, by the running chat under this one that was asked its task. A call still without a
 *  result once the turn is over (`busy` is false) was stopped with it. */
export function forksOf(chat: string, entries: Entry[], running: ProcessRow[], busy: boolean): Map<Entry, Fork> {
  const tools = entries.filter((entry): entry is Tool => entry.kind === "tool");
  const states = settledStates(tools);
  const runs = new Set(running.map((row) => hashOf(row.chat)));
  const children = running.filter((row) => row.parent !== null && hashOf(row.parent) === chat);
  const made = new Map<Entry, Fork>();
  for (const tool of tools.filter(({ name }) => name === "fork")) {
    if (tool.result === undefined) {
      const task = String(recordOf(tool.args).task);
      const taken = new Set([...made.values()].map((fork) => fork.chat));
      const child = children.find((row) => row.asked.includes(task) && !taken.has(hashOf(row.chat)));
      made.set(tool, { chat: child ? hashOf(child.chat) : null, state: child || busy ? "running" : "stopped" });
      continue;
    }
    const answer = recordOf(bodyOf(tool.result));
    if (typeof answer.chat !== "string") {
      made.set(tool, madeNone(tool.result));
      continue;
    }
    const id = hashOf(answer.chat);
    made.set(tool, { chat: id, state: runs.has(id) ? "running" : (states.get(id) ?? String(answer.state)) });
  }
  return made;
}

/** What a sign-in asks of you, by what stopped the call. */
const SIGN_IN: Record<SignInRefusal, string> = {
  auth_missing: "Needs setting up",
  credential_missing: "Needs a credential",
  sign_in_required: "Needs a sign-in",
  credential_expired: "Needs a new sign-in",
  credential_rejected: "Needs a new credential",
};

/** What a chat held for you needs, off the last thing it says: a sign-in, or its reason for the
 *  call it asks to make. Null for a chat that is not held. */
function needOf(last: AgentEvent | undefined): string | null {
  if (last?.kind === "signin") return SIGN_IN[last.refusal];
  if (last?.kind === "ask") return typeof last.call.reason === "string" ? last.call.reason : "Asks to make a call";
  return null;
}

type Held = { chat: string; needs: string };

async function heldOf(chat: string): Promise<Held[]> {
  const events = await readChat(chat).catch(() => []);
  const needs = needOf(events.at(-1));
  return needs === null ? [] : [{ chat, needs }];
}

/** Those of these chats that are held for you, each read once whenever the list changes. */
function useHeld(chats: string[]): Held[] {
  const list = chats.join(" ");
  const [held, setHeld] = useState<Held[]>([]);
  useEffect(() => {
    if (!list) return;
    let left = false;
    void Promise.all(list.split(" ").map(heldOf)).then((all) => {
      if (!left) setHeld(all.flat());
    });
    return () => {
      left = true;
    };
  }, [list]);
  return held.filter(({ chat }) => chats.includes(chat));
}

/** What each fork call came to, and the forked chats held for you. A held chat leaves the
 *  running list with no answer yet, so only a chat in that place is read to tell. */
export function useForks(chat: string, entries: Entry[], running: ProcessRow[], busy: boolean): { made: Map<Entry, Fork>; waiting: string[] } {
  const found = useMemo(() => forksOf(chat, entries, running, busy), [chat, entries, running, busy]);
  const runs = new Set(running.map((row) => hashOf(row.chat)));
  const quiet = [...found.values()].flatMap((fork) => {
    const unanswered = fork.state === "running" || fork.state === WAITING;
    return fork.chat !== null && unanswered && !runs.has(fork.chat) ? [fork.chat] : [];
  });
  const held = useHeld(quiet);
  const made = new Map<Entry, Fork>();
  for (const [tool, fork] of found) {
    const own = held.find(({ chat }) => chat === fork.chat);
    made.set(tool, own ? { ...fork, state: WAITING, needs: own.needs } : fork);
  }
  return { made, waiting: held.map(({ chat }) => chat) };
}

/** What is open beside the talk. Once the chat open there no longer waits on you, the next one
 *  that does takes its place; after the last, nothing is open. */
export function useOpened(waiting: string[]): [string | null, (what: string | null) => void] {
  const [opened, setOpened] = useState<string | null>(null);
  /** The chat open there while it waits on you. */
  const [asking, setAsking] = useState<string | null>(null);
  const now = opened !== null && waiting.includes(opened) ? opened : null;
  if (now !== asking) {
    setAsking(now);
    if (now === null && asking === opened) setOpened(waiting[0] ?? null);
  }
  return [opened, setOpened];
}

/** Why a chat was forked, in the call's own words. */
export function reasonOf(tool: Tool): string {
  const { reason } = recordOf(tool.args);
  return typeof reason === "string" && reason ? reason : "Forked chat";
}

/** The name and the state of a forked chat's pane. One forked by another fork is not among this
 *  chat's calls, so it goes by the plain name, and shows a state only while it runs. */
export function paneOf(chat: string, made: Map<Entry, Fork>, running: ProcessRow[]): { name: string; state?: string } {
  const own = [...made].find(([, fork]) => fork.chat === chat);
  if (own?.[0].kind === "tool") return { name: reasonOf(own[0]), state: own[1].state };
  return { name: "Forked chat", state: running.some((row) => hashOf(row.chat) === chat) ? "running" : undefined };
}

/** Where a forked chat stands, as a dot, saffron while it waits on you; its word on hover and for a screen reader. */
export function ForkDot({ state }: { state: string }) {
  return (
    <span title={stateWord(state)} className="inline-flex">
      <StatusDot tone={toneOf(state)} className={cn(state === WAITING && "bg-accent")} />
      <span className="sr-only">{stateWord(state)}</span>
    </span>
  );
}

/** What a forked chat was asked, without the line naming its parent; null for any other chat. */
export function briefOf(entries: Entry[]): string | null {
  const first = entries[0];
  if (first?.kind !== "user" || !first.text.startsWith(FORKED)) return null;
  return first.text.slice(first.text.indexOf("\n\n") + 2);
}

/** A forked chat's task over its talk: one line, the whole of it on a press. */
export function Brief({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Button
      variant="secondary"
      aria-expanded={open}
      onClick={() => setOpen(!open)}
      className="mt-4 h-auto max-h-[40%] w-full shrink-0 items-start justify-start gap-3 px-4 py-3 text-left text-ui font-normal text-muted-foreground"
    >
      <span className={cn("min-w-0 flex-1", open ? "max-h-full overflow-y-auto break-words whitespace-pre-line" : "truncate")}>{text}</span>
      <Icons.Disclose className={cn("mt-1 size-3.5 text-faint transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
    </Button>
  );
}
