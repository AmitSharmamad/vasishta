// The bar chart: one bar per point, its value over it and its label under it, the largest in ink.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { BarGraph } from "@/components/chat/render/graphs";

test("each point is a bar with its value and label, the largest in ink", () => {
  render(<BarGraph title="Revenue" data={[{ label: "Jan", value: 2 }, { label: "Feb", value: 8 }]} />);
  expect(screen.getByText("Revenue")).toBeTruthy();
  expect(screen.getByText("Jan")).toBeTruthy();
  expect(screen.getByText("8")).toBeTruthy();
  const bars = document.querySelectorAll(".rounded-t-md");
  expect(bars[0]?.className).toContain("bg-dim");
  expect(bars[1]?.className).toContain("bg-foreground");
  expect((bars[0] as HTMLElement).style.height).toBe("25%");
});

test("a chart with no title draws only the bars", () => {
  const { container } = render(<BarGraph data={[]} />);
  expect(container.textContent).toBe("");
});
