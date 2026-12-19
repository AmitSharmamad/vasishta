// The small label is a paragraph with the label look and any props it is given.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Eyebrow } from "@/components/app/eyebrow";

test("an eyebrow shows its words and keeps its own props", () => {
  render(<Eyebrow id="group" className="extra">Settings</Eyebrow>);
  const label = screen.getByText("Settings");
  expect(label.tagName).toBe("P");
  expect(label.id).toBe("group");
  expect(label.className).toContain("label-sm");
  expect(label.className).toContain("extra");
});
