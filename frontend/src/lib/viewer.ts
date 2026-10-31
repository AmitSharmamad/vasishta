// The file viewer's state, app-wide: which staged file is open (and from which
// session), the agent's latest playback command for it, and whether it is
// minimized to the mini player. It lives outside any leaf — a tiny external
// store read through useSyncExternalStore, like the shell's nav state — so the
// viewer the shell mounts outlives navigation and media keeps playing on every
// page. The chat console writes it (chip clicks, `media_command` and
// `file_version` events); the shell's viewer reads it.
import { useSyncExternalStore } from "react";
import type { Attachment, FileVersion, MediaCommand } from "./chat-stream";
import { viewOf } from "./files";

/** A catalog element opened on its own — an embedded document, say — the
 *  panel draws as a one-element spec, as it draws a file. */
export type Element = { type: string; props: Record<string, unknown> };

export type Viewer = {
  session: string;
  /** The staged file open, or null when an element is. */
  file: Attachment | null;
  /** The element open, or null when a file is. */
  element: Element | null;
  /** What the open element is, to the component that opened it (an embed's
   *  frame source), so the same document drawn again knows it is showing. */
  id: string | null;
  /** Counts the opens. The panel keys its content on it, so opening what is
   *  already open redraws it from scratch — an embedded document reloads
   *  after the agent wrote to it. */
  generation: number;
  command: MediaCommand | null;
  mini: boolean;
  /** The catalog component the panel renders the file with: the one an
   *  answer drew, or (a chip) the one for the file's own type. */
  view: string | null;
  /** The label an answer's component gave the file; absent, its own name. */
  label?: string;
};

const listeners = new Set<() => void>();
let state: Viewer | null = null;

function set(next: Viewer | null): void {
  state = next;
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useViewer(): Viewer | null {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => null,
  );
}

/** What keeps playing when it is put away: files and the players. */
const MEDIA = new Set(["Audio", "Video", "YouTube", "Vimeo", "Spotify"]);
const isMedia = (viewer: Viewer) => MEDIA.has(viewer.view ?? "");

/** One thing the agent made in a chat, as the stage lists it: a tab that
 *  opens it again. Every answer card and every open puts one here, so the
 *  stage's tabs are everything the chat has made, opened or not. */
export type Shelved = {
  id: string;
  session: string;
  label: string;
  view: string;
  file: Attachment | null;
  element: Element | null;
};

const EMPTY: Shelved[] = [];
let shelves: Record<string, Shelved[]> = {};

/** Lists a thing on its chat's shelf, or relabels it; the same thing twice is one tab. */
export function shelve(item: Shelved): void {
  const list = shelves[item.session] ?? EMPTY;
  const at = list.findIndex((i) => i.id === item.id);
  if (at >= 0 && list[at].label === item.label && list[at].view === item.view) return;
  shelves = {
    ...shelves,
    [item.session]: at >= 0 ? list.map((i, n) => (n === at ? item : i)) : [...list, item],
  };
  listeners.forEach((fn) => fn());
}

export function useShelf(session: string): Shelved[] {
  return useSyncExternalStore(
    subscribe,
    () => shelves[session] ?? EMPTY,
    () => EMPTY,
  );
}

/** Which shelved thing the viewer shows: an element by its id, a file by its path. */
export function openId(viewer: Viewer | null): string | null {
  return viewer ? (viewer.id ?? viewer.file?.staged_file ?? null) : null;
}

/** Brings a shelved thing onto the stage. */
export function openShelved(item: Shelved): void {
  if (item.element) showElement(item.session, item.element, { label: item.label, id: item.id });
  else if (item.file) showFile(item.session, item.file, { view: item.view, label: item.label });
}

/** Takes a thing off the stage's tabs; when it is the one showing, its
 *  neighbour takes its place, or the stage closes with the last one. */
export function unshelve(session: string, id: string): void {
  const list = shelves[session] ?? EMPTY;
  const at = list.findIndex((i) => i.id === id);
  if (at < 0) return;
  const rest = list.filter((i) => i.id !== id);
  shelves = { ...shelves, [session]: rest };
  if (state?.session === session && openId(state) === id) {
    const next = rest[Math.min(at, rest.length - 1)];
    if (next) openShelved(next);
    else set(null);
  } else listeners.forEach((fn) => fn());
}

/** A file opened — by an answer's file component, naming its view and label,
 *  or by a chip, viewed by its own type — or the viewer closed (null):
 *  full-size, no pending command — a stale one never replays on a later open. */
export function showFile(
  session: string,
  file: Attachment | null,
  opened?: { view: string; label?: string },
): void {
  if (file) shelve({ id: file.staged_file, session, label: opened?.label ?? file.name, view: opened?.view ?? viewOf(file) ?? "", file, element: null });
  set(
    file
      ? {
          session,
          file,
          element: null,
          id: null,
          generation: next(),
          command: null,
          mini: false,
          view: viewOf(file),
          ...opened,
        }
      : null,
  );
}

/** A catalog element opened in the panel — a document embed an answer drew —
 *  labelled as the answer named it, or by its type, and known by the id its
 *  component gives it. Opening the one already showing reloads it. */
export function showElement(
  session: string,
  element: Element,
  opened: { label?: string; id: string },
): void {
  shelve({ id: opened.id, session, label: opened.label ?? element.type, view: element.type, file: null, element });
  set({
    session,
    file: null,
    element,
    generation: next(),
    command: null,
    mini: false,
    view: element.type,
    ...opened,
  });
}

const next = () => (state?.generation ?? 0) + 1;

/** An agent playback command. play and seek open the named file (full-size
 *  unless it is the one already showing, which keeps its size); pause and stop
 *  only reach a file that is already open. */
export function applyCommand(session: string, command: MediaCommand): void {
  const { staged_file, content_type, bytes, name, duplex } = command;
  if (state?.file?.staged_file === staged_file) {
    set({ ...state, command });
    return;
  }
  if (command.action === "play" || command.action === "seek") {
    const file = {
      staged_file,
      content_type,
      bytes,
      name,
      ...(duplex ? { duplex } : {}),
    };
    set({
      session,
      file,
      element: null,
      id: null,
      generation: next(),
      command,
      mini: false,
      view: command.tool === "audio" ? "Audio" : "Video",
    });
  }
}

/** The agent rewrote a staged file. The viewer showing the old path swaps to
 *  the new one (same name, same size and mode) and fetches it; with nothing
 *  open, the new version opens; another open file is left alone. */
export function applyVersion(session: string, version: FileVersion): void {
  const { version_of, ...facts } = version;
  if (!state) {
    set({
      session,
      file: facts,
      element: null,
      id: null,
      generation: next(),
      command: null,
      mini: false,
      view: viewOf(facts),
    });
    return;
  }
  if (state.session === session && state.file?.staged_file === version_of)
    set({ ...state, file: { ...facts, name: state.file.name } });
}

export function setMini(mini: boolean): void {
  if (state && (!mini || isMedia(state))) set({ ...state, mini });
}

/** A route change. Inside the file's own chat nothing moves; elsewhere media
 *  minimizes and keeps playing, and any other file closes — a drawer left over
 *  another page has nothing to say there. */
export function leaveFor(path: string): void {
  if (!state || state.mini || path === `/chat/${state.session}`) return;
  set(isMedia(state) ? { ...state, mini: true } : null);
}

/** The panel's width is app-wide too: the viewer's divider drags it and the
 *  shell gives the leaf the rest of the row, so the chat and the file sit side
 *  by side (a split view) instead of the panel covering the chat. It outlives
 *  an open file — the next one opens at the width the person left. */
export const DEFAULT_PANEL_WIDTH = 672;
let panel = DEFAULT_PANEL_WIDTH;

export function usePanelWidth(): number {
  return useSyncExternalStore(
    subscribe,
    () => panel,
    () => DEFAULT_PANEL_WIDTH,
  );
}

export function setPanelWidth(px: number): void {
  panel = px;
  listeners.forEach((fn) => fn());
}
