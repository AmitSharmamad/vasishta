// The hero's rings are a picture: four turning rings, each carrying its calls, hidden from a screen reader.
import { expect, test } from "bun:test";
import { render } from "@testing-library/react";
import { Field } from "@/components/vasishta/home/field";

test("four rings turn, each the other way from the last, around a core", () => {
  const { container } = render(<Field className="field" />);
  const svg = container.querySelector("svg");
  expect(svg?.getAttribute("aria-hidden")).toBe("true");
  expect(svg?.getAttribute("class")).toBe("field");
  const rings = container.querySelectorAll("g.field-ring");
  expect(rings.length).toBe(4);
  expect((rings[0] as SVGElement).style.animationDirection).toBe("normal");
  expect((rings[1] as SVGElement).style.animationDirection).toBe("reverse");
  expect(container.querySelectorAll("g.field-ring circle").length).toBe(4 + 6);
  expect(container.querySelector(".field-core")).not.toBeNull();
});
