"use client";

// Benchmark: the kept runs by model, one place a tool. The places down the
// sidebar (apps.ts FRAMES) are Overall, every grader's marks together, then
// each grader alone, by its name in `show`. A place is one sentence of where
// it stands, then three charts with the models in one order (by score, highest
// first): the score over a model's runs, the tokens a run and the cost a run,
// a bar a model, with a model's spread in a box on hover or focus. Under them
// every figure again as two tables (each model, every run; Overall's first
// gives each tool's score beside the overall one), and how the numbers are
// made, with the prices used. The rows are benchmark/charts.json
// (lib/benchmark.ts); opening the window reads it again.
import { useSearchParams } from "next/navigation";
import type { Charts, Count, Run } from "@/lib/benchmark";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/app/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** A run at the place shown: its count there, one tool's or every grader's added up, and its score. */
type Scored = Run & Count & { score: number };

/** A model over its runs: the marks of all of them together, and its tokens and cost, a run and in all. */
type Model = Count & {
  model: string;
  runs: Scored[];
  score: number;
  tokens: number;
  tokensAll: number;
  cost: number;
  costAll: number;
};

/** One chart: the figure it draws for a model, what a full bar stands for, and the lines of its hover box. */
type Chart = {
  title: string;
  note: string;
  label: string;
  value: (model: Model) => number;
  show: (value: number) => string;
  /** The value a full bar stands for; absent, the largest model's. */
  full?: number;
  lines: (model: Model) => [figure: string, words: string][];
};

type Column<Row> = { head: string; show: (row: Row) => string; words?: boolean };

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

/** Counts added: the one way a run's graders and a model's runs are summed, as the benchmark's own grade.py sums them. */
const added = (counts: Count[]): Count => ({ right: sum(counts, (one) => one.right), golden: sum(counts, (one) => one.golden), extra: sum(counts, (one) => one.extra) });
const scoreOf = (count: Count) => count.right / (count.golden + count.extra);

/** The runs a place shows, each with its count there: one tool's own, or every grader's together. A run with nothing counted there is left out. */
function placed(runs: Run[], tool: string | null): Scored[] {
  return runs.flatMap((run) => {
    const count = tool ? run.counts[tool] : added(Object.values(run.counts));
    return count && count.golden + count.extra > 0 ? [{ ...run, ...count, score: scoreOf(count) }] : [];
  });
}

/** One tool's score over some runs, all their marks together; blank when none of them is graded on it. */
function within(runs: Run[], tool: string): string {
  const counts = runs.flatMap((run) => (run.counts[tool] ? [run.counts[tool]] : []));
  return counts.length ? pct(scoreOf(added(counts))) : "";
}

/** The runs with the least and the most of a figure. */
function ends(runs: Scored[], pick: (run: Scored) => number): [Scored, Scored] {
  const order = [...runs].sort((one, other) => pick(one) - pick(other));
  return [order[0]!, order[order.length - 1]!];
}

/** Each model over its runs, the highest score first. */
function byModel(runs: Scored[]): Model[] {
  return [...new Set(runs.map((run) => run.model))]
    .map((model) => {
      const own = runs.filter((run) => run.model === model);
      const count = added(own);
      const tokensAll = sum(own, (run) => run.tokens);
      const costAll = sum(own, (run) => run.cost);
      return { model, runs: own, ...count, score: scoreOf(count), tokens: tokensAll / own.length, tokensAll, cost: costAll / own.length, costAll };
    })
    .sort((one, other) => other.score - one.score);
}

const CHARTS: Chart[] = [
  {
    title: "Score",
    note: "Marks right out of the golden marks plus the extra ones, all of a model's runs together.",
    label: "Score of each model over its runs",
    value: (model) => model.score,
    show: pct,
    full: 1,
    lines: (model) => {
      const [low, high] = ends(model.runs, (run) => run.score);
      return [
        [`${whole(model.right)} of ${whole(model.golden)}`, "marks right"],
        [whole(model.extra), "extra marks"],
        [pct(low.score), `lowest run, ${low.service}`],
        [pct(high.score), `highest run, ${high.service}`],
      ];
    },
  },
  {
    title: "Tokens a run",
    note: "Input plus output of every model call in a run, the average of a model's runs.",
    label: "Tokens a run of each model",
    value: (model) => model.tokens,
    show: short,
    lines: (model) => {
      const [low, high] = ends(model.runs, (run) => run.tokens);
      return [
        [short(model.tokensAll), "all its runs"],
        [short(low.tokens), `fewest in a run, ${low.service}`],
        [short(high.tokens), `most in a run, ${high.service}`],
      ];
    },
  },
  {
    title: "Cost a run",
    note: "An estimate at list price, the average of a model's runs.",
    label: "Cost a run of each model",
    value: (model) => model.cost,
    show: money,
    lines: (model) => {
      const [low, high] = ends(model.runs, (run) => run.cost);
      return [
        [money(model.costAll), "all its runs"],
        [money(low.cost), `cheapest run, ${low.service}`],
        [money(high.cost), `dearest run, ${high.service}`],
      ];
    },
  },
];

/** Each model's row; Overall gives a column to each tool before the score of them all. */
const modelColumns = (tools: string[]): Column<Model>[] => [
  { head: "Model", show: (model) => model.model, words: true },
  { head: "Runs", show: (model) => whole(model.runs.length) },
  ...tools.map((tool): Column<Model> => ({ head: titled(tool), show: (model) => within(model.runs, tool) })),
  { head: tools.length ? "Overall" : "Score", show: (model) => pct(model.score) },
  { head: "Marks right", show: (model) => whole(model.right) },
  { head: "Golden marks", show: (model) => whole(model.golden) },
  { head: "Extra", show: (model) => whole(model.extra) },
  { head: "Tokens a run", show: (model) => whole(Math.round(model.tokens)) },
  { head: "Tokens, all runs", show: (model) => whole(model.tokensAll) },
  { head: "Cost a run", show: (model) => money(model.cost) },
  { head: "Cost, all runs", show: (model) => money(model.costAll) },
];

const RUNS: Column<Scored>[] = [
  { head: "Service", show: (run) => run.service, words: true },
  { head: "Model", show: (run) => run.model, words: true },
  { head: "Score", show: (run) => pct(run.score) },
  { head: "Marks right", show: (run) => whole(run.right) },
  { head: "Golden marks", show: (run) => whole(run.golden) },
  { head: "Extra", show: (run) => whole(run.extra) },
  { head: "Model calls", show: (run) => whole(run.calls) },
  { head: "Input tokens", show: (run) => whole(run.input) },
  { head: "Read from cache", show: (run) => whole(run.cached) },
  { head: "Output tokens", show: (run) => whole(run.output) },
  { head: "Cost", show: (run) => money(run.cost) },
  { head: "Seconds", show: (run) => run.seconds.toFixed(1) },
];

/** A model's list price is on each of its runs. */
const PRICES: Column<Model>[] = [
  { head: "Model", show: (model) => model.model, words: true },
  { head: "Input, $ a million tokens", show: (model) => `$${model.runs[0]!.price_in}` },
  { head: "Input read from cache", show: (model) => `$${model.runs[0]!.price_cached}` },
  { head: "Output", show: (model) => `$${model.runs[0]!.price_out}` },
];

const CARD = "rounded-lg bg-card shadow-card ring-1 ring-border";
/** What writes the rows, from the repository's root. */
const COMMAND = "uv run --project vasishta python benchmark/charts.py";

export function BenchmarkApp({ charts }: { charts: Charts }) {
  /** The place shown: one grader by its name, or none for every tool together. */
  const tool = useSearchParams()?.get("show") ?? null;
  const runs = placed(charts.runs, tool);
  if (!runs.length) {
    return (
      <div className="p-6 max-md:p-4">
        <EmptyState
          icon={Icons.Chart}
          title={charts.runs.length ? `No kept run is graded on ${tool} yet` : "No runs to chart yet"}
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
  const models = byModel(runs);
  const top = models[0]!;
  const sorted = [...runs].sort((one, other) => ascending(one.service, other.service) || ascending(one.model, other.model) || ascending(one.run, other.run));
  /** Overall only: the graders some kept run is graded on, in the benchmark's order, and those none is. */
  const graded = tool ? [] : charts.graders.filter((name) => charts.runs.some((run) => run.counts[name]));
  const ungraded = tool ? [] : charts.graders.filter((name) => !graded.includes(name));

  return (
    <div className="flex flex-col gap-6 p-6 max-md:p-4">
      <header className="flex flex-col gap-2">
        <h1 className="type-h1">{tool ? titled(tool) : "Overall"} benchmark: score, tokens and cost by model</h1>
        <p className="text-ui">
          <Figure>{whole(runs.length)}</Figure> runs so far used <Figure>{short(sum(runs, (run) => run.tokens))}</Figure> tokens, about{" "}
          <Figure>{money(sum(runs, (run) => run.cost))}</Figure> at list price. <Figure>{top.model}</Figure> scores highest, <Figure>{pct(top.score)}</Figure> of its marks, at
          about <Figure>{money(top.cost)}</Figure> a run.
        </p>
        <p className="text-xs text-muted-foreground">
          Each model is shown over the runs it has. A service a model has not run is left out.
          {ungraded.length ? ` No kept run is graded on ${listed(ungraded, "or")} yet, so the overall score is of ${listed(graded, "and")} alone.` : null}
        </p>
      </header>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(16rem,1fr))] gap-4">
        {CHARTS.map((chart) => (
          <Bars key={chart.title} chart={chart} models={models} />
        ))}
      </div>

      <section className={cn(CARD, "min-w-0 overflow-clip")}>
        <h2 className="type-h2 p-4">Each model over its runs</h2>
        <Figures rows={models} columns={modelColumns(graded)} id={(model) => model.model} />
      </section>

      <section className={cn(CARD, "min-w-0 overflow-clip")}>
        <h2 className="type-h2 p-4">Every run</h2>
        <Figures rows={sorted} columns={RUNS} id={(run) => run.run} />
      </section>

      <details className={cn(CARD, "group min-w-0 overflow-clip")}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 text-ui font-medium [&::-webkit-details-marker]:hidden">
          How the numbers are made, and the prices used
          <Icons.Disclose className="size-3.5 shrink-0 text-faint transition-transform duration-(--motion-2) group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
        </summary>
        <ul className="flex list-disc flex-col gap-1 pr-4 pb-4 pl-8 text-ui text-muted-foreground">
          <li>
            Score: {tool ? `the ${tool} grader's own count for a run` : "every grader's count for a run, added up"}, marks right out of the golden marks plus the extra ones. A
            model&apos;s score puts the marks of all its runs together, so a {tool ? "service" : "tool or a service"} with many marks weighs more.
          </li>
          <li>Tokens: what the server kept for each model call of a run, input plus output. Input read from the model&apos;s cache is part of the input.</li>
          <li>
            Cost: an estimate, each call&apos;s tokens times the list price below. The benchmark keeps no cost of its own. A write to a model&apos;s cache is not in a
            run&apos;s record, so it is priced as plain input.
          </li>
        </ul>
        <Figures rows={models} columns={PRICES} id={(model) => model.model} />
      </details>
    </div>
  );
}

/** A figure inside the sentence at the top. */
function Figure({ children }: { children: string }) {
  return <b className="font-semibold tabular-nums">{children}</b>;
}

/** One chart: a bar a model, the models in the order given, each with its box of lines on hover or focus. */
function Bars({ chart, models }: { chart: Chart; models: Model[] }) {
  const full = chart.full ?? Math.max(...models.map(chart.value));
  return (
    <section className={cn(CARD, "flex min-w-0 flex-col gap-2 p-4")}>
      <h2 className="type-h2">{chart.title}</h2>
      <p className="text-xs text-muted-foreground">{chart.note}</p>
      <ul aria-label={chart.label} className="flex flex-col gap-4 pt-2">
        {models.map((model) => (
          <Tooltip key={model.model}>
            <TooltipTrigger asChild>
              <li tabIndex={0} className="group/bar flex cursor-default flex-col gap-2 rounded-sm">
                <span className="flex items-baseline justify-between gap-2 text-ui">
                  <span className="min-w-0 truncate">
                    {model.model}
                    <span className="ml-2 text-xs text-muted-foreground">
                      {model.runs.length} {model.runs.length === 1 ? "run" : "runs"}
                    </span>
                  </span>
                  <span className="font-medium whitespace-nowrap tabular-nums">{chart.show(chart.value(model))}</span>
                </span>
                <span className={cn("block h-2.5 rounded-r-sm", chart.full ? "bg-dim/15" : null)}>
                  <span
                    className="block h-full min-w-0.5 rounded-r-sm bg-dim transition-colors duration-(--motion-1) group-hover/bar:bg-foreground group-focus-visible/bar:bg-foreground motion-reduce:transition-none"
                    style={{ width: `${(100 * chart.value(model)) / full}%` }}
                  />
                </span>
              </li>
            </TooltipTrigger>
            <TooltipContent side="bottom" align="start" className="flex flex-col gap-1 tabular-nums">
              <span className="text-muted-foreground">{model.model}</span>
              {chart.lines(model).map(([figure, words]) => (
                <span key={words} className="flex items-baseline gap-2">
                  <b className="font-medium whitespace-nowrap text-popover-foreground">{figure}</b>
                  <span className="text-muted-foreground">{words}</span>
                </span>
              ))}
            </TooltipContent>
          </Tooltip>
        ))}
      </ul>
    </section>
  );
}

/** A table of figures: words to the left, numbers to the right. */
function Figures<Row>({ rows, columns, id }: { rows: Row[]; columns: Column<Row>[]; id: (row: Row) => string }) {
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
          <TableRow key={id(row)}>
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
