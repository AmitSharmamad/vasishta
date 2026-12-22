// What each open chat waits on you for right now: the calls held for your say, with
// the chat's own way to answer them. One that changes the whole machine is asked in
// the desktop's dialog alone. The server says which (`reaches` on the tool's traits:
// a service or package in or out, the web's engine); everything else (a timer, a
// webhook, a click or keys on the screen) is asked on the chat's card, and at the
// desktop's corner while that card is not in view.
// And the words of the two buttons every held call is answered with. A tiny external
// store read through useSyncExternalStore, like installs.ts. Each open chat writes
// its own pause while it is live and clears only its own once answered, so a chat
// behind never takes away the dialog of another; the desktop draws the newest of
// each kind (components/os/pause-window.tsx).
import { useSyncExternalStore } from "react";
import type { Entry } from "./chat-stream";
import type { PermissionDecision } from "./permission";

export type Pause = {
  /** The chat that waits; null for one not named yet. */
  chat: string | null;
  /** The chat its card is drawn in: its own, or the one that shows it in a pane. */
  shownIn: string | null;
  /** Which pause this is: a new key opens afresh. */
  key: string;
  entry: Extract<Entry, { kind: "permission" }>;
  decide: (decisions: PermissionDecision[]) => void;
};

/** A held call that changes the whole machine, as its tool on the server says. */
export function isGlobal(call: { reaches?: boolean }): boolean {
  return call.reaches === true;
}

/** A held call's two buttons: the one that refuses it, the one that lets it run, and whether
 *  running it deletes something, which wears the destructive button. */
export type Buttons = { no: string; yes: string; deletes: boolean };

/** A mouse call's button, by its action; a plain click is Click. */
const MOUSE: Record<string, string> = { double_click: "Double-click", right_click: "Right-click", scroll: "Scroll", move: "Move" };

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
    case "open":
      return pair("Don't open", "Open");
    case "rest":
    case "grpc":
    case "graphql":
    case "elasticsearch":
      return pair("Don't call", "Call");
    case "mouse":
      return pair("Don't click", MOUSE[String(a.action)] ?? "Click");
    case "keyboard":
      // Keys held with one character (⌘A) are a press, not typing.
      return Array.isArray(a.keys) && a.keys.length ? pair("Don't press", "Press keys") : pair("Don't type", "Type");
    default:
      // A call held because it rests on a document that asks first: any tool.
      return pair("Don't run", "Run");
  }
}

const listeners = new Set<() => void>();
/** The live pause of each open chat, by the chat that holds it, oldest first. */
const live = new Map<string, Pause>();
const NONE: Pause[] = [];
let state: Pause[] = [];

function changed() {
  for (const listener of listeners) listener();
}

/** A chat's own pause, or null once it is answered; another chat's is left as it is. */
export function showPause(chat: string, next: Pause | null) {
  const held = live.get(chat);
  if (held?.key === next?.key && held?.entry === next?.entry) return;
  live.delete(chat);
  if (next) live.set(chat, next);
  state = [...live.values()];
  changed();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Every chat's pause, oldest first. */
export function usePauses(): Pause[] {
  return useSyncExternalStore(subscribe, () => state, () => NONE);
}

