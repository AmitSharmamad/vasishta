// One webhook's page: its line, the events it took newest first, and what each told the user.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { answer, json } from "../../../fetch";
import { resolved } from "../../server";
import SubscriptionPage from "@/app/webhooks/[id]/page";

const HOOK = { id: "w1", service_id: "s1", user_id: "u", label: "Pushes", state: "live", config: { outcome: { kind: "notify" } }, created_at: "" };

function event(id: string) {
  return { id, webhook_id: "w1", timer_id: null, type: "push", payload: {}, dedupe_key: id, state: "done", error: null, received_at: "2026-12-01T00:00:00Z" };
}

function known() {
  answer("/webhooks", json([HOOK]));
  answer("/services", json({ services: [{ id: "s1", name: "github" }] }));
  answer("/notifications/all", json([{ id: "n", event_id: "e1", message: "Pushed", read_at: null, received_at: "", timer_id: null, chat: null }]));
}

async function page(id = "w1") {
  render(await resolved(<SubscriptionPage params={Promise.resolve({ id })} />));
}

test("a webhook shows its events and their count", async () => {
  known();
  answer("/webhooks/w1/events", json([event("e1")]));
  await page();
  expect(screen.getByRole("heading", { name: "Pushes" })).toBeTruthy();
  expect(screen.getByText(/1 event/)).toBeTruthy();
});

test("no events says so, and events that cannot be read show the error", async () => {
  known();
  answer("/webhooks/w1/events", json([]));
  await page();
  expect(screen.getByText("No events yet")).toBeTruthy();
  answer("/webhooks/w1/events", json({ detail: "busy" }, 503));
  await page();
  expect(screen.getByText("Couldn’t load the events.")).toBeTruthy();
});

test("an unknown webhook says it does not exist", async () => {
  known();
  answer("/webhooks/w9/events", json([]));
  await page("w9");
  expect(screen.getByText("This webhook doesn’t exist")).toBeTruthy();
});

test("a server that does not answer shows the error", async () => {
  await page();
  expect(screen.getByText("Couldn’t load this webhook.")).toBeTruthy();
});
