"use client";

// Which desktop app opens what a chat shows — each catalog component's default
// app, a few apps each over a family of types, as a desktop opens a file in
// its default app — and what the agent has played or shown on this desktop:
// every file, YouTube video and Google map a chat opened in a window since the
// desktop opened, newest first, with the chat it came from. The desktop writes
// it when it opens one in its app's window (desktop.tsx); the apps read it as
// their list. It lives as long as the page. And which desktop apps open a
// file, from what each declares in registry.ts: the Open with of a file's menu.
import { useSyncExternalStore } from "react";
import { viewOf } from "@/lib/files";
import type { Element } from "@/lib/viewer";
import { REGISTRY, type AppEntry } from "./registry";

/** Each catalog component that opens in a desktop app, and its default app. */
export const DEFAULT_APPS = {
  Pdf: "/gallery",
  Image: "/gallery",
  Html: "/gallery",
  TextFile: "/text-editor",
  Spreadsheet: "/spreadsheet",
  Docx: "/documents",
  Pptx: "/slides",
  Audio: "/music",
  Video: "/videos",
  Excalidraw: "/excalidraw",
  YouTube: "/youtube",
  GoogleMap: "/maps",
  Vimeo: "/vimeo",
  Spotify: "/spotify",
  GoogleCalendar: "/google-calendar",
  GoogleDoc: "/google-docs",
  GoogleSheet: "/google-sheets",
  GoogleSlides: "/google-slides",
  GoogleDrive: "/google-drive",
  // Not a catalog component: a JSON file of chart.js's configuration, opened in Charts from Open with.
  Chart: "/charts",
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

/** The name of the file an app's address opens (appHref), when it names one. */
export function itemName(href: string): string | null {
  const item = new URL(href, "http://desktop").searchParams.get("item");
  if (!item) return null;
  try {
    const { name } = JSON.parse(item) as { name?: unknown };
    return typeof name === "string" ? name : null;
  } catch {
    return null;
  }
}

/** Whether an app opens this file, by what it declares: its extension, its type, or its type's family (image/*). */
export function opensIt(app: { opens: string[] }, file: { name: string; content_type: string }): boolean {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  const type = file.content_type.toLowerCase();
  return app.opens.some((t) => t === ext || t === type || (t.endsWith("/*") && type.startsWith(t.slice(0, -1))));
}

/** The desktop apps that open this file (Open with), each with the view it draws the file with:
 *  the file's own view when the app has it, else the app's first in DEFAULT_APPS (Text Editor's is TextFile). */
export function openers(file: { name: string; content_type: string }): { app: AppEntry; view: AppView }[] {
  const own = viewOf(file);
  const views = Object.keys(DEFAULT_APPS) as AppView[];
  return REGISTRY.filter((app) => opensIt(app, file)).flatMap((app) => {
    const mine = views.filter((v) => DEFAULT_APPS[v] === app.href);
    const view = mine.find((v) => v === own) ?? mine[0];
    return view ? [{ app, view }] : [];
  });
}
