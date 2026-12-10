// What the chat waits on you for right now that reaches past the chat: the calls
// held for your say when one of them changes the whole machine (a service or
// package in or out, the web's engine), with the chat's own way to answer them.
// What stays within the chat (a timer, a webhook, a click or keys on the screen,
// a sign-in, a call that changes nothing outside it) is asked on its card alone.
// And the words of the two buttons every held call is answered with. A tiny external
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
const GLOBAL = new Set(["install", "update", "uninstall"]);

/** A held call that changes the whole machine; the web tool's only when it pins the engine. */
export function isGlobal(call: { tool: string; args: unknown }): boolean {
  if (call.tool === "web") return (call.args as { pin?: unknown } | null)?.pin === true;
  return GLOBAL.has(call.tool);
}

/** A held call's two buttons: the one that refuses it, the one that lets it run, and whether
 *  running it deletes something, which wears the destructive button. */
export type Buttons = { no: string; yes: string; deletes: boolean };

/** The buttons in the call's own words: Schedule and Unschedule for a timer, not Allow. */
export function buttonsOf(call: { tool: string; args: unknown }): Buttons {
  const a = call.args !== null && typeof call.args === "object" ? (call.args as Record<string, unknown>) : {};
  const pair = (no: string, yes: string, deletes = false): Buttons => ({ no, yes, deletes });
  switch (call.tool) {
    case "install":
      return pair("Don't install", "Install");
    case "update":
      return pair("Don't update", "Update");
    case "uninstall":
      return pair("Keep", "Uninstall", true);
    case "web":
      return pair("Keep current", "Switch");
    case "schedule":
      return a.id ? pair("Keep as is", "Reschedule") : pair("Don't schedule", "Schedule");
    case "unschedule":
      return pair("Keep timer", "Unschedule", true);
    case "webhook":
      return pair("Don't listen", "Listen");
    case "mouse":
      return pair("Don't click", a.action === "double_click" ? "Double-click" : a.action === "right_click" ? "Right-click" : "Click");
    case "keyboard":
      // Keys held with one character (⌘A) are a press, not typing.
      return Array.isArray(a.keys) && a.keys.length ? pair("Don't press", "Press keys") : pair("Don't type", "Type");
    default:
      // A call held because it rests on a document that asks first: any tool.
      return pair("Don't run", "Run");
  }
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

