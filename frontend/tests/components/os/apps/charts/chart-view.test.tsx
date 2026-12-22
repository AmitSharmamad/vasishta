// A chart file is chart.js's own configuration: a good one is drawn on a canvas, anything else says what is wrong.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { ChartView } from "@/components/os/apps/charts/chart-view";
import { answer, json } from "../../../../fetch";
import { standInCanvas, type Canvases } from "../../../../stand-ins/canvas";

let canvases: Canvases;

beforeEach(() => {
  canvases = standInCanvas();
});

afterEach(() => {
  canvases.restore();
});

const ADDRESS = "/api/agent/files/sales.json";

test("a bar chart's configuration is drawn on a canvas named for the file", async () => {
  answer(ADDRESS, json({ type: "bar", data: { labels: ["Mon", "Tue"], datasets: [{ label: "Sales", data: [3, 5] }] } }));
  render(<ChartView url={ADDRESS} title="sales.json" />);
  const canvas = await screen.findByRole("img", { name: "sales.json" });
  expect(canvas.tagName).toBe("CANVAS");
  expect(canvases.calls.length).toBeGreaterThan(0);
});

test("while the file is read it says so", () => {
  answer(ADDRESS, () => new Promise<Response>(() => {}));
  render(<ChartView url={ADDRESS} title="sales.json" />);
  expect(screen.getByText("Loading chart…")).toBeTruthy();
});

test("a file without a type and data is not a chart", async () => {
  answer(ADDRESS, json({ labels: [] }));
  render(<ChartView url={ADDRESS} title="sales.json" />);
  await screen.findByText("This file is not a chart: it needs chart.js's type and data.");
});

test("a list or a number is not a chart either", async () => {
  answer(ADDRESS, json(5));
  render(<ChartView url={ADDRESS} title="sales.json" />);
  await screen.findByText("This file is not a chart: it needs chart.js's type and data.");
});

test("a type chart.js does not draw is named", async () => {
  answer(ADDRESS, json({ type: "sankey", data: {} }));
  render(<ChartView url={ADDRESS} title="sales.json" />);
  await screen.findByText('chart.js has no chart of type "sankey".');
});

test("a file that does not load says to download it", async () => {
  render(<ChartView url={ADDRESS} title="sales.json" />);
  await screen.findByText("Could not load this chart. Download it instead.");
});

test("a chart chart.js cannot draw says so, and the window stays", async () => {
  answer(ADDRESS, json({ type: "line", data: { datasets: [{ data: [{ x: "2026-01-01", y: 1 }] }] }, options: { scales: { x: { type: "time" } } } }));
  render(<ChartView url={ADDRESS} title="sales.json" />);
  await screen.findByText("chart.js could not draw this chart.");
});
