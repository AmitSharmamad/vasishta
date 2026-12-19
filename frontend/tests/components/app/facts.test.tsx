// Facts stack on a card; a facts row lays the same pairs out on one line.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Facts, FactsRow } from "@/components/app/facts";

test("facts show each label with its value on one card", () => {
  render(<Facts items={[["World", "ready"], ["Port", "5436"]]} />);
  expect(screen.getByText("World").tagName).toBe("DT");
  expect(screen.getByText("5436").tagName).toBe("DD");
});

test("a facts row shows its pairs and sets a mono value in mono", () => {
  render(<FactsRow items={[["Services", 4], ["Key", "abc123", { mono: true }]]} />);
  expect(screen.getByText("Services")).toBeTruthy();
  expect(screen.getByText("4").className).not.toContain("font-mono");
  expect(screen.getByText("abc123").className).toContain("font-mono");
});
