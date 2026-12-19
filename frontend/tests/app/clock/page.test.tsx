// The clock page: every timer, sorted by name and filtered by words in the address.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { answer, json } from "../../fetch";
import { resolved } from "../server";
import { TooltipProvider } from "@/components/ui/tooltip";
import ClockPage from "@/app/clock/page";

function timer(id: string, label: string) {
  return { id, user_id: "u", label, state: "live", config: { cron: "0 * * * *", outcome: { kind: "notify" } }, created_at: "", similarity: null };
}

async function page(search: Record<string, string> = {}) {
  render(<TooltipProvider>{await resolved(<ClockPage searchParams={Promise.resolve(search)} />)}</TooltipProvider>);
}

test("the timers show, filtered by their words", async () => {
  answer("/timers", json([timer("1", "Water plants"), timer("2", "Backup")]));
  await page({ q: "water" });
  expect(screen.getAllByText("Water plants").length).toBeGreaterThan(0);
  expect(screen.queryByText("Backup")).toBeNull();
});

test("a filter that matches nothing offers to clear it, and no timers asks for one", async () => {
  answer("/timers", json([timer("1", "Backup")]));
  await page({ q: "zebra" });
  expect(screen.getByText("No timers match “zebra”")).toBeTruthy();
  answer("/timers", json([]));
  await page();
  expect(screen.getByText("Ask the agent to schedule something.")).toBeTruthy();
});

test("a server that does not answer shows the error", async () => {
  answer("/timers", () => {
    throw new Error("down");
  });
  await page();
  expect(screen.getByText("Couldn’t load your timers.")).toBeTruthy();
});
