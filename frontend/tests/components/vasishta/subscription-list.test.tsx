// The webhooks and timers lists show a page of rows each, with what a fire does, its state and its action.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Timers, Webhooks } from "@/components/vasishta/subscription-list";
import type { TimerRow, WebhookRow } from "@/lib/agent";

function hook(id: string, given: Partial<WebhookRow> = {}): WebhookRow {
  return {
    id,
    service_id: "s1",
    user_id: "u1",
    label: `Hook ${id}`,
    state: "live",
    config: { outcome: { kind: "notify" } },
    created_at: "2026-10-21T10:00:00Z",
    ...given,
  };
}

function timer(id: string, given: Partial<TimerRow> = {}): TimerRow {
  return {
    id,
    user_id: "u1",
    label: `Timer ${id}`,
    state: "live",
    config: { cron: "0 9 * * *", outcome: { kind: "agent" } },
    created_at: "2026-10-21T10:00:00Z",
    similarity: null,
    ...given,
  };
}

const pageHref = (page: number) => `/list?page=${page}`;

test("a webhook row links to its page and says what it does and how it stands", () => {
  render(
    <TooltipProvider>
      <Webhooks rows={[hook("w1"), hook("w2", { service_id: "nobody", state: "stopped", config: { outcome: { kind: "action" } } })]} names={new Map([["s1", "github"]])} pageHref={pageHref} />
    </TooltipProvider>,
  );
  expect(screen.getByRole("link", { name: /Hook w1/ }).getAttribute("href")).toBe("/webhooks/w1");
  expect(screen.getByText("github webhook ·")).toBeDefined();
  expect(screen.getByRole("img", { name: "Notifies you" })).toBeDefined();
  expect(screen.getByRole("img", { name: "Runs code" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Stop Hook w1" })).toBeDefined();
  expect(screen.queryByRole("button", { name: "Stop Hook w2" })).toBeNull();
  expect(screen.getByText("1–2 of 2 webhooks")).toBeDefined();
});

test("a long list shows the page the address names", () => {
  const rows = Array.from({ length: 25 }, (_, i) => hook(`w${i + 1}`));
  render(
    <TooltipProvider>
      <Webhooks rows={rows} names={new Map()} rawPage="2" pageHref={pageHref} />
    </TooltipProvider>,
  );
  expect(screen.getByText("21–25 of 25 webhooks")).toBeDefined();
  expect(screen.queryByRole("link", { name: /Hook w1$/ })).toBeNull();
  expect(screen.getByRole("link", { name: /Hook w25/ })).toBeDefined();
});

test("a page past the end shows the last page", () => {
  render(
    <TooltipProvider>
      <Webhooks rows={[hook("w1")]} names={new Map()} rawPage="9" pageHref={pageHref} />
    </TooltipProvider>,
  );
  expect(screen.getByText("1–1 of 1 webhook")).toBeDefined();
});

test("a timer row says when it fires in words, or as written when there are none", () => {
  render(
    <TooltipProvider>
      <Timers
        rows={[timer("t1"), timer("t2", { state: "stopped", config: { cron: "*/7 3-5 1,15 */2 1-5", outcome: { kind: "webhook" } } })]}
        pageHref={pageHref}
      />
    </TooltipProvider>,
  );
  expect(screen.getByRole("link", { name: /Timer t1/ }).getAttribute("href")).toBe("/clock/t1");
  expect(screen.getByText("At */7 3-5 1,15 */2 1-5 (UTC)")).toBeDefined();
  expect(screen.getByRole("img", { name: "Asks the agent" })).toBeDefined();
  expect(screen.getByRole("img", { name: "Starts a webhook" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Stop Timer t1" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Remove Timer t2" })).toBeDefined();
  expect(screen.getByText("1–2 of 2 timers")).toBeDefined();
});

test("one timer is counted as one", () => {
  render(
    <TooltipProvider>
      <Timers rows={[timer("t1")]} pageHref={pageHref} />
    </TooltipProvider>,
  );
  expect(screen.getByText("1–1 of 1 timer")).toBeDefined();
});
