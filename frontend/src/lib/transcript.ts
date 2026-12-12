"use client";

// The console's view of a chat while it is open. The agent keeps every
// message in the chat's checkpoint and replays it as the same events a live
// turn streams (GET /chats/{id}), so the browser holds nothing
// between visits: this store is the in-memory fold of what streamed or
// replayed since the page opened. A tiny external store (useSyncExternalStore,
// as prefs.ts and shell.tsx do) so every write is one pure snapshot swap —
// no setState-in-effect.
import { useSyncExternalStore } from "react";
import { NO_USAGE, type Entry, type FileVersion, type Usage } from "./chat-stream";

export type Transcript = {
  entries: Entry[];
  usage: Usage;
  /** The window at the last model call: what it read plus what it wrote — the number the model is told. */
  window: number;
  /** Staged files the agent rewrote, in order: chips open the newest version. */
  versions: FileVersion[];
  /** Whether the checkpoint has been replayed into this view since the page opened. */
  loaded: boolean;
};

/** The view of a chat not yet opened on the server: its id arrives with the first turn. */
export const NEW = "new";

/** A chat's name: what it opened with, as the rail names it; empty before the first message. */
export function nameOf(entries: Entry[]): string {
  const head = entries.find((e) => e.kind === "user" || e.kind === "opening");
  if (head?.kind === "opening") return `Continued from chat ${head.chat}`;
  return head?.kind === "user" ? head.text.split(/\r?\n/)[0].trim() : "";
}

const EMPTY: Transcript ={ entries: [], usage: NO_USAGE, window: 0, versions: [], loaded: false };

const cache = new Map<string, Transcript>();
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function transcriptOf(id: string): Transcript {
  return cache.get(id) ?? EMPTY;
}

/** The live transcript for a session, re-rendering on every fold. */
export function useTranscript(id: string): Transcript {
  return useSyncExternalStore(
    subscribe,
    () => transcriptOf(id),
    () => EMPTY,
  );
}

/** Just the chat's name, for a view that shows nothing else: a string compares
 *  equal across folds, so a streaming turn does not re-render it. */
export function useTranscriptName(id: string): string {
  return useSyncExternalStore(
    subscribe,
    () => nameOf(transcriptOf(id).entries),
    () => "",
  );
}

/** Fold one change into a session's transcript. The write is a fresh snapshot
 *  (never a mutation), so subscribers re-render. */
export function updateTranscript(id: string, fn: (t: Transcript) => Transcript): void {
  const prev = transcriptOf(id);
  const next = fn(prev);
  if (next === prev) return;
  cache.set(id, next);
  notify();
}

/** The chats whose running turn a view on this page follows: one view folds a turn into the
 *  store, and every other view of the same chat reads it from there. */
const followed = new Set<string>();

/** Take the following of the chat's running turn; false when another view follows it. */
export function claim(id: string): boolean {
  if (followed.has(id)) return false;
  followed.add(id);
  return true;
}

/** Let another view follow the chat's next turn. */
export function unclaim(id: string): void {
  followed.delete(id);
}

/** Drop a session's view: the next open replays it from the agent. */
export function forgetTranscript(id: string): void {
  if (!cache.delete(id)) return;
  notify();
}
