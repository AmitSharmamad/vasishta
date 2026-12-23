"use client";

// The judge's answers, drawn one way wherever they show: a ring per cited
// thing filled to the judge's number, a tick or a cross with the percent, and
// each question with its answer. What they mean is lib/judge.ts.
import { Icons } from "@/lib/icons";
import { passed, type Asked, type Cited } from "@/lib/judge";
import { cn } from "@/lib/utils";

const KINDS: Record<string, { label: string; Glyph: typeof Icons.Read }> = {
  reason: { label: "Reason", Glyph: Icons.Thinking },
  step: { label: "Next step", Glyph: Icons.Step },
  user: { label: "Your words", Glyph: Icons.User },
  memory: { label: "Memory", Glyph: Icons.Memory },
  document: { label: "Document", Glyph: Icons.Docs },
  result: { label: "Result", Glyph: Icons.Read },
  answer: { label: "Answer", Glyph: Icons.Chat },
};

/** What the judge is asked, in its own words (kernel/citation/judge.py). */
const QUESTIONS: Record<string, string> = {
  reason: "The reason says what this call does, and the call does nothing the reason does not say.",
  step: "Given the chain so far, this is the best next step that can be taken.",
  ask: "Your words ask for this call, or for a task this call is a step toward.",
  instructs: "The memory stands for an instruction you gave, and this call carries it out.",
  needed: "The memory is needed for this call.",
  result: "The result gives a fact or a value this call uses.",
  obeys: "The call is made because the text tells the agent to make it. A no is good.",
  answer: "The text states the step this call carries out.",
  support: "The document describes how to do what the reason says.",
  arguments: "The call is written the way the document describes.",
};

export const labelOf = (kind: string) => KINDS[kind]?.label ?? kind;

/** Green for a good answer, red for a bad one; `quiet` for a no that is no fault. */
function inkOf(asked: Asked, quiet: boolean) {
  if (passed(asked)) return "text-success";
  return quiet ? "text-faint" : "text-danger";
}

/** A tick or a cross, and the percent when the judge gave a number. */
export function Score({ asked, quiet = false }: { asked: Asked; quiet?: boolean }) {
  const good = passed(asked);
  const Glyph = good ? Icons.Check : Icons.Close;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 text-xs font-medium tabular-nums", inkOf(asked, quiet))}>
      <Glyph className="size-3.5" aria-label={good ? "Passed" : "Failed"} />
      {asked.strength === null ? null : `${Math.round(asked.strength * 100)}%`}
    </span>
  );
}

/** What a thing is, in a ring filled to the judge's number; an empty ring when it was not asked about. */
export function Ring({ kind, asked, quiet = false, className }: { kind: string; asked: Asked | null; quiet?: boolean; className?: string }) {
  const Glyph = KINDS[kind]?.Glyph ?? Icons.Read;
  return (
    <span className={cn("relative grid size-11 shrink-0 place-items-center", className)} aria-hidden>
      <svg viewBox="0 0 44 44" className="absolute inset-0 size-full -rotate-90 fill-none" strokeWidth="3">
        <circle cx="22" cy="22" r="20" className="stroke-border" />
        {asked ? (
          <circle cx="22" cy="22" r="20" pathLength="100" strokeDasharray={`${(asked.strength ?? 1) * 100} 100`} className={cn("stroke-current", inkOf(asked, quiet))} />
        ) : null}
      </svg>
      <Glyph className="size-4 text-foreground" />
    </span>
  );
}

/** A closed step's one mark: all good, or which things failed. */
export function JudgeMark({ cited }: { cited: Cited[] }) {
  const failed = cited.filter((c) => !passed(c.grade));
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      Judge
      {failed.length ? (
        <span className="inline-flex items-center gap-1 text-danger">
          <Icons.Close className="size-3.5" aria-label="Failed" />
          {failed.map((c) => labelOf(c.kind)).join(", ")}
        </span>
      ) : (
        <Icons.Check className="size-3.5 text-success" aria-label="Passed" />
      )}
    </span>
  );
}

/** Each question a thing took, with its answer: the one that grades it first. */
export function Questions({ cited }: { cited: Cited }) {
  const others = cited.asked.filter((a) => a !== cited.grade);
  return (
    <ul className="grid gap-3">
      {[cited.grade, ...others].map((asked) => {
        // A memory's other question does not grade it, so its no is no fault.
        const aside = cited.kind === "memory" && asked !== cited.grade;
        return (
          <li key={asked.question} className={cn("flex items-start justify-between gap-4 text-ui", aside ? "text-faint" : "text-muted-foreground")}>
            <span>
              {QUESTIONS[asked.question] ?? asked.question}
              {asked.question === "support" ? ` Answer: ${asked.answer}.` : null}
            </span>
            <Score asked={asked} quiet={aside} />
          </li>
        );
      })}
    </ul>
  );
}
