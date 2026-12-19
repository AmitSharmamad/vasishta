// The family glyphs: a base drawing with a mark cut into its corner, hidden from screen readers.
import { expect, test } from "bun:test";
import { render } from "@testing-library/react";
import { Install, Remember } from "@/components/glyphs";

test("a marked glyph masks its corner out of the base and draws the mark there", () => {
  const { container } = render(<Install className="size-4" strokeWidth={1.5} />);
  const svg = container.querySelector("svg")!;
  expect(svg.getAttribute("aria-hidden")).toBe("true");
  const mask = svg.querySelector("mask")!;
  expect(mask.querySelector("circle")?.getAttribute("r")).toBe("6.5");
  expect(svg.querySelector("g")?.getAttribute("mask")).toBe(`url(#${mask.id})`);
  expect(svg.querySelector(":scope > path")?.getAttribute("d")).toBe("M18 14.75v6.5M14.75 18h6.5");
});

test("each marked glyph cuts its own mask", () => {
  const { container } = render(
    <>
      <Install />
      <Remember />
    </>,
  );
  const ids = [...container.querySelectorAll("mask")].map((mask) => mask.id);
  expect(new Set(ids).size).toBe(2);
});
