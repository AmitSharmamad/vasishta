// A dot takes its tone's colour, and only a success dot breathes when asked.
import { expect, test } from "bun:test";
import { render } from "@testing-library/react";
import { StatusDot } from "@/components/app/status-dot";

function dotOf(element: React.ReactElement) {
  const { container } = render(element);
  return container.firstElementChild as HTMLElement;
}

test("a success dot asked to breathe breathes", () => {
  const dot = dotOf(<StatusDot tone="success" pulse />);
  expect(dot.className).toContain("bg-success");
  expect(dot.className).toContain("pulse-live");
});

test("a danger dot holds still even when asked to breathe", () => {
  const dot = dotOf(<StatusDot tone="danger" pulse />);
  expect(dot.className).toContain("bg-danger");
  expect(dot.className).not.toContain("pulse-live");
});
