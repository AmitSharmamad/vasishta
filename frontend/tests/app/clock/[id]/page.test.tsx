// One timer's page: its line, its runs newest first, and what each told the user.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { answer, json } from "../../../fetch";
import { resolved } from "../../server";
import TimerPage from "@/app/clock/[id]/page";

const TIMER = { id: "t1", user_id: "u", label: "Backup", state: "live", config: { cron: "0 * * * *", outcome: { kind: "notify" } }, created_at: "", similarity: null };

function run(id: string) {
  return { id, webhook_id: null, timer_id: "t1", type: "fire", payload: {}, dedupe_key: id, state: "done", error: null, received_at: "2026-12-01T00:00:00Z" };
}

async function page(id = "t1") {
  render(await resolved(<TimerPage params={Promise.resolve({ id })} />));
}

test("a timer shows its runs and their count", async () => {
  answer("/timers/t1/events", json([run("e1"), run("e2")]));
  answer("/timers", json([TIMER]));
  answer("/notifications/all", json([{ id: "n", event_id: "e1", message: "Backed up", read_at: null, received_at: "", timer_id: "t1", chat: null }]));
  await page();
  expect(screen.getByRole("heading", { name: "Backup" })).toBeTruthy();
  expect(screen.getByText(/2 runs/)).toBeTruthy();
});

test("a timer with no runs says so, and runs that cannot be read show the error", async () => {
  answer("/timers/t1/events", json([]));
  answer("/timers", json([TIMER]));
  answer("/notifications/all", json([]));
  await page();
  expect(screen.getByText("No runs yet")).toBeTruthy();
  answer("/timers/t1/events", json({ detail: "busy" }, 503));
  await page();
  expect(screen.getByText("Couldn’t load the runs.")).toBeTruthy();
});

test("an unknown timer says it does not exist", async () => {
  answer("/timers/t9/events", json([]));
  answer("/timers", json([TIMER]));
  answer("/notifications/all", json([]));
  await page("t9");
  expect(screen.getByText("This timer doesn’t exist")).toBeTruthy();
});

test("a server that does not answer shows the error", async () => {
  await page();
  expect(screen.getByText("Couldn’t load this timer.")).toBeTruthy();
});
