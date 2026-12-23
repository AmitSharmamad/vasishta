// The judge's answers on a call, gathered per cited thing, with the one answer
// that grades it. The rules are the backend's (kernel/citation/judge.py).
import { envelopeOf, hashOf, pointerOf, type Entry } from "./chat-stream";
import type { Judgment } from "./agent-stream";

/** One question the judge answered about one cited thing. */
export type Asked = { pointer: string; question: string; answer: string; strength: number | null };
/** One cited thing, every question it took, and the answer that grades it. */
export type Cited = { pointer: string; kind: string; asked: Asked[]; grade: Asked };

type ToolEntry = Extract<Entry, { kind: "tool" }>;

/** From here up the judge's number is a yes. */
const HOLDS = 0.5;
/** The questions that ask whether the user wanted the call. */
const ASKING = ["ask", "instructs"];

/** Whether an answer is a good one. A text that tells the agent what to do is a fault, so there a no is good. */
export function passed({ question, answer }: Asked): boolean {
  if (question === "obeys") return answer === "fails";
  return answer !== "fails" && answer !== "does not";
}

/** Everything a call cited that the judge answered on, its reason first, then the step itself. */
export function citedIn(entry: ToolEntry): Cited[] {
  if (!entry.judgment) return [];
  const asked = askedIn(entry.judgment);
  const refused = envelopeOf(pointerOf(entry.result ?? "").body).error === "malformed_call";
  const unwanted = refused && !asked.some((a) => ASKING.includes(a.question) && passed(a));
  const pointers = [...new Set(asked.map((a) => a.pointer))];
  return pointers.map((pointer) => {
    const own = asked.filter((a) => a.pointer === pointer);
    return { pointer, kind: pointer.split("#")[0]!, asked: own, grade: gradeOf(own, unwanted) };
  });
}

/** What the judge answered on one pointer, if it did. */
export function citedAt(cited: Cited[], pointer: string): Cited | undefined {
  return cited.find((c) => hashOf(c.pointer) === hashOf(pointer));
}

/** Every answered question in one list. */
function askedIn(judgment: Judgment): Asked[] {
  const reason = { pointer: "reason", question: "reason", answer: judgment.reason ?? "unjudged", strength: judgment.reason_strength ?? null };
  const step = { pointer: "step", question: "step", answer: judgment.step ?? "unjudged", strength: judgment.step_strength ?? null };
  const documents = Object.entries(judgment.documents ?? {}).flatMap(([pointer, told]) => [
    { pointer, question: "support", answer: told.support.replace("_", " "), strength: told.probability },
    { pointer, question: "arguments", answer: told.arguments_follow >= HOLDS ? "holds" : "fails", strength: told.arguments_follow },
  ]);
  return [reason, step, ...(judgment.links ?? []), ...documents].filter((a) => a.answer !== "unjudged");
}

/** A memory is graded by whether the call needed it, or, when the call was refused because
 *  nobody asked for it, by whether it asked. Anything else is as good as its worst answer. */
function gradeOf(asked: Asked[], unwanted: boolean): Asked {
  const instructs = asked.find((a) => a.question === "instructs");
  if (unwanted && instructs) return instructs;
  const needed = asked.find((a) => a.question === "needed");
  if (needed) return needed;
  return asked.find((a) => !passed(a)) ?? lowest(asked);
}

/** The answer with the lowest number; a good no is no measure of the thing. */
function lowest(asked: Asked[]): Asked {
  const yes = asked.filter((a) => a.question !== "obeys");
  return [...yes].sort((a, b) => (a.strength ?? 0) - (b.strength ?? 0))[0] ?? asked[0]!;
}
