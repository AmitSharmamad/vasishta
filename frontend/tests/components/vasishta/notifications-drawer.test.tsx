// The bell counts what is unread, and its flyout groups the messages by day and marks them read.
import "@/components/os/apps";
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NotificationsBell } from "@/components/vasishta/notifications-drawer";
import type { NotificationRow } from "@/lib/agent";
import { answer, asked, json } from "../../fetch";

beforeEach(() => {
  setSystemTime(new Date("2026-10-22T12:00:00"));
});

afterEach(() => {
  setSystemTime();
});

function note(id: string, message: string, receivedAt: string, chat: string | null = null): NotificationRow {
  return { id, event_id: `e-${id}`, message, read_at: null, received_at: receivedAt, timer_id: null, chat };
}

const unread = [
  note("1", "The build finished", "2026-10-22T10:00:00", "c1"),
  note("2", "A webhook arrived", "2026-10-21T10:00:00"),
  note("3", "The timer fired", "2026-10-01T10:00:00"),
];

function show(wide = true) {
  return render(
    <TooltipProvider>
      <NotificationsBell wide={wide} />
    </TooltipProvider>,
  );
}

/** After a read, the list is read again a moment later; wait for it so no timer outlives the test. */
async function readAgain(): Promise<void> {
  await waitFor(() => expect(asked.at(-1)?.method).toBe("GET"));
}

async function openBell(): Promise<void> {
  const bell = await screen.findByRole("button", { name: /^Notifications, 3 unread/ });
  fireEvent.click(bell);
  await screen.findByRole("dialog", { name: "Notifications" });
}

test("the bell says how many messages are unread", async () => {
  answer("GET /api/agent/notifications", json(unread));
  show();
  expect(await screen.findByRole("button", { name: "Notifications, 3 unread" })).toBeDefined();
});

test("collapsed, the count rides the icon", async () => {
  answer("GET /api/agent/notifications", json(unread));
  show(false);
  const bell = await screen.findByRole("button", { name: "Notifications, 3 unread" });
  expect(bell.textContent).toContain("3");
});

test("with nothing unread the bell says so, and the flyout says you are caught up", async () => {
  answer("GET /api/agent/notifications", json([]));
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Notifications, Nothing unread" }));
  expect(await screen.findByText("You’re all caught up")).toBeDefined();
});

test("the flyout groups the messages Today, Yesterday and Earlier", async () => {
  answer("GET /api/agent/notifications", json(unread));
  show();
  await openBell();
  expect(screen.getByRole("region", { name: "Today" }).textContent).toContain("The build finished");
  expect(screen.getByRole("region", { name: "Yesterday" }).textContent).toContain("A webhook arrived");
  expect(screen.getByRole("region", { name: "Earlier" }).textContent).toContain("The timer fired");
  expect(screen.getByRole("link", { name: "The build finished" }).getAttribute("href")).toBe("/chat/c1");
  expect(screen.getByRole("link", { name: "See all notifications" }).getAttribute("href")).toBe("/admin/notifications");
});

test("Mark as read on a message sends its read", async () => {
  answer("GET /api/agent/notifications", json(unread));
  answer("POST /api/agent/notifications/2/read", json({}));
  show();
  await openBell();
  const buttons = screen.getAllByRole("button", { name: "Mark as read" });
  fireEvent.click(buttons[1]!);
  await waitFor(() => expect(asked.some((call) => call.url === "/api/agent/notifications/2/read")).toBe(true));
  await readAgain();
});

test("a refused read says why under the message", async () => {
  answer("GET /api/agent/notifications", json(unread));
  answer("POST /api/agent/notifications/1/read", json({ error: "gone" }, 410));
  show();
  await openBell();
  fireEvent.click(screen.getAllByRole("button", { name: "Mark as read" })[0]!);
  expect(await screen.findByText("gone")).toBeDefined();
});

test("Mark all read reads every message in turn", async () => {
  answer("GET /api/agent/notifications", json(unread));
  answer("/api/agent/notifications/1/read", json({}));
  answer("/api/agent/notifications/2/read", json({}));
  answer("/api/agent/notifications/3/read", json({}));
  show();
  await openBell();
  fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
  await waitFor(() => expect(asked.filter((call) => call.method === "POST").length).toBe(3));
  await readAgain();
});

test("Mark all read stops at the first refusal", async () => {
  answer("GET /api/agent/notifications", json(unread));
  answer("/api/agent/notifications/1/read", json({}));
  answer("/api/agent/notifications/2/read", json({}, 500));
  show();
  await openBell();
  fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
  await waitFor(() => expect(asked.filter((call) => call.method === "POST").length).toBe(2));
  await readAgain();
});

test("a list that could not be read offers Try again", async () => {
  answer("GET /api/agent/notifications", json({ error: "down" }, 503));
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Notifications, No count yet" }));
  expect(await screen.findByText("Couldn’t load your notifications.")).toBeDefined();
  answer("GET /api/agent/notifications", json(unread));
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("The build finished")).toBeDefined();
});
