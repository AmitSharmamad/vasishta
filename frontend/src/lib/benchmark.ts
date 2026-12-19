// Where the Benchmark app's rows come from, in one place: charts.json in
// benchmark/ beside the frontend, which `benchmark/charts.py` writes with the
// install grader's own code: every task with its services, and one row a kept run.
// The Benchmark window reads only what this module exports.
import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** One operation of a right service: whether it asks the user first, and how many fields it takes. */
export type Operation = { key: string; hitl: boolean; fields: number };

/** One right service of a task, and its marks: mandatory (the score) and optional (the fields). */
export type Service = {
  name: string;
  url: string;
  auth: Record<string, unknown>;
  operations: Operation[];
  mandatory: number;
  optional: number;
};

/** One install task: what the agent is told, the files it is handed by their place in the ask, each one's name as the agent finds it, and the services it must set up. */
export type Task = { name: string; ask: string; given: Record<string, string>; handed: Record<string, string>; services: Service[] };

/** One install call of a run: dry or real, the services it named, and those that passed. */
export type Call = { dry_run: boolean; names: string[]; passed: string[] };

/** One field the run wrote other than needed; `got` is null where it has none. */
export type Differs = { key: string; field: string; needed: string; got: string | null };

/** One right service held against the one the run installed. */
export type Held = {
  name: string;
  found: boolean;
  url: string;
  auth: Record<string, unknown>;
  dry_run_first: boolean;
  earned: number;
  missing: string[];
  invented: string[];
  asks: string[];
  fields_right: number;
  differs: Differs[];
};

/** One kept run, as the app needs it: each part's share, the score, and what it did. */
export type Run = {
  run: string;
  task: string;
  model: string;
  cost: number;
  tokens: { input: number; cached: number; output: number };
  calls: number;
  access: number;
  operations: number;
  hitl: number;
  fields: number;
  score: number;
  done: boolean;
  installs: Call[];
  services: Held[];
};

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
