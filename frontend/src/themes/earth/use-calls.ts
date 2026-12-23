// The calls of the chats that run now, read from each chat's own stream while the user looks from
// outside the desktop.
import { useEffect, useState } from "react";
import { followChat } from "@/lib/agent-stream";
import { heard, isOver, type Call } from "./calls";

/** The most chats followed at once: a browser keeps few connections to one server. */
const FOLLOWED = 2;
/** What a chat's stream tells in its first moment was done before the user looked. */
const PAST_MS = 300;
/** How often what is over is let go. */
const TIDY_MS = 1000;

async function follow(chat: string, signal: AbortSignal, take: (change: (calls: Call[]) => Call[]) => void): Promise<void> {
  const turn = await followChat(chat, signal);
  if (!turn) return;
  const from = performance.now();
  for await (const event of turn.events) {
    const now = performance.now();
    const past = now - from < PAST_MS && event.kind === "tool_result";
    take((calls) => (past ? calls.filter((call) => event.id !== call.id) : heard(calls, chat, event, now)));
  }
}

/** The calls on their way now, the oldest first; none unless `on`. */
export function useCalls(chats: string[], on: boolean): Call[] {
  const [calls, setCalls] = useState<Call[]>([]);
  const followed = on ? chats.slice(0, FOLLOWED).join(" ") : "";
  useEffect(() => {
    if (!followed) return;
    const gone = new AbortController();
    // A stream that breaks, or is left, only ends what is shown of it.
    for (const chat of followed.split(" ")) follow(chat, gone.signal, setCalls).catch(() => {});
    return () => gone.abort();
  }, [followed]);
  const some = calls.length > 0;
  useEffect(() => {
    if (!some) return;
    const tidy = setInterval(() => setCalls((all) => all.filter((call) => !isOver(call, performance.now()))), TIDY_MS);
    return () => clearInterval(tidy);
  }, [some]);
  return on ? calls : [];
}
