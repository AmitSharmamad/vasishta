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
// how that desktop looks (its theme, drawn by components/os/os.css).
import { useSyncExternalStore } from "react";
import { permissionModeOf, type PermissionMode } from "./permission";
import { migrated } from "./storage";
import { PHOTOS, type Photo } from "./wallpapers";

/** How tool calls read across the transcript. */
export type View = "human" | "agent";

/** How the app looks (Settings › Appearance): light or dark and how much moves,
 *  on the whole app (<html data-mode data-motion>, lib/appearance.tsx); then the
 *  desktop's look, its background and colour, the options a look has, and the
 *  face, each landing on the desktop as a data attribute that os.css reads. */
export type Theme = {
  /** The whole app's palette: Vasishta's own, or Jarvis, a heads-up display in arc-reactor blue (always dark). */
  palette: "vasishta" | "jarvis";
  /** Dark, light, or whatever the system says. */
  mode: "dark" | "light" | "system";
  /** Whatever the system asks, or always still. */
  motion: "system" | "reduce";
  /** The theme colour: the background draws in it and every surface takes a breath of it.
   *  Custom is Halo's own three lights (haloCustom). */
  hue: "graphite" | "ocean" | "forest" | "plum" | "ember" | "custom";
  /** Halo: frosted surfaces over a ground lit by the theme colour (components/os/halo.tsx); it
   *  wears Glass's frost under the hood, so "glass" stays a value the desktop draws, never one
   *  offered (it and Minimal were retired on 2026-11-02 and move to Halo when read).
   *  Slate: the solid desktop, no transparency. Parchment: paper by torchlight.
   *  Retro: the old desktops in neon, an arcade after dark, with a few things to find.
   *  Vasishta: the desktop's own: an ink system, paper apps, a colour an app (components/os/vasishta.css).
   *  Minimal: a page and its words, as Notion keeps it: no backgrounds, no shadows, no colour. */
  look: "halo" | "slate" | "glass" | "parchment" | "retro" | "notebook" | "zen" | "minimal" | "arch" | "vasishta";
  /** Halo: how strongly the desktop is lit. */
  haloLight: "subtle" | "balanced" | "vivid";
  /** Halo: whether the light shows faintly through the windows. */
  haloWindows: "on" | "off";
  /** Halo: the theme colour on the dock's open-app marks, the window in front and the current tab. */
  haloAccents: "on" | "off";
  /** Halo's custom theme: its key, counter and bridge lights, and where they sit. */
  haloCustom: { a: string; b: string; c: string; layout: "corners" | "horizon" | "diagonal" | "centre" | "sunset" };
  /** Retro: the screen's scanlines, or a clean glass. */
  scanlines: "on" | "off";
  /** What sits behind the chat and the windows (Slate and Glass): drawn in the colour, or a photograph (lib/wallpapers.ts). */
  wallpaper: "plain" | "mesh" | "horizon" | "grain" | "lines" | "grid" | Photo;
  /** Glass: how much the bars, the composer and windows blur what is behind them. */
  blur: "light" | "medium" | "heavy";
  /** Glass: whether a window's page is glass too, or solid for reading. */
  contents: "glass" | "solid";
  /** Parchment: a flickering torch, a steady lamp, or plain daylight. */
  light: "torch" | "lamp" | "daylight";
  /** Where the dock sits: down the left edge, along the bottom, or down the right edge. A phone always has it at the foot. */
  dock: "left" | "bottom" | "right";
  /** Whether the dock stays, or slides away until the pointer reaches its edge (or the keyboard reaches it), giving windows the whole width. */
  dockHide: "never" | "auto";
  /** The face for the desktop's interface. */
  face: "ubuntu" | "vasishta" | "instrument" | "manrope" | "onest" | "system" | "newsreader" | "garamond";
};

export type Prefs = {
  /** The model spec a turn is sent with; null rides the server's startup --model. */
  model: string | null;
  /** The permission mode every turn is sent with. */
  permissionMode: PermissionMode;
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
  /** Whether a file the agent makes opens in its viewer as soon as its result
   *  lands, while the turn runs. Off, every file waits for a click. */
  openFiles: boolean;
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
  permissionMode: "manual",
  view: "human",
  showTools: true,
  showThinking: true,
  showThoughts: true,
  openFiles: true,
  desktop: true,
  shortcuts: { on: true, off: [] },
  theme: { palette: "vasishta", mode: "dark", motion: "system", hue: "graphite", look: "vasishta", haloLight: "balanced", haloWindows: "on", haloAccents: "off", haloCustom: { a: "#7c98ce", b: "#e2ac60", c: "#6c749c", layout: "corners" }, wallpaper: "plain", blur: "medium", contents: "glass", light: "torch", scanlines: "on", dock: "left", dockHide: "auto", face: "ubuntu" },
};

const KEY = "vasishta:prefs";

/** The backgrounds an older build offered, as the ones that took their place. */
const WALLPAPER_WAS: Record<string, Theme["wallpaper"]> = { gradient: "mesh", aurora: "mesh", dusk: "horizon", contour: "lines", dots: "grid" };
const WALLPAPERS: Theme["wallpaper"][] = ["plain", "mesh", "horizon", "grain", "lines", "grid", ...PHOTOS.map((photo) => photo.value)];

function themeOf(saved: Partial<Theme> | undefined): Theme {
  const theme = { ...PREF_DEFAULTS.theme, ...saved };
  // Minimal and Glass were retired on 2026-11-02 (Halo is Glass's frost done right): either moves to Halo.
  if ((theme.look as string) === "minimal" || (theme.look as string) === "glass") theme.look = "halo";
  // Halo became the default on 2026-11-02: a theme saved before it, still on the old default, moves to it once.
  if (saved && !("haloLight" in saved) && (saved.look ?? "slate") === "slate") theme.look = "halo";
  const wall = String(theme.wallpaper);
  return { ...theme, wallpaper: WALLPAPERS.includes(wall as Theme["wallpaper"]) ? theme.wallpaper : (WALLPAPER_WAS[wall] ?? "plain") };
}

const listeners = new Set<() => void>();
let resolved: Prefs | null = null; // null until the first client read

function read(): Prefs {
  try {
    const saved = localStorage.getItem(migrated(KEY));
    // Merge over defaults so a stored blob written by an older build (missing a
    // key) still yields a complete Prefs.
    const prefs: Prefs = saved ? { ...PREF_DEFAULTS, ...JSON.parse(saved) } : { ...PREF_DEFAULTS };
    // An older build stored null for "the server's mode"; that reads as Manual now.
    return {
      ...prefs,
      desktop: PREF_DEFAULTS.desktop,
      permissionMode: permissionModeOf(prefs.permissionMode) ?? PREF_DEFAULTS.permissionMode,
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
