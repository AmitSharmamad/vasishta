// The hand-off: when the agent puts something somewhere the user can visit —
// a memory, a live subscription, an installed service — a chip
// carries it from the chat to that page's icon in the rail; when it takes
// something back (a recall, a procedure the injector rode), the chip flies the
// other way. This module is the store: who asks for a flight, which rail
// icons hold a "new" dot, and since when a page has arrivals to mark. The
// flying itself is <HandOffLayer/> (components/hand-off.tsx), mounted once.
//
// Only live events ask (a row watched while its call ran, never history
// replayed), so a flight always means "this just happened".

/** The pages a hand-off lands on — rail hrefs. */
export type Dest = "/memories" | "/admin/subscriptions" | "/services";

export type Flight = {
  /** Where it lifts off (out) or lands (in) in the chat. */
  at: Element;
  dest: Dest;
  /** A few words: what is carried. */
  label: string;
  /** "out" chat → page; "in" page → chat. */
  direction: "out" | "in";
  /** Fades on the way — a forget, a cancel. Leaves no dot. */
  dissolve?: boolean;
  /** How many this one carries — bursts to one place merge. */
  count?: number;
};

type Listener = () => void;

const queue: Flight[] = [];
const dots = new Map<Dest, number>(); // dest → when the first unseen arrival landed (epoch s)
const arrivals = new Map<Dest, number>(); // the same, kept for the page to mark its new rows
const listeners = new Set<Listener>();
let drain: ((f: Flight) => void) | null = null;

function emit() {
  for (const l of listeners) l();
}

/** Ask for a flight. A burst to the same page within the same breath merges
 *  into the one already waiting ("3 memories"). */
export function handOff(f: Flight): void {
  const waiting = queue.find((q) => q.dest === f.dest && q.direction === f.direction && !q.dissolve && !f.dissolve);
  if (waiting) {
    waiting.count = (waiting.count ?? 1) + 1;
    waiting.at = f.at;
    return;
  }
  queue.push({ ...f, count: f.count ?? 1 });
  drain?.(queue[0]);
}

/** The layer takes the next flight when it is free. */
export function nextFlight(): Flight | undefined {
  return queue.shift();
}

export function onFlight(fn: (f: Flight) => void): () => void {
  drain = fn;
  return () => {
    if (drain === fn) drain = null;
  };
}

/** A flight landed (or, with reduced motion, would have): the rail icon keeps
 *  its dot until the page is visited. */
export function landed(dest: Dest): void {
  const now = Math.floor(Date.now() / 1000) - 5;
  if (!dots.has(dest)) dots.set(dest, now);
  if (!arrivals.has(dest)) arrivals.set(dest, now);
  emit();
}

/** The page was visited: the rail's dot clears. */
export function seen(dest: string): void {
  if (dots.delete(dest as Dest)) emit();
}

/** Since when a page's rows are new (null when nothing arrived) — the page
 *  reads it while shown and lets it go as it leaves (`doneArrivals`). */
export function arrivalsSince(dest: string): number | null {
  return arrivals.get(dest as Dest) ?? null;
}

export function doneArrivals(dest: string): void {
  if (arrivals.delete(dest as Dest)) emit();
}

export function hasDot(dest: string): boolean {
  return dots.has(dest as Dest);
}

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Which page a finished tool call lands on, and whether it fades on the way —
 *  null for calls that put nothing anywhere. `rec` is the parsed result. */
export function destOf(
  name: string,
  args: Record<string, unknown>,
  rec: Record<string, unknown> | null,
): { dest: Dest; direction: "out" | "in"; dissolve?: boolean } | null {
  switch (name) {
    case "remember":
    case "revise":
      return { dest: "/memories", direction: "out" };
    case "forget":
      return { dest: "/memories", direction: "out", dissolve: true };
    case "recall":
      return { dest: "/memories", direction: "in" };
    case "webhook":
      return rec?.state === "live" || rec?.state === "pending_handshake" ? { dest: "/admin/subscriptions", direction: "out" } : null;
    case "schedule":
      return rec?.state === "live" ? { dest: "/admin/subscriptions", direction: "out" } : null;
    case "unschedule":
      return { dest: "/admin/subscriptions", direction: "out", dissolve: true };
    case "install": {
      const rows = Array.isArray(rec?.rows) ? rec.rows : [];
      const wrote = rows.some((r) => {
        const done = r && typeof r === "object" ? (r as { installed?: { written?: unknown } }).installed : undefined;
        return done?.written === true;
      });
      return wrote && !args.dry_run ? { dest: "/services", direction: "out" } : null;
    }
    default:
      return null;
  }
}
