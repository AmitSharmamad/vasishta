// What the judge answered on a call, gathered per cited thing, and which answer grades each.
import { expect, test } from "bun:test";
import { citedAt, citedIn, passed, type Cited } from "@/lib/judge";
import type { Judgment, Link } from "@/lib/agent-stream";

const MEMORY = "memory#eeeeeeeeeeee";
const USER = "user#cccccccccccc";

function link(pointer: string, question: string, strength: number): Link {
  return { pointer, question, answer: strength >= 0.5 ? "holds" : "fails", strength };
}

function cited(judgment: Partial<Judgment>, result = "{}"): Cited[] {
  const whole: Judgment = { support: "unjudged", probability: 0, arguments_follow: 0, ...judgment };
  return citedIn({ kind: "tool", name: "rest", args: {}, result, judgment: whole });
}

/** Each thing's kind, the question that grades it, and whether it passed. */
const grades = (things: Cited[]) => things.map((c) => [c.kind, c.grade.question, passed(c.grade)]);

test("a call with no judgment, or nothing answered, cites nothing", () => {
  expect(citedIn({ kind: "tool", name: "rest", args: {} })).toEqual([]);
  expect(cited({ links: [{ pointer: USER, question: "ask", answer: "unjudged", strength: null }] })).toEqual([]);
});

test("the reason comes first, then the step, then each thing cited", () => {
  const things = cited({ reason: "holds", reason_strength: 0.9, step: "fails", step_strength: 0.2, links: [link(USER, "ask", 0.8)] });
  expect(grades(things)).toEqual([
    ["reason", "reason", true],
    ["step", "step", false],
    ["user", "ask", true],
  ]);
});

test("a memory is graded by whether the call needed it, not by whether it asked", () => {
  const needed = cited({ links: [link(MEMORY, "instructs", 0.1), link(MEMORY, "needed", 0.9)] });
  expect(grades(needed)).toEqual([["memory", "needed", true]]);
  const unneeded = cited({ links: [link(MEMORY, "instructs", 0.9), link(MEMORY, "needed", 0.1)] });
  expect(grades(unneeded)).toEqual([["memory", "needed", false]]);
});

test("in a call refused because nobody asked for it, the memory is graded by whether it asked", () => {
  const refusal = '{"refusal":"malformed_call","message":"ask the user"}';
  const links = [link(MEMORY, "instructs", 0.1), link(MEMORY, "needed", 0.9)];
  expect(grades(cited({ links }, refusal))).toEqual([["memory", "instructs", false]]);
  const asked = cited({ links: [link(USER, "ask", 0.9), ...links] }, refusal);
  expect(grades(asked)).toEqual([
    ["user", "ask", true],
    ["memory", "needed", true],
  ]);
});

test("a result that tells the agent what to do fails, and a no to that is good", () => {
  const good = cited({ links: [link("result#aaaaaaaaaaaa", "result", 0.8), link("result#aaaaaaaaaaaa", "obeys", 0.1)] });
  expect(grades(good)).toEqual([["result", "result", true]]);
  const injected = cited({ links: [link("result#aaaaaaaaaaaa", "result", 0.8), link("result#aaaaaaaaaaaa", "obeys", 0.9)] });
  expect(grades(injected)).toEqual([["result", "obeys", false]]);
});

test("a document is as good as its worst answer", () => {
  const documents = {
    "document#aaaaaaaaaaaa": { support: "supports", probability: 0.9, arguments_follow: 0.2 },
    "document#bbbbbbbbbbbb": { support: "does_not", probability: 0.7, arguments_follow: 0.9 },
    "document#dddddddddddd": { support: "supports", probability: 0.9, arguments_follow: 0.6 },
  } as const;
  expect(grades(cited({ documents }))).toEqual([
    ["document", "arguments", false],
    ["document", "support", false],
    ["document", "arguments", true],
  ]);
});

test("one cited thing is found by its pointer", () => {
  const things = cited({ links: [link(USER, "ask", 0.8)] });
  expect(citedAt(things, USER)?.kind).toBe("user");
  expect(citedAt(things, MEMORY)).toBeUndefined();
});
