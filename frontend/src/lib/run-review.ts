// A chat read back as a run: its steps numbered, how each one came out, the
// links between them, the chapters the agent's own words make, and, for the
// installs, each service's attempts. Everything here is read off the chat's
// own entries (the same ones the console folds), so the review and the chat
// never disagree; no endpoint knows about it.
//
// The links a call shows on its own:
//   cites   it cites, or acts on, a pointer another step returned
//   fold    it sets aside the results a fold names (its first and last)
//   file    a /files/ path in its arguments, returned by an earlier step
//   retry   the same work again after it failed: an install of a service an
//           earlier install refused, or the same call after it failed
import { envelopeOf, hashOf, pointerOf, refsOf, targetsOf, type Entry } from "./chat-stream";
import { outcomeOf } from "@/components/chat/responses";

export type Tool = Extract<Entry, { kind: "tool" }>;
export type LinkKind = "retry" | "file" | "fold" | "cites";
export type Link = { kind: LinkKind; from: number };
export type Tone = "ok" | "warn" | "bad";

export type Step = {
  /** 1-based, in the order the calls were made, across the whole chat. */
  n: number;
  entry: Tool;
  chapter: number;
  tone: Tone;
  /** The verdict in a few words, as the chat's step row says it. */
  outcome: string;
  links: Link[];
  /** Install rows, one per service, for an install call. */
  rows: ServiceRow[];
};

export type ServiceRow = { name: string; ok: boolean; refusal: string | null; message: string | null; dry: boolean };

export type Chapter = { kind: "ask" | "say" | "answer"; text: string; turn: number; steps: number[] };

export type Attempt = { step: number; ok: boolean; refusal: string | null; message: string | null; dry: boolean };
export type Fate = "first" | "retry" | "refused";
export type Service = { name: string; attempts: Attempt[]; fate: Fate };

export type Run = {
  steps: Step[];
  chapters: Chapter[];
  services: Service[];
  /** step n → the steps that link to it (what it led to). */
  outputs: Map<number, Link[]>;
  turns: number;
};

const FILES = /\/files\/[\w.-]+/g;

function argsObject(args: unknown): Record<string, unknown> {
  if (args && typeof args === "object" && !Array.isArray(args)) return args as Record<string, unknown>;
  if (typeof args === "string") {
    try {
      const parsed = JSON.parse(args);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

/** The rows an install returned: one per service, installed or refused. */
function installRows(tool: Tool): ServiceRow[] {
  if (tool.name !== "install" || tool.result === undefined) return [];
  const dry = argsObject(tool.args).dry_run === true;
  const { body } = pointerOf(tool.result);
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return [];
  }
  const list = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" && Array.isArray((parsed as { rows?: unknown }).rows) ? (parsed as { rows: unknown[] }).rows : [];
  return list.flatMap((r) => {
    if (!r || typeof r !== "object") return [];
    const row = r as Record<string, unknown>;
    if (typeof row.name !== "string") return [];
    const refusal = typeof row.refusal === "string" ? row.refusal : null;
    return [{ name: row.name, ok: !refusal, refusal, message: typeof row.message === "string" ? row.message : null, dry }];
  });
}

/** A call's identity apart from its reason: the same identity after a failure is a retry. */
function keyOf(tool: Tool): string {
  const a = { ...argsObject(tool.args) };
  delete a.reason;
  return `${tool.name}:${JSON.stringify(a)}`;
}

export function readRun(entries: Entry[]): Run {
  const steps: Step[] = [];
  const chapters: Chapter[] = [];
  const byHash = new Map<string, number>();
  const madeFile = new Map<string, number>();
  let turn = 0;

  const open = (kind: Chapter["kind"], text: string) => chapters.push({ kind, text, turn, steps: [] });

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]!;
    if (e.kind === "user") {
      turn += 1;
      open("ask", e.text);
      continue;
    }
    if (e.kind === "answer") {
      const text = e.text.trim();
      if (!text) continue;
      // Words followed by calls before the next words are a chapter's head;
      // words with nothing after them are the turn's answer.
      let next = i + 1;
      while (next < entries.length && entries[next]!.kind !== "answer" && entries[next]!.kind !== "user" && entries[next]!.kind !== "tool") next++;
      open(entries[next]?.kind === "tool" ? "say" : "answer", text);
      continue;
    }
    if (e.kind !== "tool") continue;
    const last = chapters[chapters.length - 1];
    if (!last || last.kind !== "say") open("say", "");
    const n = steps.length + 1;
    const pending = e.result === undefined;
    const { hash, body } = pointerOf(e.result ?? "");
    const envelope = pending ? null : envelopeOf(body);
    const rows = installRows(e);
    const anyRefused = rows.some((r) => !r.ok);
    const failed = envelope !== null && !envelope.ok;
    const tone: Tone = failed ? "bad" : anyRefused ? (rows.every((r) => !r.ok) ? "bad" : "warn") : "ok";
    const outcome = pending
      ? "No result"
      : rows.length
        ? `${rows.filter((r) => r.ok).length} of ${rows.length} ${rows[0]?.dry ? "check out" : "in"}`
        : outcomeOf(e.name, body, failed);

    // The links its own call shows.
    const links: Link[] = [];
    const seen = new Set<string>();
    const add = (l: Link) => {
      const k = `${l.kind}:${l.from}`;
      if (l.from !== n && !seen.has(k)) {
        seen.add(k);
        links.push(l);
      }
    };
    for (const p of [...refsOf(e.args), ...targetsOf(e.name, e.args)]) {
      const from = byHash.get(hashOf(p));
      if (from !== undefined) add({ kind: e.name === "fold" ? "fold" : "cites", from });
    }
    const said = typeof e.args === "string" ? e.args : JSON.stringify(e.args ?? "");
    for (const path of new Set(said.match(FILES) ?? [])) {
      const from = madeFile.get(path);
      if (from !== undefined) add({ kind: "file", from });
    }
    // A retry: an install of a service an earlier real install refused, or
    // the same call again after it failed.
    const names = e.name === "install" ? ((argsObject(e.args).specs as { name?: string }[] | undefined) ?? []).map((s) => s?.name).filter(Boolean) : [];
    for (let j = steps.length - 1; j >= 0; j--) {
      const prev = steps[j]!;
      if (names.length && prev.entry.name === "install") {
        if (prev.rows.some((r) => !r.dry && !r.ok && names.includes(r.name))) add({ kind: "retry", from: prev.n });
      } else if (prev.tone === "bad" && keyOf(prev.entry) === keyOf(e)) {
        add({ kind: "retry", from: prev.n });
        break;
      }
    }

    steps.push({ n, entry: e, chapter: chapters.length - 1, tone, outcome, links, rows });
    chapters[chapters.length - 1]!.steps.push(n);
    if (hash) byHash.set(hash, n);
    for (const path of e.result?.match(FILES) ?? []) if (!madeFile.has(path)) madeFile.set(path, n);
  }

  const outputs = new Map<number, Link[]>();
  for (const s of steps) for (const l of s.links) outputs.set(l.from, [...(outputs.get(l.from) ?? []), { kind: l.kind, from: s.n }]);

  const byName = new Map<string, Attempt[]>();
  for (const s of steps)
    for (const r of s.rows) byName.set(r.name, [...(byName.get(r.name) ?? []), { step: s.n, ok: r.ok, refusal: r.refusal, message: r.message, dry: r.dry }]);
  const services: Service[] = [...byName].map(([name, attempts]) => {
    const real = attempts.filter((a) => !a.dry);
    const last = real[real.length - 1] ?? attempts[attempts.length - 1]!;
    const fate: Fate = !last.ok ? "refused" : real.some((a) => !a.ok) ? "retry" : "first";
    return { name, attempts, fate };
  });

  return { steps, chapters, services, outputs, turns: turn };
}

/** Everything a step came from and led to, all the way, for the lens. */
export function related(run: Run, n: number): Set<number> {
  const out = new Set<number>();
  const walk = (m: number, next: (k: number) => Link[]) => {
    for (const l of next(m))
      if (!out.has(l.from)) {
        out.add(l.from);
        walk(l.from, next);
      }
  };
  walk(n, (k) => run.steps[k - 1]?.links ?? []);
  walk(n, (k) => run.outputs.get(k) ?? []);
  out.delete(n);
  return out;
}

/** The path back from a step to its chapter's ask: at each step the strongest link. */
export function pathTo(run: Run, n: number): { n: number; kind: LinkKind | null }[] {
  const ORDER: LinkKind[] = ["retry", "file", "fold", "cites"];
  const path: { n: number; kind: LinkKind | null }[] = [];
  const seen = new Set<number>();
  let at: number | undefined = n;
  while (at !== undefined && !seen.has(at)) {
    seen.add(at);
    const links: Link[] = [...(run.steps[at - 1]?.links ?? [])].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
    path.unshift({ n: at, kind: links[0]?.kind ?? null });
    at = links[0]?.from;
  }
  return path;
}
