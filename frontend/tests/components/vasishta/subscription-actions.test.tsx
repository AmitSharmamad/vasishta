// A webhook row stops its webhook after asking, from its button or its right-click menu.
import "@/components/os/apps";
import Link from "next/link";
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SubscriptionActions, WebhookMenu } from "@/components/vasishta/subscription-actions";
import { answer, asked, json } from "../../fetch";
import { router } from "../../next";

test("only a webhook still taking events offers Stop", () => {
  const { unmount } = render(<SubscriptionActions id="w1" label="Pushes" state="pending_handshake" />);
  expect(screen.getByRole("button", { name: "Stop Pushes" })).toBeDefined();
  unmount();
  render(<SubscriptionActions id="w1" label="Pushes" state="stopped" />);
  expect(screen.queryByRole("button", { name: "Stop Pushes" })).toBeNull();
});

test("Stop asks first, then stops the webhook", async () => {
  answer("POST /api/agent/webhooks/w1/stop", json({}));
  render(<SubscriptionActions id="w1" label="Pushes" state="live" />);
  fireEvent.click(screen.getByRole("button", { name: "Stop Pushes" }));
  expect(screen.getByText("Stop Pushes?")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Stop webhook" }));
  await waitFor(() => expect(asked.map((call) => `${call.method} ${call.url}`)).toEqual(["POST /api/agent/webhooks/w1/stop"]));
  await waitFor(() => expect(screen.queryByText("Stop Pushes?")).toBeNull());
});

test("a refused stop keeps the question open", async () => {
  answer("POST /api/agent/webhooks/w1/stop", json({ error: "gone" }, 410));
  render(<SubscriptionActions id="w1" label="Pushes" state="live" />);
  fireEvent.click(screen.getByRole("button", { name: "Stop Pushes" }));
  fireEvent.click(screen.getByRole("button", { name: "Stop webhook" }));
  await waitFor(() => expect(asked.length).toBe(1));
  await waitFor(() => expect(screen.getByRole("button", { name: "Stop webhook" }).hasAttribute("disabled")).toBe(false));
  expect(screen.getByText("Stop Pushes?")).toBeDefined();
});

function menuRow(state: string, service?: string) {
  return render(
    <WebhookMenu id="w1" label="Pushes" state={state} href="/webhooks/w1" service={service}>
      <Link href="/webhooks/w1">Pushes</Link>
    </WebhookMenu>,
  );
}

test("the row's menu opens the webhook's service", async () => {
  menuRow("live", "github");
  fireEvent.contextMenu(screen.getByRole("link", { name: "Pushes" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Open its service" }));
  expect(router.pushed).toEqual(["/applications?open=github"]);
});

test("the row's menu asks before it stops", async () => {
  menuRow("live");
  fireEvent.contextMenu(screen.getByRole("link", { name: "Pushes" }));
  expect(screen.queryByRole("menuitem", { name: "Open its service" })).toBeNull();
  fireEvent.click(await screen.findByRole("menuitem", { name: "Stop…" }));
  expect(await screen.findByText("Stop Pushes?")).toBeDefined();
});

test("a stopped webhook's menu opens it and offers no Stop", async () => {
  menuRow("stopped");
  fireEvent.contextMenu(screen.getByRole("link", { name: "Pushes" }));
  expect(screen.queryByRole("menuitem", { name: "Stop…" })).toBeNull();
  fireEvent.click(await screen.findByRole("menuitem", { name: "Open" }));
  expect(router.pushed).toEqual(["/webhooks/w1"]);
});
