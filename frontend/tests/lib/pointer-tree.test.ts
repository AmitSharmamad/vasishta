// A chat read back as the DAG its pointers make: each step under what it rests on, tags for documents and memories.
import { expect, test } from "bun:test";
import type { Entry } from "@/lib/chat-stream";
import { lineOf, pathBack, readTree, turnLine } from "@/lib/pointer-tree";

const USER = "111111111111";
const SEARCH = "aaaaaaaaaaaa";
const FETCH = "bbbbbbbbbbbb";
const REST = "cccccccccccc";
const READ = "999999999999";

const entries: Entry[] = [
  { kind: "user", text: "find tea", pointer: `user#${USER}` },
  {
    kind: "memories",
    memories: [{ id: "eeeeeeeeeeee", kind: "fact", body: "tea is green", answer: "steers", injected: true }],
  },
  {
    kind: "tool",
    name: "search",
    args: { reason: "look", citations: [`user#${USER}`] },
    result: `[result#${SEARCH}]\n{"hits":[{"document":"document#dddddddddddd","summary":"Tea guide"}]}`,
    judgment: {
      support: "unjudged",
      probability: 0,
      arguments_follow: 0,
      links: [{ pointer: `user#${USER}`, question: "asked", answer: "holds", strength: 0.9 }],
    },
  },
  { kind: "answer", text: "Looking further" },
  {
    kind: "tool",
    name: "fetch",
    args: { reason: "read", citations: ["document#dddddddddddd", "memory#eeeeeeeeeeee", `result#${SEARCH}`, `user#${USER}`] },
    result: `[result#${FETCH}]\nok`,
    judgment: {
      support: "does_not",
      probability: 0.2,
      arguments_follow: 0,
      reason: "fails",
      links: [
        { pointer: "memory#eeeeeeeeeeee", question: "needed", answer: "fails", strength: 0.1 },
        { pointer: `user#${USER}`, question: "asked", answer: "fails", strength: 0.3 },
      ],
    },
  },
  { kind: "answer", text: "Tea is green", pointer: "answer#222222222222" },
  { kind: "user", text: "again" },
  { kind: "tool", name: "bash", args: { script: "x", citations: ["result#000000000000"] }, result: '{"exit_code":1}' },
  { kind: "tool", name: "bash", args: { script: "x", citations: ["result#000000000000"] }, result: '{"exit_code":0}' },
  {
    kind: "tool",
    name: "rest",
    args: { reason: "call", citations: [`result#${FETCH}`] },
    result: `[result#${REST}]\n- [document#ffffffffffff] Other doc`,
  },
  { kind: "tool", name: "fetch", args: { citations: ["document#ffffffffffff"] }, result: `[result#${READ}]\nx` },
  { kind: "answer", text: "ok" },
];

test("users, steps and final answers are the nodes, narration is not", () => {
  const tree = readTree(entries);
  expect(tree.nodes.map((n) => n.id)).toEqual([USER, SEARCH, FETCH, "222222222222", "user-2", "step-3", "step-4", REST, READ, "answer-9"]);
  expect(tree.turns).toEqual([1, 2]);
  expect(tree.byId.get(SEARCH)?.title).toBe("look");
  expect(tree.byId.get(SEARCH)?.pointer).toBe(`result#${SEARCH}`);
  expect(tree.byId.get("step-3")?.failed).toBe(true);
});

test("a step's citations become ties and tags, the judge's no marked weak", () => {
  const fetch = readTree(entries).byId.get(FETCH)!;
  expect(fetch.tags).toEqual([
    { kind: "document", text: "read: Tea guide", pointer: "document#dddddddddddd", weak: true },
    { kind: "memory", text: "recalled: tea is green · not needed", pointer: "memory#eeeeeeeeeeee", weak: true },
    { kind: "fault", text: "not what was asked", pointer: `user#${USER}`, weak: true },
    { kind: "fault", text: "reason does not match the call", pointer: null, weak: true },
  ]);
  expect(fetch.ties).toEqual([
    { to: SEARCH, word: "reads", strength: 0.2, weak: true },
    { to: SEARCH, word: "acts on", strength: null, weak: false },
    { to: USER, word: "asked", strength: 0.3, weak: true },
  ]);
});

test("the drawn tie to a step is the strongest word, and a step with none hangs from its turn", () => {
  const tree = readTree(entries);
  expect(tree.drawn.get(SEARCH)).toEqual([{ to: USER, word: "asked", strength: 0.9, weak: false }]);
  expect(tree.drawn.get(FETCH)).toEqual([{ to: SEARCH, word: "acts on", strength: null, weak: false }]);
  expect(tree.drawn.get("step-3")).toEqual([{ to: "user-2", word: "asked", strength: null, weak: false }]);
  expect(tree.drawn.get("step-4")).toEqual([{ to: "step-3", word: "retry", strength: null, weak: false }]);
  expect(tree.drawn.get("222222222222")).toEqual([{ to: FETCH, word: "placed", strength: null, weak: false }]);
});

test("a step resting only on an earlier turn still starts from its own turn", () => {
  const tree = readTree(entries);
  expect(tree.drawn.get(REST)?.map((t) => t.to)).toEqual(["user-2", FETCH]);
  expect(tree.parent.get(REST)?.to).toBe(FETCH);
  expect(tree.depth.get(REST)).toBe(1);
  expect(tree.depth.get(FETCH)).toBe(2);
  expect(tree.byId.get(READ)?.tags[0]?.text).toBe("read: Other doc");
});

test("a node's line is what it rests on and what rests on it directly", () => {
  const tree = readTree(entries);
  expect([...lineOf(tree, FETCH)].sort()).toEqual([USER, "222222222222", SEARCH, FETCH, REST].sort());
});

test("a turn's line reaches back through earlier turns and on through later ones", () => {
  const tree = readTree(entries);
  expect([...turnLine(tree, 1)].sort()).toEqual([USER, SEARCH, FETCH, "222222222222", REST, READ, "answer-9"].sort());
  expect(turnLine(tree, 2).has(SEARCH)).toBe(true);
  expect(turnLine(tree, 2).has("222222222222")).toBe(false);
});

test("the path back follows each node's strongest tie to where it started", () => {
  expect(pathBack(readTree(entries), READ)).toEqual([USER, SEARCH, FETCH, REST, READ]);
});
