"use client";

// Every keyboard shortcut, in one list: what it does, its keys, where it works
// and the test a key press must pass. The handlers (components/vasishta/
// shortcuts.tsx everywhere, components/os/desktop.tsx on the desktop), the
// Keyboard shortcuts dialog (Ctrl /) and Settings › General › Keyboard
// shortcuts all read it, so what the dialog says is what the keys do, and a
// shortcut turned off in Settings is off everywhere. The app shortcuts follow
// the dock's order, as Windows numbers its taskbar (Win 1…9); Help is F1, the
// key every system gives it.
import { readPrefs } from "./prefs";

export type ShortcutGroup = "General" | "Apps" | "Desktop";

export type Shortcut = {
  id: string;
  group: ShortcutGroup;
  label: string;
  /** Each way to press it, as keys; "Mod" is ⌘ on a Mac and Ctrl elsewhere. */
  keys: string[][];
  /** Where it works: the whole app, or the desktop (/os) only. */
  where: "app" | "desktop";
  /** Always on: the way out of a menu or a layer is never turned off. */
  fixed?: boolean;
  test: (e: KeyboardEvent) => boolean;
};

const mod = (e: KeyboardEvent) => e.metaKey || e.ctrlKey;
const plain = (e: KeyboardEvent) => !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;
const alt = (e: KeyboardEvent, digit: string) => e.altKey && !mod(e) && !e.shiftKey && e.code === `Digit${digit}`;

/** Whether the user signs in by hand, and so may lock and log out. The packaged desktop app signs its one user in itself. */
export const SIGNS_IN = process.env.NEXT_PUBLIC_VASISHTA_DESKTOP !== "1";

export const SHORTCUTS: Shortcut[] = [
  { id: "search", group: "General", label: "Search or ask", keys: [["Mod", "K"], ["Ctrl", "Space"]], where: "desktop", test: (e) => (mod(e) && !e.shiftKey && e.key.toLowerCase() === "k") || (e.ctrlKey && e.code === "Space") },
  { id: "new-chat", group: "General", label: "New chat", keys: [["Mod", "Shift", "O"]], where: "app", test: (e) => mod(e) && e.shiftKey && e.key.toLowerCase() === "o" },
  { id: "settings", group: "General", label: "Settings", keys: [["Mod", ","]], where: "app", test: (e) => mod(e) && !e.shiftKey && !e.altKey && e.key === "," },
  { id: "shortcuts", group: "General", label: "Keyboard shortcuts", keys: [["Mod", "/"]], where: "app", test: (e) => mod(e) && !e.altKey && (e.key === "/" || e.code === "Slash") },
  { id: "help", group: "General", label: "Manual", keys: [["F1"]], where: "app", test: (e) => plain(e) && e.key === "F1" },
  { id: "app-chat", group: "Apps", label: "Chat", keys: [["Alt", "1"]], where: "desktop", test: (e) => alt(e, "1") },
  { id: "app-library", group: "Apps", label: "Library", keys: [["Alt", "2"]], where: "desktop", test: (e) => alt(e, "2") },
  { id: "app-terminal", group: "Apps", label: "Terminal", keys: [["Alt", "3"]], where: "desktop", test: (e) => alt(e, "3") },
  { id: "apps", group: "Apps", label: "All apps", keys: [["Alt", "0"]], where: "desktop", test: (e) => alt(e, "0") },
  { id: "switch", group: "Desktop", label: "Switch between windows", keys: [["Alt", "Tab"], ["Alt", "`"]], where: "desktop", test: (e) => e.altKey && (e.key === "Tab" || e.code === "Backquote") },
  { id: "close-layer", group: "Desktop", label: "Close a menu or the overview", keys: [["Esc"]], where: "desktop", fixed: true, test: (e) => e.key === "Escape" },
  ...(SIGNS_IN
    ? [{ id: "lock", group: "Desktop", label: "Lock", keys: [["⌘", "L"]], where: "desktop", test: (e) => e.metaKey && e.key.toLowerCase() === "l" } satisfies Shortcut]
    : []),
];

/** Whether a shortcut is on: shortcuts as a whole, then this one. Read at the key press, so a change in Settings lands at once. */
export function shortcutOn(id: string): boolean {
  if (SHORTCUTS.find((s) => s.id === id)?.fixed) return true;
  const { shortcuts } = readPrefs();
  return shortcuts.on && !shortcuts.off.includes(id);
}

/** The shortcut a key press is, when it's on and works here (the desktop hears the app's too). */
export function shortcutFor(e: KeyboardEvent, where: "app" | "desktop"): Shortcut | undefined {
  return SHORTCUTS.find((s) => (s.where === where || (where === "desktop" && s.where === "app")) && s.test(e) && shortcutOn(s.id));
}

/** The keys as this platform names them: ⌘ on a Mac, Ctrl elsewhere. */
export function keysFor(keys: string[], mac: boolean): string[] {
  return keys.map((k) => (k === "Mod" ? (mac ? "⌘" : "Ctrl") : k === "Alt" && mac ? "⌥" : k));
}
