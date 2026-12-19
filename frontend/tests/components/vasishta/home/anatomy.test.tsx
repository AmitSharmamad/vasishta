// The anatomy shows the stack first, and the rings under their tab.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { Anatomy } from "@/components/vasishta/home/anatomy";

test("the stack shows first, with its layers", () => {
  render(<Anatomy />);
  expect(screen.getByRole("tab", { name: "Stack" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("heading", { name: "Kernel" })).toBeDefined();
  expect(screen.getByRole("heading", { name: "Hardware" })).toBeDefined();
});

test("the Rings tab draws the same layers as rings", () => {
  render(<Anatomy />);
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Rings" }), { button: 0 });
  expect(screen.getByRole("tab", { name: "Rings" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("img", { name: /Concentric rings/ })).toBeDefined();
});
