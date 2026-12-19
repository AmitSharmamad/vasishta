// The tool pages' building blocks: a titled panel, rows of name and value fields, a quiet hint.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Hint, Pairs, Panel } from "@/components/tools/parts";

test("a panel with a title and an aside shows both above its body", () => {
  render(
    <Panel title="Files" aside={<button type="button">Clear</button>}>
      body text
    </Panel>,
  );
  expect(screen.getByRole("heading", { name: "Files" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Clear" })).toBeTruthy();
  expect(screen.getByText("body text")).toBeTruthy();
});

test("a panel with no title has no heading", () => {
  render(<Panel>only the body</Panel>);
  expect(screen.queryByRole("heading")).toBeNull();
  expect(screen.getByText("only the body")).toBeTruthy();
});

test("pairs draw one name and value field per row, and a way to add one more", () => {
  render(<Pairs noun="header" keyLabel="Header" rows={2} keyHolder="Accept" valueHolder="application/json" />);
  expect(screen.getByRole("textbox", { name: "Header 1" }).getAttribute("placeholder")).toBe("Accept");
  expect(screen.getByRole("textbox", { name: "Value 2" }).getAttribute("placeholder")).toBe("application/json");
  expect(screen.getAllByRole("button", { name: "Remove this header" })).toHaveLength(2);
  expect(screen.getByRole("button", { name: "Add header" })).toBeTruthy();
});

test("pairs default to one row labelled Name and Value", () => {
  render(<Pairs noun="query parameter" />);
  expect(screen.getByRole("textbox", { name: "Name 1" })).toBeTruthy();
  expect(screen.getByRole("textbox", { name: "Value 1" })).toBeTruthy();
  expect(screen.queryByRole("textbox", { name: "Name 2" })).toBeNull();
});

test("a hint is a quiet line of text", () => {
  render(<Hint>Use lowercase letters.</Hint>);
  expect(screen.getByText("Use lowercase letters.").tagName).toBe("P");
});
