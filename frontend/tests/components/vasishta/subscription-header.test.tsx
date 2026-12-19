// A webhook's page header says what fires it and offers Stop, or only its label when the row could not be read.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { SubscriptionHeader, firesIt } from "@/components/vasishta/subscription-header";
import type { WebhookRow } from "@/lib/agent";

function hook(kind: string): WebhookRow {
  return { id: "w1", service_id: "s1", user_id: "u1", label: "Pushes", state: "live", config: { outcome: { kind } }, created_at: "" };
}

test("the line names the service and what an event does", () => {
  expect(firesIt(hook("notify"), "github")).toBe("github · notifies you");
  expect(firesIt(hook("action"), null)).toBe("runs code");
  expect(firesIt(hook("agent"), null)).toBe("asks the agent");
  expect(firesIt(hook("timer"), null)).toBe("starts a timer");
});

test("with its row the header says what fires it and offers Stop", () => {
  render(<SubscriptionHeader label="Pushes" hook={hook("notify")} service="github" />);
  expect(screen.getByRole("heading", { name: "Pushes" })).toBeDefined();
  expect(screen.getByText("github · notifies you")).toBeDefined();
  expect(screen.getByRole("button", { name: "Stop Pushes" })).toBeDefined();
  expect(screen.getByRole("link", { name: /Webhooks/ }).getAttribute("href")).toBe("/webhooks");
});

test("without its row the header carries the label and a given line alone", () => {
  render(<SubscriptionHeader label="Pushes" hook={null} service={null} description="Couldn’t read it" />);
  expect(screen.getByText("Couldn’t read it")).toBeDefined();
  expect(screen.queryByRole("button", { name: "Stop Pushes" })).toBeNull();
});
