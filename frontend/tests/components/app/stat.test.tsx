// A stat tile shows a number with its name, and a note only when given one.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Stat } from "@/components/app/stat";

test("a stat shows its label, its value and its note", () => {
  render(<Stat label="Runs" value={12} note="this week" />);
  expect(screen.getByText("Runs")).toBeTruthy();
  expect(screen.getByText("12")).toBeTruthy();
  expect(screen.getByText("this week")).toBeTruthy();
});

test("a stat without a note draws no note line", () => {
  const { container } = render(<Stat label="Runs" value={12} />);
  expect(container.querySelectorAll("p").length).toBe(2);
});
