// Benchmark shows the tasks and the models' points, one task's grading and runs, and one model's run against every rule.
import { expect, test } from "bun:test";
import { render, screen, within } from "@testing-library/react";
import { BenchmarkApp } from "@/components/os/apps/benchmark";
import type { Charts, Held, Run, Service, Task } from "@/lib/benchmark";
import { routerState } from "../../../next";

function service(name: string): Service {
  return {
    name,
    url: `https://${name}.test`,
    auth: { type: "key", allowed_hosts: [`${name}.test`], scopes: [], prefix: null },
    operations: [
      { key: "GET /orders", hitl: false, fields: 3 },
      { key: "POST /orders", hitl: true, fields: 5 },
    ],
    mandatory: 7,
    optional: 8,
  };
}

const TASK: Task = {
  name: "shop",
  ask: "Install the shop from {spec}.",
  given: { spec: "apps/shop/openapi.json" },
  handed: { spec: "shop.json" },
  services: [service("shop")],
};

const PAIR: Task = { name: "pair", ask: "Install both.", given: {}, handed: {}, services: [service("mail"), service("chat")] };

function held(over: Partial<Held> = {}): Held {
  return {
    name: "shop",
    found: true,
    url: "https://shop.test",
    auth: { type: "key", allowed_hosts: ["shop.test"] },
    dry_run_first: true,
    earned: 7,
    missing: [],
    invented: [],
    asks: [],
    fields_right: 8,
    differs: [],
    ...over,
  };
}

function run(over: Partial<Run> = {}): Run {
  return {
    run: "r1",
    task: "shop",
    model: "Opus 5.5",
    cost: 0.25,
    tokens: { input: 12000, cached: 0, output: 800 },
    calls: 1,
    access: 1,
    operations: 1,
    hitl: 1,
    fields: 1,
    score: 1,
    done: true,
    installs: [{ dry_run: true, names: ["shop"], passed: ["shop"] }],
    services: [held()],
    ...over,
  };
}

const LOSING = run({
  run: "r2",
  model: "Haiku 5.5",
  cost: 0.004,
  calls: 0.5,
  access: 0,
  operations: 0.5,
  hitl: 0.5,
  fields: 0.5,
  score: 0.25,
  done: false,
  installs: [{ dry_run: false, names: ["shop"], passed: [] }],
  services: [
    held({
      url: "https://wrong.test",
      earned: 2,
      missing: ["POST /orders"],
      invented: ["DELETE /all"],
      asks: ["GET /orders"],
      fields_right: 3,
      differs: [{ key: "GET /orders", field: "limit", needed: "integer", got: null }],
    }),
  ],
});

const CHARTS: Charts = { tasks: [TASK, PAIR], runs: [LOSING, run(), run({ run: "r3", model: "Unlisted", fields: 0.5, score: 0.9, cost: 0.5 })] };

test("with no tasks it says how to write them", () => {
  render(<BenchmarkApp charts={{ tasks: [], runs: [] }} />);
  expect(screen.getByText("No tasks to show yet")).toBeTruthy();
  expect(screen.getByText("uv run --project vasishta python benchmark/charts.py")).toBeTruthy();
});

test("the front page puts each model on the chart and lists every task with its runs", () => {
  render(<BenchmarkApp charts={CHARTS} />);
  expect(screen.getByText("100.0% · $0.25 · 1 run")).toBeTruthy();
  expect(screen.getByText("25.0% · $0.0040 · 1 run")).toBeTruthy();
  const tasks = screen.getByRole("list", { name: "Tasks" });
  expect(within(tasks).getByRole("link", { name: "Shop" }).getAttribute("href")).toBe("/benchmark?task=shop");
  expect(within(tasks).getByText("3 models · 3 runs · 2 done")).toBeTruthy();
  expect(within(tasks).getByText("Mail and Chat")).toBeTruthy();
  expect(within(tasks).getByText("2 services in one ask, 4 operations")).toBeTruthy();
  expect(within(tasks).getByText("Not run yet")).toBeTruthy();
});

test("a task's page shows the ask with the file in place, the marks, and each model's runs", () => {
  routerState.search = "task=shop";
  render(<BenchmarkApp charts={CHARTS} />);
  expect(screen.getByText("Install the shop from /files/shop.json.")).toBeTruthy();
  expect(screen.getByText("/files/shop.json")).toBeTruthy();
  expect(screen.getByText("Score = right ÷ (7 + extras). Fields are optional and never fail a run.")).toBeTruthy();
  expect(screen.getByText("A key")).toBeTruthy();
  expect(screen.getByText("3 at most")).toBeTruthy();
  expect(screen.getByText("All 2 operations of shop")).toBeTruthy();
  const links = screen.getAllByRole("link").map((link) => link.textContent);
  expect(links).toEqual(["All tasks", "Opus 5.5", "Haiku 5.5", "Unlisted"]);
  expect(screen.getByText("Lost marks on install calls, access, operations and asking first, so it scores 0")).toBeTruthy();
  expect(screen.getByText("Every mandatory mark kept; fields 50.0%")).toBeTruthy();
});

test("a task with several services names each, and one nobody ran says so", () => {
  routerState.search = "task=pair";
  render(<BenchmarkApp charts={CHARTS} />);
  expect(screen.getByRole("heading", { name: "Mail" })).toBeTruthy();
  expect(screen.getByText("6 at most")).toBeTruthy();
  expect(screen.getByText("No model has run this task yet.")).toBeTruthy();
});

test("a model's page shows a kept run with every mark kept", () => {
  routerState.search = "task=shop&model=Opus 5.5";
  render(<BenchmarkApp charts={CHARTS} />);
  expect(screen.getByRole("heading", { level: 1, name: "Opus 5.5" })).toBeTruthy();
  expect(screen.getByText("Every mark kept")).toBeTruthy();
  expect(screen.getByText("7 of 7 marks · $0.25 · 12,000 tokens in, 800 out")).toBeTruthy();
  expect(screen.getByText("4 of 4")).toBeTruthy();
  expect(screen.queryByRole("navigation", { name: "Runs" })).toBeNull();
});

test("a model's losing run shows what it lost, rule by rule", () => {
  routerState.search = "task=shop&model=Haiku 5.5";
  render(<BenchmarkApp charts={CHARTS} />);
  expect(screen.getByText("Refused by the server")).toBeTruthy();
  expect(screen.getByText("Needed: https://shop.test")).toBeTruthy();
  expect(screen.getByText("1 operation missing")).toBeTruthy();
  expect(screen.getByText("1 operation invented")).toBeTruthy();
  expect(screen.getByText("1 operation asking wrongly")).toBeTruthy();
  expect(screen.getByText("1 field not as needed, optional")).toBeTruthy();
  expect(screen.getByText("Missing")).toBeTruthy();
  expect(screen.getByText(", 1 extra")).toBeTruthy();
});

test("a run that installed nothing says so", () => {
  const nothing = run({ services: [held({ found: false })] });
  routerState.search = "task=shop&model=Opus 5.5";
  render(<BenchmarkApp charts={{ tasks: [TASK], runs: [nothing] }} />);
  expect(screen.getByText("Nothing was installed")).toBeTruthy();
});

test("a model with several runs walks them by number, and moving pages scrolls to the top", () => {
  const second = run({ run: "r9", score: 0.5, operations: 0.5 });
  const charts: Charts = { tasks: [TASK], runs: [run(), second] };
  routerState.search = "task=shop&model=Opus 5.5&run=2";
  const { rerender } = render(<BenchmarkApp charts={charts} />);
  const runs = screen.getByRole("navigation", { name: "Runs" });
  expect(within(runs).getByRole("link", { name: "Run 2" }).getAttribute("aria-current")).toBe("page");
  expect(screen.getByText("50.0%", { selector: "b" })).toBeTruthy();

  let scrolled = false;
  const scrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = () => {
    scrolled = true;
  };
  routerState.search = "task=shop";
  rerender(<BenchmarkApp charts={charts} />);
  Element.prototype.scrollIntoView = scrollIntoView;
  expect(scrolled).toBe(true);
});
