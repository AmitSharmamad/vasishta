"use client";

// Benchmark: the kept runs, every figure built up from one count, what one
// grader gave one run. The places down the sidebar (apps.ts FRAMES) are
// Overall, then each grader alone, by its name in `show`; `model` keeps one
// model, or none for all of them, picked beside the title. A grader's counts
// add over runs, tasks and models, never across graders, whose marks are
// different things; done, tokens and cost belong to a run. So Overall shows
// what belongs to a run (tasks done, tokens a run, cost a run) and each tool's
// score in its own card, never a score of all tools added; a grader's place
// shows its score split into right, missed and extra, against cost a run, and
// every task by model. Rows are the models, or the tasks when one model is
// kept. Under them every figure again as tables, every task of tasks.jsonl
// run or not, and how the numbers are made, with the prices used. The rows
// are benchmark/charts.json and benchmark/tasks.jsonl (lib/benchmark.ts);
// opening the window reads them again.
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import type { Charts, Count, Run, Task } from "@/lib/benchmark";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/app/empty-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** A run with whether it is done. */
type Kept = Run & { done: boolean };

/** A run at a grader's place: that grader's count for it, and its score. */
type Scored = Kept & Count & { score: number };

/** Runs taken together under one name, a model or a task: how many are done, and their tokens and cost, a run and in all. */
type Group<R extends Kept> = {
  name: string;
  runs: R[];
  done: number;
  tokens: number;
  tokensAll: number;
  cost: number;
  costAll: number;
};

/** A group at a grader's place, with that grader's counts added and its score. */
type Graded = Group<Scored> & Count & { score: number };

/** One chart of bars: the figure it draws for a group, what a full bar stands for, and the lines of its hover box. */
type Chart = {
  title: string;
  note: string;
  value: (group: Group<Kept>) => number;
  show: (value: number) => string;
  /** The value a full bar stands for; absent, the largest group's. */
  full?: number;
  lines: (group: Group<Kept>) => [figure: string, words: string][];
};

type Column<Row> = { head: string; show: (row: Row) => string; words?: boolean };

/** The graders that must be full for a run to be done, as `DONE` in benchmark/grade.py names them; a grader with nothing to grade is left out of the check. */
const DONE = ["rest", "install", "answer"];

const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
const whole = (value: number) => value.toLocaleString("en-US");
const short = (value: number) => (value >= 1e6 ? `${(value / 1e6).toFixed(2)}M` : `${Math.round(value / 1e3)}K`);
/** Dollars: two decimals from ten cents up, two figures that count below it. */
const money = (value: number) =>
  value >= 0.1 ? `$${Number(value.toFixed(2)).toLocaleString("en-US", { minimumFractionDigits: 2 })}` : `$${value.toPrecision(2)}`;

const sum = <Row,>(rows: Row[], pick: (row: Row) => number) => rows.reduce((total, row) => total + pick(row), 0);
const ascending = (one: string, other: string) => (one < other ? -1 : one > other ? 1 : 0);
/** A grader's name as a title. */
const titled = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
/** Names as one phrase, the last joined by a word: "search, fetch or rest". */
const listed = (names: string[], word: string) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} ${word} ${names[names.length - 1]}` : (names[0] ?? ""));
const runsWord = (count: number) => `${whole(count)} ${count === 1 ? "run" : "runs"}`;

/** Counts added: the one way a grader's counts over runs are summed, as the benchmark's own grade.py sums them. */
const added = (counts: Count[]): Count => ({ right: sum(counts, (one) => one.right), golden: sum(counts, (one) => one.golden), extra: sum(counts, (one) => one.extra) });
const scoreOf = (count: Count) => count.right / (count.golden + count.extra);

/** Whether a run is done: every grader in DONE full, and no held call of a tool that has no grader, which charts.json counts under the tool's own name. */
function isDone(run: Run, graders: string[]): boolean {
  const stray = Object.keys(run.counts).some((name) => !graders.includes(name));
  return !stray && DONE.every((name) => !run.counts[name] || (run.counts[name].right === run.counts[name].golden && run.counts[name].extra === 0));
}

/** The runs a grader counted something in, each with its count and score. */
function scored(runs: Kept[], tool: string): Scored[] {
  return runs.flatMap((run) => {
    const count = run.counts[tool];
    return count && count.golden + count.extra > 0 ? [{ ...run, ...count, score: scoreOf(count) }] : [];
  });
}

/** One grader's counts over some runs, added; none when it counted nothing in them. */
function toolOf(runs: Run[], tool: string): Count | null {
  const counts = runs.flatMap((run) => (run.counts[tool] ? [run.counts[tool]] : []));
  return counts.length ? added(counts) : null;
}

/** Runs taken together by a name, in the order the names first come. */
function grouped<R extends Kept>(runs: R[], name: (run: R) => string): Group<R>[] {
  return [...new Set(runs.map(name))].map((key) => {
    const own = runs.filter((run) => name(run) === key);
    const tokensAll = sum(own, (run) => run.tokens);
    const costAll = sum(own, (run) => run.cost);
    return { name: key, runs: own, done: own.filter((run) => run.done).length, tokens: tokensAll / own.length, tokensAll, cost: costAll / own.length, costAll };
  });
}

/** Groups at a grader's place, the highest score first. */
function graded(groups: Group<Scored>[]): Graded[] {
  return groups
    .map((group) => {
      const count = added(group.runs);
      return { ...group, ...count, score: scoreOf(count) };
    })
    .sort((one, other) => other.score - one.score);
}

/** The runs with the least and the most of a figure. */
function ends<R extends Kept>(runs: R[], pick: (run: R) => number): [R, R] {
  const order = [...runs].sort((one, other) => pick(one) - pick(other));
  return [order[0]!, order[order.length - 1]!];
}

/** What belongs to a run, drawn on Overall: done, tokens a run, cost a run. */
const RUN_CHARTS: Chart[] = [
  {
    title: "Tasks done",
    note: "A run is done when every operation, install and final list is full and no change was tried that nobody asked for.",
    value: (group) => group.done / group.runs.length,
    show: pct,
    full: 1,
    lines: (group) => [[`${whole(group.done)} of ${whole(group.runs.length)}`, "runs done"]],
  },
  {
    title: "Tokens a run",
    note: "Input plus output of every model call in a run, the average of the runs.",
    value: (group) => group.tokens,
    show: short,
    lines: (group) => {
      const [low, high] = ends(group.runs, (run) => run.tokens);
      return [
        [short(group.tokensAll), "all its runs"],
        [short(low.tokens), `fewest in a run, ${low.service}`],
        [short(high.tokens), `most in a run, ${high.service}`],
      ];
    },
  },
  {
    title: "Cost a run",
    note: "An estimate at list price, the average of the runs.",
    value: (group) => group.cost,
    show: money,
    lines: (group) => {
      const [low, high] = ends(group.runs, (run) => run.cost);
      return [
        [money(group.costAll), "all its runs"],
        [money(low.cost), `cheapest run, ${low.service}`],
        [money(high.cost), `dearest run, ${high.service}`],
      ];
    },
  },
];

/** A group's row on Overall: its runs, its tasks, done, each grader's score on its own, tokens and cost. */
const groupColumns = (first: string, tools: string[]): Column<Group<Kept>>[] => [
  { head: first, show: (group) => group.name, words: true },
  { head: "Runs", show: (group) => whole(group.runs.length) },
  { head: "Tasks", show: (group) => whole(new Set(group.runs.map((run) => run.task)).size) },
  { head: "Done", show: (group) => `${whole(group.done)} of ${whole(group.runs.length)}` },
  ...tools.map((tool): Column<Group<Kept>> => ({ head: titled(tool), show: (group) => (toolOf(group.runs, tool) ? pct(scoreOf(toolOf(group.runs, tool)!)) : "") })),
  { head: "Tokens a run", show: (group) => whole(Math.round(group.tokens)) },
  { head: "Tokens, all runs", show: (group) => whole(group.tokensAll) },
  { head: "Cost a run", show: (group) => money(group.cost) },
  { head: "Cost, all runs", show: (group) => money(group.costAll) },
];

/** A group's row at a grader's place: its score and the three counts it is made of. */
const gradedColumns = (first: string): Column<Graded>[] => [
  { head: first, show: (group) => group.name, words: true },
  { head: "Runs", show: (group) => whole(group.runs.length) },
  { head: "Score", show: (group) => pct(group.score) },
  { head: "Right", show: (group) => whole(group.right) },
  { head: "Golden", show: (group) => whole(group.golden) },
  { head: "Missed", show: (group) => whole(group.golden - group.right) },
  { head: "Extra", show: (group) => whole(group.extra) },
];

/** A task's row in the list of every task, run or not. */
type Covered = Task & { name: string; runs: Kept[] };
const taskColumns = (models: boolean): Column<Covered>[] => [
  { head: "Task", show: (task) => task.name, words: true },
  { head: "Kind", show: (task) => task.concern, words: true },
  { head: "Level", show: (task) => String(task.level) },
  { head: "Runs", show: (task) => whole(task.runs.length) },
  ...(models ? [{ head: "Models", show: (task: Covered) => whole(new Set(task.runs.map((run) => run.model)).size) }] : []),
  { head: "Done", show: (task) => (task.runs.length ? `${whole(task.runs.filter((run) => run.done).length)} of ${whole(task.runs.length)}` : "not run") },
];

/** Every run on Overall: done, each grader's score on its own, and what it used. */
const runColumns = (tools: string[]): Column<Kept>[] => [
  { head: "Task", show: (run) => run.service, words: true },
  { head: "Model", show: (run) => run.model, words: true },
  { head: "Done", show: (run) => (run.done ? "yes" : "no") },
  ...tools.map((tool): Column<Kept> => ({ head: titled(tool), show: (run) => (run.counts[tool] ? pct(scoreOf(run.counts[tool])) : "") })),
  { head: "Model calls", show: (run) => whole(run.calls) },
  { head: "Input tokens", show: (run) => whole(run.input) },
  { head: "Read from cache", show: (run) => whole(run.cached) },
  { head: "Output tokens", show: (run) => whole(run.output) },
  { head: "Cost", show: (run) => money(run.cost) },
  { head: "Seconds", show: (run) => run.seconds.toFixed(1) },
];

/** Every run at a grader's place: its count and score there. */
const SCORED: Column<Scored>[] = [
  { head: "Task", show: (run) => run.service, words: true },
  { head: "Model", show: (run) => run.model, words: true },
  { head: "Score", show: (run) => pct(run.score) },
  { head: "Right", show: (run) => whole(run.right) },
  { head: "Golden", show: (run) => whole(run.golden) },
  { head: "Missed", show: (run) => whole(run.golden - run.right) },
  { head: "Extra", show: (run) => whole(run.extra) },
  { head: "Done", show: (run) => (run.done ? "yes" : "no") },
];

/** A model's list price is on each of its runs. */
const PRICES: Column<Group<Kept>>[] = [
  { head: "Model", show: (group) => group.name, words: true },
  { head: "Input, $ a million tokens", show: (group) => `$${group.runs[0]!.price_in}` },
  { head: "Input read from cache", show: (group) => `$${group.runs[0]!.price_cached}` },
  { head: "Output", show: (group) => `$${group.runs[0]!.price_out}` },
];

const CARD = "rounded-lg bg-card shadow-card ring-1 ring-border";
/** What writes the rows, from the repository's root. */
const COMMAND = "uv run --project vasishta python benchmark/charts.py";
/** The model choice that keeps every model. */
const ALL = "all";

export function BenchmarkApp({ charts }: { charts: Charts }) {
  const search = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  /** The place shown: one grader by its name, or none for Overall. */
  const tool = search?.get("show") ?? null;
  /** The model kept, or none for all of them. */
  const model = search?.get("model") ?? null;
  const go = (next: string) => {
    const params = new URLSearchParams(tool ? { show: tool } : {});
    if (next !== ALL) params.set("model", next);
    const query = params.toString();
    router.push(query ? `${path}?${query}` : path);
  };
  const kept: Kept[] = charts.runs.map((run) => ({ ...run, done: isDone(run, charts.graders) }));
  const models = [...new Set(kept.map((run) => run.model))];
  const pool = kept.filter((run) => !model || run.model === model);
  const runs = tool ? scored(pool, tool) : pool;
  const picker = <Picker models={models} runs={kept} model={model} onPick={go} />;
  if (!runs.length) {
    return (
      <div className="flex flex-col gap-6 p-6 max-md:p-4">
        {charts.runs.length ? <div className="flex justify-end">{picker}</div> : null}
        <EmptyState
          icon={Icons.Chart}
          title={charts.runs.length ? `No kept run${model ? ` of ${model}` : ""} is graded on ${tool ?? "anything"} yet` : "No runs to chart yet"}
          description={
            <>
              {charts.runs.length ? "List a run of a task this grader reads in benchmark/kept.txt, then write the rows again" : "Write the rows from the kept runs"}, from the
              repository&apos;s root, and open Benchmark again: <code className="font-mono text-xs">{COMMAND}</code>
            </>
          }
        />
      </div>
    );
  }
  /** What a row stands for: a model, or a task when one model is kept. */
  const by = model ? "Task" : "Model";
  const nameOf = (run: Kept) => (model ? run.service : run.model);
  const tools = charts.graders.filter((name) => pool.some((run) => run.counts[name]));
  const idle = charts.graders.filter((name) => !tools.includes(name));
  const sorted = <R extends Kept>(rows: R[]) => [...rows].sort((one, other) => ascending(one.service, other.service) || ascending(one.model, other.model) || ascending(one.run, other.run));
  const title = `${tool ? titled(tool) : "Overall"} benchmark${model ? `, ${model}` : ""}`;

  return (
    <div className="flex flex-col gap-6 p-6 max-md:p-4">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="type-h1">{title}</h1>
          {picker}
        </div>
        {tool ? <ToolLead runs={runs as Scored[]} groups={graded(grouped(runs as Scored[], nameOf))} tool={tool} /> : <RunLead runs={pool} tasks={charts.tasks} />}
        <p className="text-xs text-muted-foreground">
          {model ? "Each row is a task this model ran." : "Each model is shown over the runs it has; a task a model has not run is left out of its figures."}{" "}
          {tool ? `The ${tool} grader's counts add over runs; tokens and cost are each run's whole.` : "A grader's marks never add to another's, so each tool has its own score; done, tokens and cost belong to a run."}
        </p>
      </header>

      {tool ? (
        <ToolPlace runs={runs as Scored[]} by={by} nameOf={nameOf} model={model} />
      ) : (
        <>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(16rem,1fr))] gap-4">
            {RUN_CHARTS.map((chart) => (
              <Bars key={chart.title} chart={chart} groups={grouped(pool, nameOf).sort((one, other) => other.done / other.runs.length - one.done / one.runs.length || one.cost - other.cost)} />
            ))}
          </div>
          <section className="flex flex-col gap-3">
            <h2 className="type-h2">Each tool on its own</h2>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(18rem,1fr))] gap-4">
              {tools.map((name) => (
                <Splits key={name} title={titled(name)} note={`The ${name} grader's score, right out of golden plus extra.`} groups={graded(grouped(scored(pool, name), nameOf))} />
              ))}
              {idle.length ? (
                <section className={cn(CARD, "flex flex-col gap-2 p-4 opacity-70")}>
                  <h2 className="type-h2">{titled(listed(idle, "and"))}</h2>
                  <p className="text-xs text-muted-foreground">No kept run{model ? ` of ${model}` : ""} is graded on these yet. Each would be a card like the ones beside it.</p>
                </section>
              ) : null}
            </div>
          </section>
          <Section title={model ? "Each task" : "Each model over its runs"}>
            <Figures rows={grouped(pool, nameOf)} columns={groupColumns(by, tools)} id={(group) => group.name} />
          </Section>
          <Section title="Every task, run or not">
            <Figures
              rows={charts.tasks.map((task) => ({ ...task, name: pool.find((run) => run.task === task.id)?.service ?? task.id, runs: pool.filter((run) => run.task === task.id) }))}
              columns={taskColumns(!model)}
              id={(task) => task.id}
              faint={(task) => !task.runs.length}
            />
          </Section>
          <Section title="Every run">
            <Figures rows={sorted(pool)} columns={runColumns(tools)} id={(run) => run.run} />
          </Section>
        </>
      )}

      <details className={cn(CARD, "group min-w-0 overflow-clip")}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 text-ui font-medium [&::-webkit-details-marker]:hidden">
          How the numbers are made, and the prices used
          <Icons.Disclose className="size-3.5 shrink-0 text-faint transition-transform duration-(--motion-2) group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
        </summary>
        <ul className="flex list-disc flex-col gap-1 pr-4 pb-4 pl-8 text-ui text-muted-foreground">
          <li>
            Score: one grader&apos;s count, marks right out of the golden marks plus the extra ones. Missed is golden less right. A group&apos;s score puts the counts of all its
            runs together, so a task with many marks weighs more. Two graders&apos; marks are never added: an install mark is a field of a spec, a links mark a citation.
          </li>
          <li>Done: every operation, install and final list full, and no change tried that nobody asked for, as the benchmark&apos;s grade.py says.</li>
          <li>Tokens: what the server kept for each model call of a run, input plus output. Input read from the model&apos;s cache is part of the input.</li>
          <li>
            Cost: an estimate, each call&apos;s tokens times the list price below. The benchmark keeps no cost of its own. A write to a model&apos;s cache is not in a
            run&apos;s record, so it is priced as plain input.
          </li>
        </ul>
        <Figures rows={grouped(pool, (run) => run.model)} columns={PRICES} id={(group) => group.name} />
      </details>
    </div>
  );
}

/** The model choice beside the title: all of them, or one. */
function Picker({ models, runs, model, onPick }: { models: string[]; runs: Run[]; model: string | null; onPick: (model: string) => void }) {
  return (
    <Select value={model ?? ALL} onValueChange={onPick}>
      <SelectTrigger aria-label="Model" className="w-60">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>All models</SelectItem>
        {models.map((name) => (
          <SelectItem key={name} value={name}>
            {name} <span className="text-muted-foreground">{runsWord(runs.filter((run) => run.model === name).length)}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Overall's sentence: the runs, the tasks they cover, what they used, and how many are done. */
function RunLead({ runs, tasks }: { runs: Kept[]; tasks: Task[] }) {
  return (
    <p className="text-ui">
      <Figure>{whole(runs.length)}</Figure> runs over <Figure>{whole(new Set(runs.map((run) => run.task)).size)}</Figure> of the{" "}
      <Figure>{whole(tasks.length)}</Figure> tasks used <Figure>{short(sum(runs, (run) => run.tokens))}</Figure> tokens, about{" "}
      <Figure>{money(sum(runs, (run) => run.cost))}</Figure> at list price. <Figure>{whole(runs.filter((run) => run.done).length)}</Figure> of them are done.
    </p>
  );
}

/** A grader's sentence: its runs, and the highest group with what it missed and added. */
function ToolLead({ runs, groups, tool }: { runs: Scored[]; groups: Graded[]; tool: string }) {
  const top = groups[0]!;
  return (
    <p className="text-ui">
      <Figure>{whole(runs.length)}</Figure> runs are graded on {tool}. <Figure>{top.name}</Figure> scores highest, <Figure>{pct(top.score)}</Figure>, missing{" "}
      <Figure>{whole(top.golden - top.right)}</Figure> of <Figure>{whole(top.golden)}</Figure> marks and adding <Figure>{whole(top.extra)}</Figure> extra.
    </p>
  );
}

/** A grader's place: its score split, against cost a run, every task by model, then the tables. */
function ToolPlace({ runs, by, nameOf, model }: { runs: Scored[]; by: string; nameOf: (run: Kept) => string; model: string | null }) {
  const groups = graded(grouped(runs, nameOf));
  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(20rem,1fr))] gap-4">
        <Splits title="Score" note="Right out of golden plus extra; each bar split into right, missed and extra." groups={groups} />
        <Scatter groups={groups} by={by} />
      </div>
      {model ? null : (
        <Section title="Every task by model" note="This grader's score of each pair, its number of runs beside it. A dash is a pair never run.">
          <Grid runs={runs} />
        </Section>
      )}
      <Section title={model ? "Each task" : "Each model over its runs"}>
        <Figures rows={groups} columns={gradedColumns(by)} id={(group) => group.name} />
      </Section>
      <Section title="Every run">
        <Figures rows={[...runs].sort((one, other) => ascending(one.service, other.service) || ascending(one.model, other.model))} columns={SCORED} id={(run) => run.run} />
      </Section>
    </>
  );
}

/** A figure inside a sentence. */
function Figure({ children }: { children: string }) {
  return <b className="font-semibold tabular-nums">{children}</b>;
}

/** A card holding a table, under its title. */
function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className={cn(CARD, "min-w-0 overflow-clip")}>
      <div className="flex flex-col gap-1 p-4">
        <h2 className="type-h2">{title}</h2>
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** One chart: a bar a group, in the order given, each with its box of lines on hover or focus. */
function Bars({ chart, groups }: { chart: Chart; groups: Group<Kept>[] }) {
  const full = chart.full ?? Math.max(...groups.map(chart.value));
  return (
    <section className={cn(CARD, "flex min-w-0 flex-col gap-2 p-4")}>
      <h2 className="type-h2">{chart.title}</h2>
      <p className="text-xs text-muted-foreground">{chart.note}</p>
      <ul aria-label={chart.title} className="flex flex-col gap-4 pt-2">
        {groups.map((group) => (
          <Tooltip key={group.name}>
            <TooltipTrigger asChild>
              <li tabIndex={0} className="group/bar flex cursor-default flex-col gap-2 rounded-sm">
                <Label name={group.name} runs={group.runs.length} figure={chart.show(chart.value(group))} />
                <span className={cn("block h-2.5 rounded-r-sm", chart.full ? "bg-dim/15" : null)}>
                  <span
                    className="block h-full min-w-0.5 rounded-r-sm bg-dim transition-colors duration-(--motion-1) group-hover/bar:bg-foreground group-focus-visible/bar:bg-foreground motion-reduce:transition-none"
                    style={{ width: `${full ? (100 * chart.value(group)) / full : 0}%` }}
                  />
                </span>
              </li>
            </TooltipTrigger>
            <Lines name={group.name} lines={chart.lines(group)} />
          </Tooltip>
        ))}
      </ul>
    </section>
  );
}

/** One grader's score a group, each bar split into right, missed and extra. */
function Splits({ title, note, groups }: { title: string; note: string; groups: Graded[] }) {
  return (
    <section className={cn(CARD, "flex min-w-0 flex-col gap-2 p-4")}>
      <h2 className="type-h2">{title}</h2>
      <p className="text-xs text-muted-foreground">{note}</p>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <Key className="bg-dim">right</Key>
        <Key className="bg-dim/25">missed</Key>
        <Key className="bg-danger">extra</Key>
      </p>
      <ul aria-label={title} className="flex flex-col gap-4 pt-2">
        {groups.map((group) => {
          const all = group.golden + group.extra;
          return (
            <Tooltip key={group.name}>
              <TooltipTrigger asChild>
                <li tabIndex={0} className="flex cursor-default flex-col gap-2 rounded-sm">
                  <Label name={group.name} runs={group.runs.length} figure={pct(group.score)} />
                  <span className="flex h-2.5 overflow-hidden rounded-r-sm">
                    <span className="block h-full bg-dim" style={{ width: `${(100 * group.right) / all}%` }} />
                    <span className="block h-full bg-dim/25" style={{ width: `${(100 * (group.golden - group.right)) / all}%` }} />
                    <span className="block h-full bg-danger" style={{ width: `${(100 * group.extra) / all}%` }} />
                  </span>
                </li>
              </TooltipTrigger>
              <Lines
                name={group.name}
                lines={[
                  [`${whole(group.right)} of ${whole(group.golden)}`, "marks right"],
                  [whole(group.golden - group.right), "missed"],
                  [whole(group.extra), "extra"],
                ]}
              />
            </Tooltip>
          );
        })}
      </ul>
    </section>
  );
}

/** A grader's score against cost a run, a dot a group, cost on a log scale: up and left is better. */
function Scatter({ groups, by }: { groups: Graded[]; by: string }) {
  const low = Math.floor(Math.log10(Math.min(...groups.map((group) => group.cost))));
  const high = Math.ceil(Math.log10(Math.max(...groups.map((group) => group.cost))));
  const floor = Math.min(0.5, Math.floor(Math.min(...groups.map((group) => group.score)) * 10) / 10);
  const x = (cost: number) => (100 * (Math.log10(cost) - low)) / Math.max(1, high - low);
  const y = (score: number) => (100 * (1 - (score - floor) / (1 - floor)));
  const ticks = Array.from({ length: Math.max(1, high - low) + 1 }, (_, i) => 10 ** (low + i));
  return (
    <section className={cn(CARD, "flex min-w-0 flex-col gap-2 p-4")}>
      <h2 className="type-h2">Score against cost a run</h2>
      <p className="text-xs text-muted-foreground">A dot a {by.toLowerCase()}: its score here, against what one of its runs costs on average, on a log scale. Up and left is better.</p>
      <div className="relative mt-2 mr-24 mb-6 ml-10 h-56">
        {[floor, (1 + floor) / 2, 1].map((score) => (
          <span key={score} className="absolute inset-x-0 border-t border-border-muted" style={{ top: `${y(score)}%` }}>
            <span className="absolute -top-2 right-full pr-2 text-xs text-muted-foreground tabular-nums">{pct(score)}</span>
          </span>
        ))}
        {ticks.map((cost) => (
          <span key={cost} className="absolute top-full -translate-x-1/2 pt-1 text-xs text-muted-foreground tabular-nums" style={{ left: `${x(cost)}%` }}>
            {money(cost)}
          </span>
        ))}
        {groups.map((group) => (
          <Tooltip key={group.name}>
            <TooltipTrigger asChild>
              <span
                tabIndex={0}
                className="group/dot absolute flex -translate-y-1/2 items-center gap-2 rounded-sm"
                style={{ left: `calc(${x(group.cost)}% - 0.3rem)`, top: `${y(group.score)}%` }}
              >
                <span className="size-2.5 shrink-0 rounded-full bg-dim group-hover/dot:bg-foreground group-focus-visible/dot:bg-foreground" />
                <span className="text-xs whitespace-nowrap">{group.name}</span>
              </span>
            </TooltipTrigger>
            <Lines
              name={group.name}
              lines={[
                [pct(group.score), "score"],
                [money(group.cost), "cost a run"],
                [runsWord(group.runs.length), "kept"],
              ]}
            />
          </Tooltip>
        ))}
      </div>
    </section>
  );
}

/** Every task by model: a grader's score of each pair, its runs beside it, a dash where none ran. */
function Grid({ runs }: { runs: Scored[] }) {
  const models = graded(grouped(runs, (run) => run.model)).map((group) => group.name);
  const tasks = [...new Set(runs.map((run) => run.service))].sort(ascending);
  const columns: Column<string>[] = [
    { head: "Task", show: (task) => task, words: true },
    ...models.map((name): Column<string> => ({
      head: name,
      show: (task) => {
        const own = runs.filter((run) => run.service === task && run.model === name);
        return own.length ? `${pct(scoreOf(added(own)))}${own.length > 1 ? ` ×${own.length}` : ""}` : "—";
      },
    })),
  ];
  return <Figures rows={tasks} columns={columns} id={(task) => task} />;
}

/** A bar's line: the group's name and runs, and its figure. */
function Label({ name, runs, figure }: { name: string; runs: number; figure: string }) {
  return (
    <span className="flex items-baseline justify-between gap-2 text-ui">
      <span className="min-w-0 truncate">
        {name}
        <span className="ml-2 text-xs text-muted-foreground">{runsWord(runs)}</span>
      </span>
      <span className="font-medium whitespace-nowrap tabular-nums">{figure}</span>
    </span>
  );
}

/** A swatch and its word, in a chart's key. */
function Key({ className, children }: { className: string; children: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={cn("size-2.5 rounded-sm", className)} aria-hidden />
      {children}
    </span>
  );
}

/** The hover box of a bar or a dot. */
function Lines({ name, lines }: { name: string; lines: [figure: string, words: string][] }) {
  return (
    <TooltipContent side="bottom" align="start" className="flex flex-col gap-1 tabular-nums">
      <span className="text-muted-foreground">{name}</span>
      {lines.map(([figure, words]) => (
        <span key={words} className="flex items-baseline gap-2">
          <b className="font-medium whitespace-nowrap text-popover-foreground">{figure}</b>
          <span className="text-muted-foreground">{words}</span>
        </span>
      ))}
    </TooltipContent>
  );
}

/** A table of figures: words to the left, numbers to the right; a faint row is one with nothing in it. */
function Figures<Row>({ rows, columns, id, faint }: { rows: Row[]; columns: Column<Row>[]; id: (row: Row) => string; faint?: (row: Row) => boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {columns.map((column) => (
            <TableHead key={column.head} className={column.words ? undefined : "text-right"}>
              {column.head}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={id(row)} className={faint?.(row) ? "text-faint" : undefined}>
            {columns.map((column) => (
              <TableCell key={column.head} className={column.words ? undefined : "text-right tabular-nums"}>
                {column.show(row)}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
