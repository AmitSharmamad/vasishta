// A state shows a dot in the tone its word has, and the word beside it.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { State, toneOf } from "@/components/app/state";

test("a state word picks its own tone and is shown as itself", () => {
  render(<State state="failed" />);
  const word = screen.getByText("failed");
  expect(word.querySelector("[aria-hidden]")?.className).toContain("bg-danger");
});

test("a label replaces the word, and a tone colours a word the table does not know", () => {
  render(<State state="mystery" label="Unknown thing" tone="info" />);
  const word = screen.getByText("Unknown thing");
  expect(word.querySelector("[aria-hidden]")?.className).toContain("bg-info");
});

test("the tone table is passed on as it is", () => {
  expect(toneOf("live")).toBe("success");
});
