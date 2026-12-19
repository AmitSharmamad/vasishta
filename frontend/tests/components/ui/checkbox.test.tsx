// A checkbox turns on with a click and reports the change.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { Checkbox } from "@/components/ui/checkbox";

test("a click checks the box and says so", () => {
  const changes: Array<boolean | "indeterminate"> = [];
  render(<Checkbox aria-label="Agree" onCheckedChange={(checked) => changes.push(checked)} />);
  const box = screen.getByRole("checkbox", { name: "Agree" });
  fireEvent.click(box);
  expect(changes).toEqual([true]);
  expect(box.getAttribute("aria-checked")).toBe("true");
});
