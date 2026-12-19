// An event row says its type, its action and what the user was told, and opens on what arrived.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { EventFold } from "@/components/vasishta/event-fold";
import type { EventRow } from "@/lib/agent";

function event(given: Partial<EventRow> = {}): EventRow {
  return {
    id: "e1",
    webhook_id: "w1",
    timer_id: null,
    type: "issues",
    payload: { action: "labeled", number: 7 },
    dedupe_key: "k",
    state: "done",
    error: null,
    received_at: "2026-10-21T10:00:00Z",
    ...given,
  };
}

test("the row names the type with its action, what the user was told, and its state", () => {
  render(<ul><EventFold row={event()} told="notified you" /></ul>);
  expect(screen.getByText("· labeled")).toBeDefined();
  expect(screen.getByText("· notified you")).toBeDefined();
  expect(screen.getByText("done")).toBeDefined();
  expect(screen.getByText(/"number": 7/)).toBeDefined();
});

test("a payload with no action leaves it out, and a failure shows its error", () => {
  const { container } = render(<ul><EventFold row={event({ payload: { ok: true }, state: "failed", error: "the agent refused" })} told={null} open /></ul>);
  expect(screen.queryByText(/· /)).toBeNull();
  expect(screen.getByText("the agent refused")).toBeDefined();
  expect(container.querySelector("details")?.open).toBe(true);
});
