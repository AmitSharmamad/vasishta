// The user's chats by day, and what joins two of them on different days.
import type { ChatRow, Journey } from "@/lib/agent";

export type Day = { name: string; chats: ChatRow[] };

/** As many chats a day as there is room to read. */
const MOST = 6;
const LINKS_MOST = 6;
const A_DAY = 24 * 60 * 60 * 1000;

/** Whole days between a moment and today's midnight: 0 today, 1 yesterday. */
export function daysAgo(at: string, now: Date): number {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.max(0, Math.ceil((midnight - new Date(at).getTime()) / A_DAY));
}

/** The newest chats of today, of yesterday and of before, the oldest day first. */
export function daysOf(chats: ChatRow[], now: Date): Day[] {
  const of = (is: (ago: number) => boolean) => chats.filter(({ at }) => is(daysAgo(at, now))).slice(0, MOST);
  return [
    { name: "Earlier", chats: of((ago) => ago > 1) },
    { name: "Yesterday", chats: of((ago) => ago === 1) },
    { name: "Today", chats: of((ago) => ago === 0) },
  ];
}

/** When a chat was last talked in: its hour today and yesterday, its day before that. */
export function whenOf(at: string, now: Date): string {
  const when = new Date(at);
  if (daysAgo(at, now) < 2) return when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return when.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
}

/** Two chats joined, by their ids. */
export type Join = { from: string; to: string };

/** The chats of different days that rest on each other: one carried on or named the other, or both used one memory. */
export function joinsOf(days: Day[], { links, seen }: Pick<Journey, "links" | "seen">): Join[] {
  const dayOf = new Map(days.flatMap(({ chats }, n) => chats.map(({ id }) => [id, n] as const)));
  const used = Map.groupBy(seen.filter((one) => one.used > 0), ({ memory }) => memory);
  const byMemory = [...used.values()].flatMap((all) => all.slice(1).map((one, n): Join => ({ from: all[n]!.chat, to: one.chat })));
  const all = [...links.map(({ source, target }): Join => ({ from: target, to: source })), ...byMemory];
  const apart = all.filter(({ from, to }) => dayOf.has(from) && dayOf.has(to) && dayOf.get(from) !== dayOf.get(to));
  return [...new Map(apart.map((join) => [[join.from, join.to].sort().join(" "), join])).values()].slice(0, LINKS_MOST);
}

/** The services a chat called, by name. */
export const servicesOf = (chat: string, cited: Journey["cited"]) => [...new Set(cited.filter((one) => one.chat === chat).map(({ service }) => service))];

/** The chats that called a service, the newest first, each with what it called there. */
export function usersOf(service: string, chats: ChatRow[], cited: Journey["cited"]): { chat: ChatRow; keys: string[] }[] {
  const keys = (id: string) => cited.filter((one) => one.chat === id && one.service === service).map(({ key }) => key);
  return chats.map((chat) => ({ chat, keys: keys(chat.id) })).filter(({ keys: its }) => its.length > 0);
}
