// Where the Benchmark app's rows come from, in one place: charts.json in
// benchmark/ beside the frontend, which `benchmark/charts.py` writes from the
// kept runs: every grader's name, and one row a run with each grader's count,
// its tokens and its cost at list price; and tasks.jsonl beside it, read for
// every task's name, kind and level, run or not.
// The Benchmark window reads only what this module exports.
import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** What one grader counted in a run; its score is right / (golden + extra). */
export type Count = { right: number; golden: number; extra: number };

/** One kept run, as charts.py writes it. */
export type Run = {
  run: string;
  task: string;
  service: string;
  model: string;
  calls: number;
  seconds: number;
  input: number;
  cached: number;
  output: number;
  tokens: number;
  cost: number;
  /** Each grader's count, by its name; one with nothing to grade in the run is left out. */
  counts: Record<string, Count>;
  price_in: number;
  price_cached: number;
  price_out: number;
};

/** benchmark/charts.json, where charts.py writes; the frontend runs from its own folder beside benchmark/. */
const CHARTS = join(process.cwd(), "..", "benchmark", "charts.json");

/** benchmark/tasks.jsonl, one task a line. */
const TASKS = join(process.cwd(), "..", "benchmark", "tasks.jsonl");

/** A task as the app needs it: its name, its kind (`concern`) and its level, 1 to 3. */
export type Task = { id: string; level: number; concern: string };

/** What charts.py writes, the graders by name in the benchmark's own order and every kept run, and every task. */
export type Charts = { graders: string[]; runs: Run[]; tasks: Task[] };

/** Every task, in the file's order; none when the file is not there. */
async function tasks(): Promise<Task[]> {
  try {
    const lines = (await readFile(TASKS, "utf8")).split("\n").filter(Boolean);
    return lines.map((line) => {
      const { id, level, concern } = JSON.parse(line) as Task;
      return { id, level, concern };
    });
  } catch {
    return [];
  }
}

/** The graders, the kept runs and the tasks; none of the first two when charts.py has not been run. */
export async function charts(): Promise<Charts> {
  const all = await tasks();
  try {
    return { ...(JSON.parse(await readFile(CHARTS, "utf8")) as Omit<Charts, "tasks">), tasks: all };
  } catch {
    return { graders: [], runs: [], tasks: all };
  }
}
