// A chat read back as the DAG its pointers make. Only tool calls are steps:
// each turn opens at what started it (your message, or an event from the
// world) and every step sits under the steps whose results it depends on, so a
// step that rests on two earlier ones has two parents. A document a step cites
// is a dependency on the step whose result showed it (the fetch, or the search
// that listed it); a memory is not a step, so it rides the step as a tag, the
// way the document's name does. The answer closes the turn under its last
// step. Read off the chat's own entries (each world call's `citations`, its
// result's judgment, the memories the gate showed), so the DAG and the chat
// never disagree; no endpoint knows about it.
//
// The words on a tie, by what it rests on:
//   asked     your message: did you ask for this call
//   acts on   an earlier step's result
//   reads     the document an earlier step showed
//   retry     the same work again after it failed
//   file      a /files/ path an earlier step returned
//   placed    an answer, under the last step of its turn
import { hashOf, pointerOf, refsOf, type Entry, type InjectedMemory } from "./chat-stream";
import { readRun, type Step } from "./run-review";

export type NodeKind = "user" | "answer" | "step";

export type Tie = {
  /** The node it rests on. */
  to: string;
  word: "asked" | "acts on" | "reads" | "retry" | "file" | "placed";
  /** The judge's number, 0 to 1, when it answered. */
  strength: number | null;
  /** The judge said no: the tie draws red. */
  weak: boolean;
};

/** What rides a step without being one: the document it read, the memory it leaned on, what went wrong. */
export type Tag = { kind: "document" | "memory" | "fault"; text: string; pointer: string | null; weak: boolean };

export type TreeNode = {
  id: string;
  kind: NodeKind;
  turn: number;
  /** What the node says: the step's reason, your words, the answer. */
  title: string;
  /** The whole pointer, kind#hash, when the server stamped one. */
  pointer: string | null;
  failed: boolean;
  step?: Step;
  /** The entry it was read from: a message, an answer, a call. */
  entry?: Entry;
  ties: Tie[];
  tags: Tag[];
};

export type PointerTree = {
  nodes: TreeNode[];
  byId: Map<string, TreeNode>;
  /** Each node's strongest tie: the one its line back to you follows. */
  parent: Map<string, Tie>;
  /** The ties the DAG draws for a node: every step it depends on, or what started its turn. */
  drawn: Map<string, Tie[]>;
  /** How far down its turn a node sits: what started the turn is 0. */
  depth: Map<string, number>;
  turns: number[];
};

const RANK: Record<Tie["word"], number> = { retry: 0, file: 1, "acts on": 2, reads: 3, asked: 4, placed: 5 };

function judged(step: Step, pointer: string): { strength: number | null; weak: boolean } {
  const j = step.entry.judgment;
  if (!j) return { strength: null, weak: false };
  const hash = hashOf(pointer);
  const links = (j.links ?? []).filter((l) => hashOf(l.pointer) === hash && l.answer !== "unjudged");
  if (links.length) return { strength: Math.min(...links.map((l) => l.strength ?? 1)), weak: links.some((l) => l.answer === "fails") };
  if (pointer.startsWith("document#") && j.support !== "unjudged") return { strength: j.probability, weak: j.support === "does_not" };
  return { strength: null, weak: false };
}

/** The line of a result that names a document: its words, the pointer left out. */
function documentLine(body: string, hash: string): string {
  try {
    const list: unknown = JSON.parse(body);
    const rows = Array.isArray(list) ? list : (list as { hits?: unknown[] })?.hits;
    for (const r of Array.isArray(rows) ? rows : []) {
      const row = r as Record<string, unknown>;
      const id = String(row.document ?? row.id ?? "");
      if (id.toLowerCase().endsWith(hash)) return String(row.summary ?? row.key ?? "Document");
    }
  } catch {
    // not JSON: read the line that names it
  }
  const line = body.split(/\r?\n/).find((l) => l.toLowerCase().includes(hash)) ?? "";
  return line.replace(/\[?document#[0-9a-f]+\]?/gi, "").replace(/^[\s\-*•|·:>]+/, "").trim() || "Document";
}

const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

export function readTree(entries: Entry[]): PointerTree {
  const run = readRun(entries);
  const nodes: TreeNode[] = [];
  const byId = new Map<string, TreeNode>();
  const add = (n: TreeNode) => {
    if (byId.has(n.id)) return byId.get(n.id)!;
    nodes.push(n);
    byId.set(n.id, n);
    return n;
  };
  const stepOf = new Map<object, Step>(run.steps.map((s) => [s.entry, s]));
  const idOfStep = new Map<number, string>();
  /** document hash → the step whose result showed it last, and its words. */
  const shownBy = new Map<string, { step: string; text: string }>();
  const memories = new Map<string, InjectedMemory>();
  let turn = 0;
  let lastStep: string | null = null;
  const answers: { node: TreeNode; turn: number; after: string | null }[] = [];

  // Only a turn's answer is a node: words the agent says between calls are
  // narration, and the DAG already holds the calls they introduce.
  const final = (i: number) => {
    for (let j = i + 1; j < entries.length; j++) {
      if (entries[j]!.kind === "user") return true;
      if (entries[j]!.kind === "tool") return false;
    }
    return true;
  };
  for (const [index, e] of entries.entries()) {
    if (e.kind === "user") {
      turn += 1;
      lastStep = null;
      add({ id: e.pointer ? hashOf(e.pointer) : `user-${turn}`, kind: "user", turn, title: e.text, pointer: e.pointer ? `user#${hashOf(e.pointer)}` : null, failed: false, entry: e, ties: [], tags: [] });
    } else if (e.kind === "memories") {
      for (const m of e.memories) memories.set(hashOf(m.id), m);
    } else if (e.kind === "answer" && e.text.trim() && final(index)) {
      const node = add({ id: e.pointer ? hashOf(e.pointer) : `answer-${nodes.length}`, kind: "answer", turn, title: e.text.trim(), pointer: e.pointer ? `answer#${hashOf(e.pointer)}` : null, failed: false, entry: e, ties: [], tags: [] });
      answers.push({ node, turn, after: lastStep });
    } else if (e.kind === "tool") {
      const s = stepOf.get(e);
      if (!s) continue;
      const { hash, body } = pointerOf(e.result ?? "");
      const id = hash ?? `step-${s.n}`;
      idOfStep.set(s.n, id);
      const reason = typeof (e.args as { reason?: unknown } | null)?.reason === "string" ? String((e.args as { reason: string }).reason).trim() : "";
      const node = add({ id, kind: "step", turn, title: reason || s.outcome || e.name, pointer: hash ? `result#${hash}` : null, failed: s.tone === "bad", step: s, entry: e, ties: [], tags: [] });
      lastStep = id;
      // What it cites: a step it depends on, a document read, a memory leaned on, your words.
      for (const p of refsOf(e.args)) {
        const kind = p.split("#")[0] ?? "";
        const h = hashOf(p);
        const word = judged(s, p);
        if (kind === "document") {
          const shown = shownBy.get(h);
          node.tags.push({ kind: "document", text: `read: ${cut(shown?.text ?? p, 40)}`, pointer: p, weak: word.weak });
          if (shown) node.ties.push({ to: shown.step, word: "reads", ...word });
        } else if (kind === "memory") {
          const m = memories.get(h);
          const needed = e.judgment?.links?.find((l) => hashOf(l.pointer) === h && l.question === "needed");
          const unused = needed?.answer === "fails";
          node.tags.push({ kind: "memory", text: `recalled: ${cut(m?.body ?? p, 40)}${unused ? " · not needed" : ""}`, pointer: p, weak: unused });
        } else if (kind === "user") {
          node.ties.push({ to: h, word: "asked", ...word });
          if (word.weak) node.tags.push({ kind: "fault", text: "not what was asked", pointer: p, weak: true });
        } else if (kind === "result" || kind === "answer") {
          node.ties.push({ to: h, word: "acts on", ...word });
        }
      }
      if (e.judgment?.reason === "fails") node.tags.push({ kind: "fault", text: "reason does not match the call", pointer: null, weak: true });
      // The documents its result showed, for the steps that read them later.
      for (const m of body.matchAll(/document#([0-9a-f]{6,})/gi)) {
        const dh = m[1]!.toLowerCase();
        shownBy.set(dh, { step: id, text: documentLine(body, dh) });
      }
    }
  }

  // Retries and files are links the calls show on their own (run-review).
  for (const s of run.steps) {
    const node = byId.get(idOfStep.get(s.n) ?? "");
    if (!node) continue;
    for (const l of s.links) {
      if (l.kind !== "retry" && l.kind !== "file") continue;
      const to = idOfStep.get(l.from);
      if (to && !node.ties.some((t) => t.to === to && t.word === l.kind)) node.ties.push({ to, word: l.kind, strength: null, weak: false });
    }
  }
  const rootOf = (t: number) => nodes.find((n) => n.kind === "user" && n.turn === t);
  for (const a of answers) {
    const to = a.after ?? rootOf(a.turn)?.id;
    if (to) a.node.ties.push({ to, word: "placed", strength: null, weak: false });
  }

  // Ties to things this chat does not hold (another chat's result) are dropped.
  for (const n of nodes) n.ties = n.ties.filter((t) => byId.has(t.to) && t.to !== n.id);

  // What the DAG draws: every step a node depends on; with none, what started its turn.
  const order = new Map(nodes.map((n, i) => [n.id, i]));
  const drawn = new Map<string, Tie[]>();
  const parent = new Map<string, Tie>();
  for (const n of nodes) {
    if (n.kind === "user") continue;
    const before = n.ties.filter((t) => order.get(t.to)! < order.get(n.id)!);
    const onSteps = before.filter((t) => byId.get(t.to)!.kind === "step");
    const asked = before.find((t) => t.word === "asked" && byId.get(t.to)!.turn === n.turn);
    const root = rootOf(n.turn);
    // A step whose only parents are in an earlier turn still hangs from its own turn's start.
    const home = onSteps.some((t) => byId.get(t.to)!.turn === n.turn);
    const start = asked ?? (root ? { to: root.id, word: "asked" as const, strength: null, weak: false } : null);
    const all = home ? onSteps : [...(start ? [start] : []), ...onSteps];
    // One line per pair: when a node ties to the same step twice (depends on it and retries it), the strongest word draws.
    const one = new Map<string, Tie>();
    for (const t of all) if (!one.has(t.to) || RANK[t.word] < RANK[one.get(t.to)!.word]) one.set(t.to, t);
    const mine = all.filter((t) => one.get(t.to) === t);
    drawn.set(n.id, mine);
    const best = [...mine].sort((a, b) => RANK[a.word] - RANK[b.word] || order.get(b.to)! - order.get(a.to)!)[0];
    if (best) parent.set(n.id, best);
  }

  // Depth: one below the deepest thing it hangs from in its own turn.
  const depth = new Map<string, number>();
  for (const n of nodes) {
    const ups = (drawn.get(n.id) ?? []).filter((t) => byId.get(t.to)!.turn === n.turn).map((t) => depth.get(t.to) ?? 0);
    depth.set(n.id, n.kind === "user" ? 0 : 1 + Math.max(0, ...ups));
  }

  return { nodes, byId, parent, drawn, depth, turns: [...new Set(nodes.map((n) => n.turn))].filter((t) => t > 0) };
}

/** What a node rests on, all the way back to you, and what depends on it directly. */
export function lineOf(tree: PointerTree, id: string): Set<string> {
  const on = new Set([id]);
  const up = (k: string) => {
    for (const t of tree.drawn.get(k) ?? [])
      if (!on.has(t.to)) {
        on.add(t.to);
        up(t.to);
      }
  };
  up(id);
  for (const [k, ts] of tree.drawn) if (ts.some((t) => t.to === id)) on.add(k);
  return on;
}

/** A turn and everything tied to it: what its nodes rest on, back through
 *  earlier turns, and what rests on them in later ones. */
export function turnLine(tree: PointerTree, turn: number): Set<string> {
  const mine = new Set(tree.nodes.filter((n) => n.turn === turn).map((n) => n.id));
  const on = new Set(mine);
  const up = [...mine];
  while (up.length) {
    for (const t of tree.drawn.get(up.pop()!) ?? [])
      if (!on.has(t.to)) {
        on.add(t.to);
        up.push(t.to);
      }
  }
  // Down: nodes come in the order they ran, so one pass reaches every descendant.
  const down = new Set(mine);
  for (const n of tree.nodes)
    if (!down.has(n.id) && (tree.drawn.get(n.id) ?? []).some((t) => down.has(t.to))) {
      down.add(n.id);
      on.add(n.id);
    }
  return on;
}

/** The line from what started the turn down to a node, along each node's strongest tie. */
export function pathBack(tree: PointerTree, id: string): string[] {
  const out = [id];
  for (let p = tree.parent.get(id), g = 0; p && g < 500; p = tree.parent.get(p.to), g++) out.unshift(p.to);
  return out;
}
