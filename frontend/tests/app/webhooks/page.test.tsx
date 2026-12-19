// The webhooks page: every webhook, named with its service, filtered by words in the address.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { answer, json } from "../../fetch";
import { resolved } from "../server";
import { TooltipProvider } from "@/components/ui/tooltip";
import WebhooksPage from "@/app/webhooks/page";

function hook(id: string, label: string) {
  return { id, service_id: "s1", user_id: "u", label, state: "live", config: { outcome: { kind: "notify" } }, created_at: "" };
}

async function page(search: Record<string, string> = {}) {
  render(<TooltipProvider>{await resolved(<WebhooksPage searchParams={Promise.resolve(search)} />)}</TooltipProvider>);
}

test("the webhooks show, filtered by their service's name", async () => {
  answer("/webhooks", json([hook("1", "Pushes"), hook("2", "Issues")]));
  answer("/services", json({ services: [{ id: "s1", name: "github" }] }));
  await page({ q: "github pushes" });
  expect(screen.getAllByText("Pushes").length).toBeGreaterThan(0);
  expect(screen.queryByText("Issues")).toBeNull();
});

test("a filter that matches nothing offers to clear it, and none asks for one", async () => {
  answer("/webhooks", json([hook("1", "Pushes")]));
  answer("/services", json({ services: [] }));
  await page({ q: "zebra" });
  expect(screen.getByText("No webhooks match “zebra”")).toBeTruthy();
  answer("/webhooks", json([]));
  await page();
  expect(screen.getByText("Ask the agent to listen for an event.")).toBeTruthy();
});

test("a server that does not answer shows the error", async () => {
  await page();
  expect(screen.getByText("Couldn’t load your webhooks.")).toBeTruthy();
});
