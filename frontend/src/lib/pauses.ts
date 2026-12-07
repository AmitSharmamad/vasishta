// What the chat waits on you for right now that reaches past the chat: the calls
// held for your say when one of them changes the whole machine (a service or
// package in or out, the web's engine, a timer, a webhook), with the chat's own
// way to answer them. What stays within the chat (a sign-in, a folder, a call
// that changes nothing outside it) is asked on its card alone. A tiny external
// store read through useSyncExternalStore, like installs.ts. The chat console
// writes it while a pause is live and clears it once answered; the desktop draws
// it as a dialog (components/os/pause-window.tsx), the one place it is asked; the
// chat's card only points to the dialog.
import { useSyncExternalStore } from "react";
import type { Entry } from "./chat-stream";
import type { PermissionDecision } from "./permission";

export type Pause = {
  /** Which pause this is: a new key opens afresh. */
  key: string;
  entry: Extract<Entry, { kind: "permission" }>;
  decide: (decisions: PermissionDecision[]) => void;
};

/** The tools whose calls outlast the chat: what they make or remove is every chat's. */
const GLOBAL = new Set(["install", "update", "uninstall", "schedule", "unschedule", "webhook"]);

/** A held call that changes the whole machine; the web tool's only when it pins the engine. */
export function isGlobal(call: { tool: string; args: unknown }): boolean {
  if (call.tool === "web") return (call.args as { pin?: unknown } | null)?.pin === true;
  return GLOBAL.has(call.tool);
}

const listeners = new Set<() => void>();
let state: Pause | null = null;

function changed() {
  for (const listener of listeners) listener();
}

export function showPause(next: Pause | null) {
  if (state?.key === next?.key && state?.entry === next?.entry) return;
  state = next;
  changed();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePause(): Pause | null {
  return useSyncExternalStore(subscribe, () => state, () => null);
}

