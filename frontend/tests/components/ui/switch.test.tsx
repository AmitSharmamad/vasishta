// A switch flips with a click, at its default or small size.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { Switch } from "@/components/ui/switch";

test("a click turns the switch on", () => {
  const changes: boolean[] = [];
  render(<Switch aria-label="Sounds" onCheckedChange={(checked) => changes.push(checked)} />);
  const toggle = screen.getByRole("switch", { name: "Sounds" });
  expect(toggle.getAttribute("data-size")).toBe("default");
  fireEvent.click(toggle);
  expect(changes).toEqual([true]);
});

test("a small switch says its size", () => {
  render(<Switch aria-label="Compact" size="sm" />);
  expect(screen.getByRole("switch", { name: "Compact" }).getAttribute("data-size")).toBe("sm");
});
