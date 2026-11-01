// What the chat waits on you for right now that reaches past the chat: the calls
// held for your say when one of them changes the whole machine (a service or
// package in or out, the web's engine, a timer, a webhook), with the chat's own
// way to answer them. What stays within the chat (a sign-in, a folder, a call
// that changes nothing outside it) is asked on its card alone. A tiny external
// store read through useSyncExternalStore, like installs.ts. The chat console
// writes it while a pause is live and clears it once answered; the desktop draws
// it as a dialog (components/os/pause-window.tsx) and says so, so the chat's card
// points to the dialog instead of asking a second time.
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
const GLOBAL = new Set(["install", "uninstall", "schedule", "unschedule", "webhook"]);

/** A held call that changes the whole machine; the web tool's only when it pins the engine. */
export function isGlobal(call: { tool: string; args: unknown }): boolean {
  if (call.tool === "web") return (call.args as { pin?: unknown } | null)?.pin === true;
  return GLOBAL.has(call.tool);
}

const listeners = new Set<() => void>();
let state: Pause | null = null;
/** The pause the desktop's dialog is drawing: none while it is tucked away, or with no desktop. */
let drawn: string | null = null;

function changed() {
  for (const listener of listeners) listener();
}

export function showPause(next: Pause | null) {
  if (state?.key === next?.key && state?.entry === next?.entry) return;
  state = next;
  changed();
}

/** The desktop's dialog says which pause it draws, or none once it is hidden or gone. */
export function drawPause(key: string | null) {
  if (drawn === key) return;
  drawn = key;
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

/** Whether the desktop's dialog is asking for this entry, so its card need not. */
export function useDrawn(entry: Entry): boolean {
  return useSyncExternalStore(subscribe, () => drawn !== null && state?.key === drawn && state.entry === entry, () => false);
}
