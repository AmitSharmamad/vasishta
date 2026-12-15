"use client";

// The console's own preferences — the handful of client-side choices the web
// face owns outright, with no server behind them. Today: how tool calls read
// (Human: sentences and rendered responses; Agent: the function calls and
// strings the model sees), whether they show at all, whether thinking blocks
// show at all, whether the context rail sits open, and which model the console
// asks for (the composer's picker; one of /settings' switchable specs).
// A thinking block is open while it streams, folded once done, a click away
// after — unless the thinking toggle is off, in which case thinking rows drop
// out and a static "Thinking ..." holds their place while a turn runs.
// Persisted to localStorage and shared across leaves through a tiny external
// store read with useSyncExternalStore, so the snapshot is pure (a stable
// reference until a set) — the same shape <Shell/> uses for the rail's
// open/closed bit. Also the permission mode turns ask for (the composer's
// picker beside the model's), whether chats open on the desktop (/os), and
// how that desktop looks (its theme, drawn by components/os/os.css and src/themes).
import { useSyncExternalStore } from "react";
import { migrated } from "./storage";
import { PHOTOS, type Photo } from "./wallpapers";
import { POINTER_SIZES, type PointerSize } from "@/components/os/cursors";
import { LOOK_NAMES, type LookName } from "@/themes";

/** How tool calls read across the transcript. */
export type View = "human" | "agent";

/** How the app looks and sounds (Settings › Appearance): light or dark and how much moves,
 *  on the whole app (<html data-mode data-motion>, lib/appearance.tsx); then what
 *  sits behind the desktop, which the theme and os.css draw; then whether typing
 *  and clicks make a sound (lib/sounds.ts). */
export type Theme = {
  /** The theme the desktop wears (src/themes). */
  look: LookName;
  /** Dark, light, or whatever the system says. */
  mode: "dark" | "light" | "system";
  /** Whatever the system asks, or always still. */
  motion: "system" | "reduce";
  /** What sits behind the chat and the windows: the rings drawn for the desktop, or a photograph (lib/wallpapers.ts). */
  wallpaper: "rings" | Photo;
  /** How large the pointers are drawn, in pixels (components/os/cursors.ts). */
  pointer: PointerSize;
  /** Whether the user's typing and mouse clicks make their sounds (lib/sounds.ts). */
  sounds: boolean;
  /** What a key sounds like: made live with Web Audio, or a real blue switch keyboard's recording (public/sounds). */
  keys: (typeof KEY_SOUNDS)[number];
  /** How loud the sounds play, from 0 to 1. */
  volume: number;
};

/** The two key sounds, made live first. */
export const KEY_SOUNDS = ["synthesised", "recorded"] as const;

export type Prefs = {
  /** The model spec a turn is sent with; null rides the server's startup --model. */
  model: string | null;
  /** Tool calls as sentences and rendered responses, or as the model made and saw them. */
  view: View;
  /** Whether tool-call rows show in the transcript at all, or the thread reads
   *  as the conversation alone. */
  showTools: boolean;
  /** Whether thinking blocks show in the transcript. Off, they drop out and
   *  the thread reads as the conversation's answers alone, with a static
   *  "Thinking ..." while a turn runs. */
  showThinking: boolean;
  /** Whether the Tool of Thoughts (the chat read back as its steps) sits open
   *  beside a chat that has run a step. */
  showThoughts: boolean;
  /** Which way the Tool of Thoughts draws its tree: top to bottom, or left to right. */
  thoughtsDirection: "down" | "right";
  /** Whether chats open on the desktop (/os): the chat as the ground, the
   *  rest of the app as windows over it (components/os). For now always on:
   *  the desktop is the only page (proxy.ts), whatever was stored. */
  desktop: boolean;
  /** How the desktop looks. */
  theme: Theme;
  /** Keyboard shortcuts (lib/shortcuts.ts): all of them on or off, and the ones turned off. */
  shortcuts: { on: boolean; off: string[] };
};

export const PREF_DEFAULTS: Prefs = {
  model: null,
  view: "human",
  showTools: true,
  showThinking: true,
  showThoughts: true,
  thoughtsDirection: "down",
  desktop: true,
  shortcuts: { on: true, off: [] },
  theme: { look: "vasishta", mode: "dark", motion: "system", wallpaper: "lake", pointer: "24", sounds: true, keys: "synthesised", volume: 0.3 },
};

const KEY = "vasishta:prefs";

const WALLPAPERS: string[] = ["rings", ...PHOTOS.map((photo) => photo.value)];

/** The theme as saved, a look no longer offered left behind for the default; a background no longer offered (an older
 *  build's drawn ones, or none) is the default photograph. */
function themeOf(saved: Partial<Theme> | undefined): Theme {
  const { look, mode, motion, wallpaper, pointer, sounds, keys, volume } = { ...PREF_DEFAULTS.theme, ...saved };
  return {
    look: LOOK_NAMES.includes(look) ? look : PREF_DEFAULTS.theme.look,
    mode,
    motion,
    wallpaper: WALLPAPERS.includes(wallpaper) ? wallpaper : PREF_DEFAULTS.theme.wallpaper,
    pointer: POINTER_SIZES.includes(pointer) ? pointer : PREF_DEFAULTS.theme.pointer,
    sounds,
    keys: KEY_SOUNDS.includes(keys) ? keys : PREF_DEFAULTS.theme.keys,
    volume,
  };
}

const listeners = new Set<() => void>();
let resolved: Prefs | null = null; // null until the first client read

function read(): Prefs {
  try {
    const saved = localStorage.getItem(migrated(KEY));
    // Merge over defaults so a stored blob written by an older build (missing a
    // key) still yields a complete Prefs.
    const prefs: Prefs = saved ? { ...PREF_DEFAULTS, ...JSON.parse(saved) } : { ...PREF_DEFAULTS };
    return {
      ...prefs,
      desktop: PREF_DEFAULTS.desktop,
      theme: themeOf(prefs.theme),
      shortcuts: { ...PREF_DEFAULTS.shortcuts, ...prefs.shortcuts },
    };
  } catch {
    return { ...PREF_DEFAULTS }; // storage/JSON unavailable — the defaults hold
  }
}

function snapshot(): Prefs {
  if (resolved === null) resolved = read();
  return resolved;
}

/** The desk default for server render; the client reconciles on hydration. */
function serverSnapshot(): Prefs {
  return PREF_DEFAULTS;
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
  if (key === "desktop") return; // fixed on for now (see Prefs.desktop)
  resolved = { ...snapshot(), [key]: value };
  try {
    localStorage.setItem(KEY, JSON.stringify(resolved));
  } catch {
    /* storage disabled — the in-memory value still drives this session */
  }
  listeners.forEach((fn) => fn());
}

/** The prefs as they stand, for code that runs on an event rather than in a render. */
export function readPrefs(): Prefs {
  return snapshot();
}

/** The live prefs, re-rendering any subscriber when one is set. */
export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}
