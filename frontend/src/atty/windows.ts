// The desktop's windows as the agent's open, see and close reach them (vasishta/computer_use):
// the desktop hands its list and the moves it allows here, and listen.ts sends the list to the
// server, which keeps it as rows ps lists, each time it changes. A window is named by twelve hex
// characters the desktop gives it, which the agent writes as window#id.

/** One window as the server's Shown has it (vasishta/computer_use/call.py). */
export type Shown = { id: string; app: string; shows: string | null; title: string; state: "front" | "open" | "minimised"; opened_by: "user" | "agent" };

/** What the server found a pointer to name (vasishta/computer_use/call.py Opening). */
export type Opening = { kind: string; id: string; chat: string | null; by: string | null };

/** What the desktop lets the agent do to its windows. */
export type Hands = {
  /** What a pointer names, in a window of the agent's own workspace; the window's id, or null when no app opens it. */
  open: (opening: Opening) => string | null;
  close: (id: string) => void;
  /** The window brought to the front, for a picture of it; the id of the one that was in front. */
  raise: (id: string) => string | null;
  /** The window's workspace in view for a moment, for a picture of it; null for the user's again. */
  glance: (id: string | null) => void;
};

let hands: Hands | null = null;
let list: Shown[] = [];
const watchers = new Set<(list: Shown[]) => void>();

/** The desktop's moves, while it is mounted. */
export function serve(given: Hands | null): void {
  hands = given;
}

export const handsOf = () => hands;

/** The desktop's list, each time it renders; the watchers hear only a change. */
export function report(next: Shown[]): void {
  if (JSON.stringify(next) === JSON.stringify(list)) return;
  list = next;
  for (const watcher of watchers) watcher(list);
}

export const windows = () => list;

export function watch(watcher: (list: Shown[]) => void): () => void {
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
  };
}

/** A new window's id: twelve hex characters, as the agent's other short ids. */
export function newId(): string {
  return [...crypto.getRandomValues(new Uint8Array(6))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A row's id as its pointer names it: the first twelve hex characters (vasishta/pointers.py short). */
const short = (id: string) => id.replaceAll("-", "").slice(0, 12);

/** What an item in an app's address holds (media.ts appHref, open-with.tsx packageHref). */
function itemOf(url: URL): { path?: unknown; id?: unknown } | null {
  const item = url.searchParams.get("item");
  if (!item) return null;
  try {
    return JSON.parse(item) as { path?: unknown; id?: unknown };
  } catch {
    return null;
  }
}

/** What a window's address shows, as its pointer: a file, a chat, a memory, a timer, a document; null for an app's own page. */
export function showsOf(href: string): string | null {
  const url = new URL(href, "http://desktop");
  const item = itemOf(url);
  const chat = url.searchParams.get("chat");
  const view = url.searchParams.get("view");
  const timer = url.pathname.startsWith("/clock/") ? url.pathname.slice("/clock/".length) : "";
  if (typeof item?.path === "string") return `file#${item.path}`;
  if (typeof item?.id === "string") return `${view === "Memory" ? "memory" : "document"}#${short(item.id)}`;
  if (url.pathname === "/chats" && chat) return `chat#${chat}`;
  return timer ? `timer#${short(timer)}` : null;
}
