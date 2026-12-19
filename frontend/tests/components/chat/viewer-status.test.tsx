// A file view's two waiting states: loading, said politely, and could-not, announced as an alert.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Failed, Loading } from "@/components/chat/viewer-status";

test("loading says its word in a polite live line", () => {
  render(<Loading label="Loading sheet…" />);
  expect(screen.getByText("Loading sheet…").getAttribute("aria-live")).toBe("polite");
});

test("a failure is an alert with its line", () => {
  render(<Failed label="Could not read this file." />);
  expect(screen.getByRole("alert").textContent).toBe("Could not read this file.");
});
