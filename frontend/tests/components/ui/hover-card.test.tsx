// A hover card shows its content when open, drawn beside its trigger.
import { beforeEach, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";

beforeEach(() => {
  if (globalThis.ResizeObserver === undefined) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

test("an open hover card shows its content", () => {
  render(
    <HoverCard defaultOpen>
      <HoverCardTrigger href="/users/amit">Amit</HoverCardTrigger>
      <HoverCardContent>Signed in today</HoverCardContent>
    </HoverCard>,
  );
  expect(screen.getByRole("link", { name: "Amit" })).toBeTruthy();
  expect(screen.getByText("Signed in today").getAttribute("data-slot")).toBe("hover-card-content");
});
