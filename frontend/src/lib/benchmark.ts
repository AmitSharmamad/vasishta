// Where the Benchmark app's rows come from, in one place: charts.json in
// benchmark/ beside the frontend, which `benchmark/charts.py` writes from the
// kept runs: every grader's name, and one row a run with each grader's count,
// its tokens and its cost at list price.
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

/** What charts.py writes: the graders by name, in the benchmark's own order, and every kept run. */
export type Charts = { graders: string[]; runs: Run[] };

/** The graders and the kept runs; none of either when charts.py has not been run. */
export async function charts(): Promise<Charts> {
  try {
    return JSON.parse(await readFile(CHARTS, "utf8")) as Charts;
  } catch {
    return { graders: [], runs: [] };
  }
}
