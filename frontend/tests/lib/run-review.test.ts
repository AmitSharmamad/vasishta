// A chat read back as a run: steps numbered, how each came out, the links between them, chapters and install attempts.
import { expect, test } from "bun:test";
import type { Entry } from "@/lib/chat-stream";
import { pathTo, readRun, related } from "@/lib/run-review";

function call(name: string, args: unknown, result?: string): Entry {
  return { kind: "tool", name, args, result };
}

const SLACK_REFUSED = '[result#aaaaaaaaaaaa]\n[{"name":"slack","refusal":"auth_missing","message":"need a key"},{"name":"gh"}]';

const entries: Entry[] = [
  { kind: "user", text: "install slack" },
  call("install", { specs: [{ name: "slack" }, { name: "gh" }] }, SLACK_REFUSED),
  { kind: "answer", text: "Trying again" },
  { kind: "thinking", text: "hmm" },
  call("install", { specs: [{ name: "slack" }] }, '[result#bbbbbbbbbbbb]\n{"rows":[{"name":"slack"}]}'),
  call("python", { code: "x" }, '[result#cccccccccccc]\n{"exit_code":0,"stdout":"wrote /files/out.csv"}'),
  call("bash", { reason: "read it", script: "cat /files/out.csv", citations: ["result#cccccccccccc"] }, '{"exit_code":1}'),
  call("bash", { reason: "again", script: "cat /files/out.csv", citations: ["result#cccccccccccc"] }, '{"exit_code":0}'),
  call("fold", { first: "result#aaaaaaaaaaaa", last: "result#bbbbbbbbbbbb" }, "{}"),
  call("search", { query: "q" }),
  { kind: "answer", text: "  " },
  { kind: "answer", text: "Done" },
];

test("each call is a numbered step with its outcome and tone", () => {
  const run = readRun(entries);
  expect(run.turns).toBe(1);
  expect(run.steps.map((s) => s.tone)).toEqual(["warn", "ok", "ok", "bad", "ok", "ok", "ok"]);
  expect(run.steps[0]!.outcome).toBe("1 of 2 in");
  expect(run.steps[1]!.outcome).toBe("1 of 1 in");
  expect(run.steps[6]!.outcome).toBe("No result");
  expect(run.steps[0]!.rows[0]).toEqual({ name: "slack", ok: false, refusal: "auth_missing", message: "need a key", dry: false });
});

test("the agent's words split the run into chapters", () => {
  const run = readRun(entries);
  expect(run.chapters.map((c) => [c.kind, c.text, c.steps])).toEqual([
    ["ask", "install slack", []],
    ["say", "", [1]],
    ["say", "Trying again", [2, 3, 4, 5, 6, 7]],
    ["answer", "Done", []],
  ]);
});

test("links say which step a call rests on: a retry, a cited result, a file, a fold", () => {
  const run = readRun(entries);
  expect(run.steps[1]!.links).toEqual([{ kind: "retry", from: 1 }]);
  expect(run.steps[3]!.links).toEqual([
    { kind: "cites", from: 3 },
    { kind: "file", from: 3 },
  ]);
  expect(run.steps[4]!.links).toEqual([
    { kind: "cites", from: 3 },
    { kind: "file", from: 3 },
    { kind: "retry", from: 4 },
  ]);
  expect(run.steps[5]!.links).toEqual([
    { kind: "fold", from: 1 },
    { kind: "fold", from: 2 },
  ]);
  expect(run.outputs.get(3)).toEqual([
    { kind: "cites", from: 4 },
    { kind: "file", from: 4 },
    { kind: "cites", from: 5 },
    { kind: "file", from: 5 },
  ]);
});

test("each service keeps its attempts and how it fared", () => {
  const run = readRun(entries);
  expect(run.services.map((s) => [s.name, s.fate, s.attempts.length])).toEqual([
    ["slack", "retry", 2],
    ["gh", "first", 1],
  ]);
});

test("a service refused in a dry run only is refused, and a broken result has no rows", () => {
  const run = readRun([
    call("install", { dry_run: true, specs: [{ name: "x" }] }, '[{"name":"x","refusal":"bad"},{"nope":1},4]'),
    call("install", '{"specs":[{"name":"y"}]}', "not json"),
    call("install", "not json either", '{"other":1}'),
  ]);
  expect(run.steps[0]!.outcome).toBe("0 of 1 check out");
  expect(run.steps[0]!.tone).toBe("bad");
  expect(run.steps[1]!.rows).toEqual([]);
  expect(run.services).toEqual([{ name: "x", attempts: [{ step: 1, ok: false, refusal: "bad", message: null, dry: true }], fate: "refused" }]);
});

test("related steps are everything a step came from and led to", () => {
  const run = readRun(entries);
  expect([...related(run, 4)].sort()).toEqual([3, 5]);
  expect([...related(run, 1)].sort()).toEqual([2, 6]);
});

test("the path back follows the strongest link at each step", () => {
  const run = readRun(entries);
  expect(pathTo(run, 5)).toEqual([
    { n: 3, kind: null },
    { n: 4, kind: "file" },
    { n: 5, kind: "retry" },
  ]);
});
