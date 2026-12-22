// The user's chats running now, for every page at once: one read of `GET /ps`, which the
// server sends again each time a turn begins or ends, shared by every reader, opened with the
// first and closed with the last.
import { useSyncExternalStore } from "react";
import { listProcesses, type ProcessRow } from "./agent-stream";

/** How long to wait before reading again when the stream broke, in ms: a server restarting. */
export const AGAIN = 2000;
const NONE: ProcessRow[] = [];

const store: { rows: ProcessRow[]; control: AbortController | null } = { rows: NONE, control: null };
const listeners = new Set<() => void>();

function tell(rows: ProcessRow[]): void {
  store.rows = rows;
  listeners.forEach((fn) => fn());
}

async function read(signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    try {
      for await (const rows of listProcesses(signal)) tell(rows);
    } catch {
      // The stream broke; it is read again below.
    }
    if (!signal.aborted) await new Promise((done) => setTimeout(done, AGAIN));
  }
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  if (!store.control) {
    store.control = new AbortController();
    void read(store.control.signal);
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size) return;
    store.control?.abort();
    store.control = null;
    store.rows = NONE;
  };
}

/** The user's chats running now, as the ps tool lists them. */
export function useRunning(): ProcessRow[] {
  return useSyncExternalStore(subscribe, () => store.rows, () => NONE);
}
