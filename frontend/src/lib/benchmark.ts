// Where the Benchmark app's rows come from, in one place: charts.json in
// benchmark/ beside the frontend, which `benchmark/charts.py` writes: every
// install task with the marks of each thing graded, and one row a kept run
// with its counts, its cost at list price and how it did on each rule.
// The Benchmark window reads only what this module exports.
import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** What one grader counted in a run; its score is right / (golden + extra). */
export type Count = { right: number; golden: number; extra: number };

/** One install call of a run; a dry run that did not pass has the server's reason. */
export type Call = { dry_run: boolean; passed: boolean; message: string | null };

/** One rule of the grader held against a run: what it needed, what the run had, and its marks. */
export type Check = Count & { name: string; needed: unknown; got: unknown };

/** One operation whose fields are not all as needed; a field is null on the side that does not have it. */
export type Differs = { key: string; marks: number; extra: number; fields: { at: string[]; needed: string | null; got: string | null }[] };

/** One correct service held against the one a run installed; `found` is false when there is none the server can read. */
export type Held = {
  name: string;
  found: boolean;
  config: Check[];
  security: Check[];
  operations: Check[];
  missing: string[];
  /** The operations the correct service does not have. */
  stray: string[];
  differs: Differs[];
};

/** One kept run, as the app needs it. */
export type Run = {
  run: string;
  task: string;
  model: string;
  seconds: number;
  cost: number;
  /** Each grader's count, by its name; one with nothing to grade in the run is left out. */
  counts: Record<string, Count>;
  installs: Call[];
  /** The rules on how the install tool was used, then each correct service's own. */
  usage: Check[];
  services: Held[];
};

/** One operation of the correct service: whether it asks the user first, and its marks. */
export type Operation = { key: string; hitl: boolean; marks: number };

/** One part of an operation's call, or one field of a part; a part that holds fields has no value of its own. */
export type Part = { part: string; field: string | null; value: unknown; marks: number };

/** One correct service of a task; `parts` is its `example` operation, part by part. */
export type Service = {
  name: string;
  url: string;
  auth: Record<string, unknown>;
  auth_marks: number;
  operations: Operation[];
  example: Operation;
  parts: Part[];
};

/** One install task: what the agent is told, and what is graded; no services when nothing should be installed. */
export type Task = { id: string; ask: string; given: string | null; address: string | null; golden: number; services: Service[] };

/** benchmark/charts.json, where charts.py writes; the frontend runs from its own folder beside benchmark/. */
const CHARTS = join(process.cwd(), "..", "benchmark", "charts.json");

/** What the app reads of charts.json. */
export type Charts = { runs: Run[]; tasks: Task[] };

/** The install tasks and the kept runs; none of either when charts.py has not been run. */
export async function charts(): Promise<Charts> {
  try {
    return JSON.parse(await readFile(CHARTS, "utf8")) as Charts;
  } catch {
    return { runs: [], tasks: [] };
  }
}
