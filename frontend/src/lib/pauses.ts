// What the chat waits on you for right now, app-wide: the calls held for your
// say, or the service a call waits to be signed in to, each with the chat's own
// way to answer it. A tiny external store read through useSyncExternalStore,
// like installs.ts. The chat console writes it while a pause is live and clears
// it once answered; the desktop draws it as a dialog (components/os/pause-window.tsx).
import { useSyncExternalStore } from "react";
import type { Entry } from "./chat-stream";
import type { PermissionDecision } from "./permission";

export type Pause =
  | {
      /** Which pause this is: a new key opens afresh. */
      key: string;
      kind: "permission";
      entry: Extract<Entry, { kind: "permission" }>;
      decide: (decisions: PermissionDecision[]) => void;
    }
  | {
      key: string;
      kind: "signin";
      entry: Extract<Entry, { kind: "signin" }>;
      decide: (connected: boolean) => void;
    };

const listeners = new Set<() => void>();
let state: Pause | null = null;

export function showPause(next: Pause | null) {
  if (state?.key === next?.key && state?.entry === next?.entry) return;
  state = next;
  for (const listener of listeners) listener();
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
