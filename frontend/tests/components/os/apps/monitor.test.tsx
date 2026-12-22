// System Monitor shows the chats running and the live listeners; a chat's row follows its turn, stops it, and leaves when it ends.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MonitorApp, type Running } from "@/components/os/apps/monitor";
import type { ProcessRow } from "@/lib/agent-stream";
import type { TimerRow, WebhookRow } from "@/lib/agent";
import { answer, asked } from "../../../fetch";
import { router } from "../../../next";

const NOTHING: Running = { webhooks: [], timers: [] };

function row(over: Partial<ProcessRow> = {}): ProcessRow {
  return { chat: "chat#abc", here: false, parent: null, children: [], asked: "Plan my week", calls: [], model: "Opus 5.5", ...over };
}

/** Server-sent events, one per value, left open when `open` so the reader waits for more. */
function events(values: unknown[], open = false): Response {
  const text = values.map((value) => `data: ${JSON.stringify(value)}\n\n`).join("");
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(text));
      if (!open) controller.close();
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

const WEBHOOK: WebhookRow = { id: "w1", service_id: "s", user_id: "u", label: "New issue", state: "live", config: { outcome: { kind: "agent" } }, created_at: "" };
const TIMER: TimerRow = { id: "t1", user_id: "u", label: "Morning brief", state: "live", config: { cron: "0 9 * * *", outcome: { kind: "notify" } }, created_at: "", similarity: null };

test("while the first list is read it says so", () => {
  answer("GET /api/agent/ps", () => new Promise<Response>(() => {}));
  render(<MonitorApp running={NOTHING} />);
  expect(screen.getByRole("img", { name: "Reading what runs" })).toBeTruthy();
  expect(screen.getByRole("img", { name: "Reading" })).toBeTruthy();
});

test("a server that does not answer is said plainly", async () => {
  render(<MonitorApp running={NOTHING} />);
  await screen.findByText("Cannot read what runs");
});

test("with nothing running it says so, and counts the live listeners", async () => {
  answer("GET /api/agent/ps", () => events([[]]));
  render(<MonitorApp running={{ webhooks: [WEBHOOK, { ...WEBHOOK, id: "w2", state: "stopped" }], timers: [TIMER] }} />);
  await screen.findByText("No chat is running");
  expect(screen.getByText("2")).toBeTruthy();
});

test("a running chat's row follows its turn's calls and tokens, opens the chat, and stops it", async () => {
  answer("GET /api/agent/ps", () => events([[row({ parent: "chat#up", calls: ["bash: list files"] })]]));
  answer("GET /api/agent/chats/abc/turn", () =>
    events(
      [
        { kind: "usage", input: 1500, output: 500, cached: 0 },
        { kind: "tool_call", id: "c1", name: "rest", call: { reason: "read orders" } },
        { kind: "tool_call", id: "c2", name: "bash", call: { reason: "count" } },
        { kind: "tool_result", id: "c2" },
      ],
      true,
    ),
  );
  render(<MonitorApp running={NOTHING} />);
  await screen.findByText("Plan my week");
  expect(screen.getByText("chat#up")).toBeTruthy();
  expect(screen.getByText("Opus 5.5")).toBeTruthy();
  await screen.findByText("rest: read orders");
  expect(screen.getByText("2.0k")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Stop" }));
  await waitFor(() => expect(asked.some((call) => call.method === "POST" && call.url === "/api/agent/chats/abc/stop")).toBe(true));
  expect(router.pushed).toEqual([]);
  fireEvent.click(screen.getByText("Plan my week"));
  expect(router.pushed).toEqual(["/chat/abc"]);
});

test("a row shows what the list says until its turn tells more, and leaves when the turn ends", async () => {
  answer("GET /api/agent/ps", () => events([[row({ chat: "chat#one", model: null }), row({ chat: "chat#two", asked: "Second" })]]));
  answer("GET /api/agent/chats/one/turn", () => events([], true));
  answer("GET /api/agent/chats/two/turn", () => events([]));
  render(<MonitorApp running={NOTHING} />);
  await screen.findByText("Plan my week");
  expect(screen.getByText("Starting")).toBeTruthy();
  expect(screen.getByText("Thinking")).toBeTruthy();
  expect(screen.getByText("None yet")).toBeTruthy();
  await waitFor(() => expect(screen.queryByText("Second")).toBeNull());
});

test("Listeners lists each live webhook and timer with when it fires and what it does", async () => {
  answer("GET /api/agent/ps", () => events([[]]));
  render(<MonitorApp running={{ webhooks: [WEBHOOK], timers: [TIMER] }} />);
  const tab = screen.getByRole("tab", { name: "Listeners" });
  fireEvent.mouseDown(tab);
  fireEvent.click(tab);
  await screen.findByText("New issue");
  expect(screen.getByText("On an event")).toBeTruthy();
  expect(screen.getByText("Morning brief")).toBeTruthy();
  expect(screen.getByText("notify")).toBeTruthy();
});

test("with no live listener the tab says so", async () => {
  answer("GET /api/agent/ps", () => events([[]]));
  render(<MonitorApp running={{ webhooks: [], timers: [{ ...TIMER, state: "stopped" }] }} />);
  const tab = screen.getByRole("tab", { name: "Listeners" });
  fireEvent.mouseDown(tab);
  fireEvent.click(tab);
  await screen.findByText("No listener is live");
});

test("a server that comes back is read again by itself", async () => {
  render(<MonitorApp running={NOTHING} />);
  await screen.findByText("Cannot read what runs");
  answer("GET /api/agent/ps", () => events([[]]));
  await screen.findByText("No chat is running", undefined, { timeout: 4000 });
});
