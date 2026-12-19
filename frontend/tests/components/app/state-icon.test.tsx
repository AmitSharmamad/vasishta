// A state in a list column is an icon with its word in a tooltip, unless it needs the user, when it is the word itself.
import { beforeEach, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { ColumnIcon, StateIcon } from "@/components/app/state-icon";
import { TooltipProvider } from "@/components/ui/tooltip";

beforeEach(() => {
  if (globalThis.ResizeObserver === undefined) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

test("an ordinary state is a named icon whose word shows on focus", async () => {
  render(
    <TooltipProvider>
      <StateIcon state="running" />
    </TooltipProvider>,
  );
  const icon = screen.getByRole("img", { name: "Running" });
  expect(icon.className).toContain("text-info");
  fireEvent.focus(icon);
  expect((await screen.findByRole("tooltip")).textContent).toBe("Running");
});

test("a failed state is said in words, tinted red", () => {
  render(<StateIcon state="failed" />);
  const word = screen.getByText("Failed, check it");
  expect(word.className).toContain("text-danger");
  expect(word.className).toContain("bg-danger/10");
  expect(screen.queryByRole("img")).toBeNull();
});

test("a state that waits on someone is said in words, tinted orange", () => {
  render(<StateIcon state="stale" />);
  expect(screen.getByText("Stale").className).toContain("bg-warning/10");
});

test("a column icon holds what it is given and is reached by keyboard", () => {
  render(
    <TooltipProvider>
      <ColumnIcon label="Sends a message">
        <svg />
      </ColumnIcon>
    </TooltipProvider>,
  );
  expect(screen.getByRole("img", { name: "Sends a message" }).getAttribute("tabindex")).toBe("0");
});
