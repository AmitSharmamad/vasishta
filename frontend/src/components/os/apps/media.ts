"use client";

// Which desktop app opens what a chat shows — each catalog component's default
// app, a few apps each over a family of types, as a desktop opens a file in
// its default app — and what the agent has played or shown on this desktop:
// every file, YouTube video and Google map a chat opened in a window since the
// desktop opened, newest first, with the chat it came from. The desktop writes
// it when it opens one in its app's window (desktop.tsx); the apps read it as
// their list. It lives as long as the page.
import { useSyncExternalStore } from "react";
import type { Element } from "@/lib/viewer";

/** Each catalog component that opens in a desktop app, and its default app. */
export const DEFAULT_APPS = {
  Pdf: "/preview",
  Image: "/preview",
  Html: "/preview",
  TextFile: "/text-editor",
  Spreadsheet: "/spreadsheet",
  Audio: "/music",
  Video: "/videos",
  Excalidraw: "/excalidraw",
  YouTube: "/youtube",
  GoogleMap: "/maps",
  // Not a catalog component: the view lib/files.ts gives a .agent file, so it opens in the installer.
  Installer: "/installer",
  // Not a catalog component either: a memory (`{ id }`), read in Text Editor as markdown.
  Memory: "/text-editor",
  // Nor this: a service's document (`{ id }`), read in Text Editor as JSON.
  Document: "/text-editor",
} as const;
export type AppView = keyof typeof DEFAULT_APPS;
export type AppHref = (typeof DEFAULT_APPS)[AppView];

export type Played = { id: string; kind: AppView; element: Element; label: string; session: string };

const EMPTY: Played[] = [];
let played: Played[] = EMPTY;
const listeners = new Set<() => void>();

/** Lists a played thing first; the same one again moves to the top. */
export function remember(item: Played): void {
  played = [item, ...played.filter((p) => p.id !== item.id)];
  listeners.forEach((fn) => fn());
}

/** What opened in this app, of every type it opens. */
export function usePlayed(app: AppHref): Played[] {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => played,
    () => EMPTY,
  ).filter((p) => DEFAULT_APPS[p.kind] === app);
}

/** The address an app opens a thing at: the element itself, its type and props, in the window's address. */
export function appHref(kind: AppView, element: Element): string {
  return `${DEFAULT_APPS[kind]}?view=${kind}&item=${encodeURIComponent(JSON.stringify(element.props))}`;
}
