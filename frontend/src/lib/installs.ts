// The install or uninstall running now, app-wide: the call's latest word per
// service, and whether its result has landed. A tiny external store read
// through useSyncExternalStore, like the file viewer's (viewer.ts). The chat
// console writes it as the call's `installing` events land; the desktop reads
// it into its own window (components/os/install-window.tsx).
import { useSyncExternalStore } from "react";
import type { Installing } from "./chat-stream";

export type Install = {
  /** Which call this is: a new key is a new install, opened afresh. */
  key: string;
  tool: "install" | "uninstall";
  /** The batch holds .agent packages (the call's `packages`), so the window speaks of packages. */
  packages: boolean;
  steps: Installing[];
  /** The call's result has landed. */
  done: boolean;
};

const listeners = new Set<() => void>();
let state: Install | null = null;

export function showInstall(next: Install) {
  if (state && state.key === next.key && state.steps === next.steps && state.done === next.done) return;
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useInstall(): Install | null {
  return useSyncExternalStore(subscribe, () => state, () => null);
}
