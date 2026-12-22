// The desktop as this browser tab last had it: its windows, the workspace in view and the chat
// on the ground, so a reload brings them back. It is kept for the tab alone (sessionStorage):
// a tab opened fresh starts with no window, and closing the tab forgets a window that will not load.
import type { Win } from "./desktop";
import { appOf } from "./links";

const KEY = "vasishta:desktop";

export type SavedDesktop = { wins: Win[]; space: number; chat: string | null };

export function saveDesktop(desktop: SavedDesktop): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(desktop));
  } catch {
    /* storage blocked or full: the desktop lasts as long as the page */
  }
}

/** The desktop to bring back; null when none is kept, or when what is kept is not of this shape. */
export function savedDesktop(): SavedDesktop | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as unknown;
    return isDesktop(kept) ? { ...kept, wins: kept.wins.map(reopened) } : null;
  } catch {
    return null;
  }
}

/** Forgets it, as the user logs out. */
export function forgetDesktop(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked: nothing was kept */
  }
}

/** A window as it opens again: at the address it was on, with no address left to be sent to. */
function reopened(win: Win): Win {
  const at = appOf(win.at) === "chats" ? chatsAgain(win) : win.at;
  return { ...win, start: at, at, goTo: undefined };
}

/** Chats opens on its tabs, never on its last address: that one may hold a draft, which would be sent again. */
function chatsAgain(win: Win): string {
  const front = win.shows?.startsWith("chat#") ? win.shows.slice("chat#".length) : null;
  return front ? `/chats?restore=1&front=${encodeURIComponent(front)}` : "/chats?restore=1";
}

function isDesktop(kept: unknown): kept is SavedDesktop {
  if (typeof kept !== "object" || kept === null) return false;
  const { wins, space, chat } = kept as Record<string, unknown>;
  const chatFits = chat === null || typeof chat === "string";
  return typeof space === "number" && chatFits && Array.isArray(wins) && wins.every(isWindow);
}

function isWindow(kept: unknown): kept is Win {
  if (typeof kept !== "object" || kept === null) return false;
  const win = kept as Record<string, unknown>;
  const numbers = [win.id, win.space, win.z];
  const words = [win.key, win.start, win.at, win.title];
  return numbers.every((one) => typeof one === "number") && words.every((one) => typeof one === "string") && typeof win.hidden === "boolean";
}
