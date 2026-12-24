// What the scene shows beyond the desktop itself: the services you have, and what your chats did
// with them. Read again each time you step back.
import { useEffect, useState } from "react";
import type { ChatList, ChatRow, Journey, JourneyMemory } from "@/lib/agent";

export type Story = { chats: ChatRow[]; services: string[]; memories: JourneyMemory[]; journey: Pick<Journey, "links" | "seen" | "cited"> };

/** The most chats the server gives at once. */
const MOST = 100;

async function read<Answer>(path: string, signal: AbortSignal): Promise<Answer | null> {
  const res = await fetch(`/api/agent/${path}`, { signal }).catch(() => null);
  return res?.ok ? ((await res.json()) as Answer) : null;
}

/** The memories, the newest first. */
const newest = (memories: JourneyMemory[]) => [...memories].sort((a, b) => b.created_at.localeCompare(a.created_at));

export function useStory(first: ChatRow[], out: boolean): Story {
  const [story, setStory] = useState<Story>({ chats: first, services: [], memories: [], journey: { links: [], seen: [], cited: [] } });
  useEffect(() => {
    if (!out) return;
    const gone = new AbortController();
    const change = (part: Partial<Story>) => !gone.signal.aborted && setStory((was) => ({ ...was, ...part }));
    void read<ChatList>(`chats?limit=${MOST}`, gone.signal).then((list) => list && change({ chats: list.chats }));
    void read<{ name: string }[]>("services", gone.signal).then((all) => all && change({ services: all.map(({ name }) => name) }));
    void read<Journey>("journey", gone.signal).then((journey) => journey && change({ journey, memories: newest(journey.memories) }));
    return () => gone.abort();
  }, [out]);
  return story;
}

/** The most services in the arc: more would not be told apart. */
const STATIONS = 9;

/** What stands round the agent: what it calls now, then the services used most, in the order of their names. */
export function stationsOf(calling: string[], { services, journey }: Pick<Story, "services" | "journey">): string[] {
  const used = (name: string) => journey.cited.filter(({ service }) => service === name).length;
  const often = [...services].sort((a, b) => used(b) - used(a) || a.localeCompare(b));
  return [...new Set([...calling, ...often])].slice(0, STATIONS).sort((a, b) => a.localeCompare(b));
}
