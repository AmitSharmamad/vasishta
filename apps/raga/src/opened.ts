// The file this window was opened on: its bytes come from the window as an `open`
// message (os/apps/package-app.tsx), once the page is ready and again for each file
// opened later. Kept outside the app, so one that lands before it has drawn is not lost.
import { useSyncExternalStore } from "react";

/** `n` counts the opens, so the same file opened again starts again. */
export type Opened = { n: number; name: string; bytes: ArrayBuffer };

let file: Opened | null = null;
const listeners = new Set<() => void>();

/** Take the files the window hands in: called once, before the page says it is ready. */
export function listened(): void {
  window.addEventListener("message", (event: MessageEvent) => {
    const data = event.data as { kind?: string; name: string; bytes: ArrayBuffer } | null;
    if (event.source !== parent || data?.kind !== "open") return;
    file = { n: (file?.n ?? 0) + 1, name: data.name, bytes: data.bytes };
    listeners.forEach((fn) => fn());
  });
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export const useOpened = () => useSyncExternalStore(subscribe, () => file, () => null);
