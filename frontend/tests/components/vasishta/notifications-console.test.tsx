// The notifications page lists unread and read messages, and marks one or all of them read.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NotificationsConsole, chatOf, seconds } from "@/components/vasishta/notifications-console";
import type { NotificationRow } from "@/lib/agent";
import { answer, asked, json } from "../../fetch";

function note(id: string, message: string, chat: string | null = null): NotificationRow {
  const readAt = id.startsWith("r") ? "2026-10-21T10:00:00Z" : null;
  return { id, event_id: `e-${id}`, message, read_at: readAt, received_at: "2026-10-21T10:00:00Z", timer_id: null, chat };
}

const unread = [note("1", "The build finished", "c1"), note("2", "A webhook arrived")];
const history = [note("r1", "The timer fired", "c2"), note("r2", "An old message")];

test("an arrival reads as unix seconds, and a chat's notification links to its chat", () => {
  expect(seconds("1970-01-01T00:01:00Z")).toBe(60);
  expect(chatOf(note("1", "x", "abc"))).toBe("/chat/abc");
  expect(chatOf(note("1", "x"))).toBeNull();
});

test("all shows the unread and the read messages, each chat's message a link", () => {
  render(<NotificationsConsole unread={unread} history={history} historyTruncated filter="all" />);
  expect(screen.getByRole("link", { name: "The build finished" }).getAttribute("href")).toBe("/chat/c1");
  expect(screen.getByText("A webhook arrived")).toBeDefined();
  expect(screen.getByRole("link", { name: "The timer fired" })).toBeDefined();
  expect(screen.getByText("Showing the latest 2.")).toBeDefined();
});

test("the unread filter leaves out the read, and the read filter the unread", () => {
  const { unmount } = render(<NotificationsConsole unread={unread} history={history} historyTruncated={false} filter="unread" />);
  expect(screen.queryByText("An old message")).toBeNull();
  unmount();
  render(<NotificationsConsole unread={unread} history={history} historyTruncated={false} filter="read" />);
  expect(screen.queryByText("A webhook arrived")).toBeNull();
  expect(screen.getByText("An old message")).toBeDefined();
});

test("empty lists say there is nothing", () => {
  render(<NotificationsConsole unread={[]} history={[]} historyTruncated={false} filter="all" />);
  expect(screen.getByText("Nothing unread")).toBeDefined();
  expect(screen.getByText("No read messages yet")).toBeDefined();
  expect(screen.queryByRole("button", { name: /Mark all read/ })).toBeNull();
});

test("a note from the server shows instead of the lists", () => {
  render(<NotificationsConsole unread={unread} history={history} historyTruncated={false} filter="all" note="The server is down" />);
  expect(screen.getByText("The server is down")).toBeDefined();
  expect(screen.queryByText("A webhook arrived")).toBeNull();
});

test("Mark as read sends the message's read", async () => {
  answer("POST /api/agent/notifications/2/read", json({}));
  render(<NotificationsConsole unread={unread} history={[]} historyTruncated={false} filter="unread" />);
  fireEvent.click(screen.getAllByRole("button", { name: "Mark as read" })[1]!);
  await waitFor(() => expect(asked.map((call) => call.url)).toEqual(["/api/agent/notifications/2/read"]));
});

test("a refused read says why beside the message", async () => {
  answer("POST /api/agent/notifications/1/read", json({ error: "already gone" }, 410));
  render(<NotificationsConsole unread={unread} history={[]} historyTruncated={false} filter="unread" />);
  fireEvent.click(screen.getAllByRole("button", { name: "Mark as read" })[0]!);
  expect(await screen.findByText("already gone")).toBeDefined();
});

test("Mark all read reads each message, and stops at a refusal", async () => {
  answer("/api/agent/notifications/1/read", json({}));
  answer("/api/agent/notifications/2/read", json({}, 500));
  render(<NotificationsConsole unread={unread} history={[]} historyTruncated={false} filter="unread" />);
  fireEvent.click(screen.getByRole("button", { name: /Mark all read/ }));
  await waitFor(() => expect(asked.length).toBe(2));
  await waitFor(() => expect(screen.getByRole("button", { name: /Mark all read/ }).hasAttribute("disabled")).toBe(false));
});

test("Mark all read reads every message", async () => {
  answer("/api/agent/notifications/1/read", json({}));
  answer("/api/agent/notifications/2/read", json({}));
  render(<NotificationsConsole unread={unread} history={[]} historyTruncated={false} filter="unread" />);
  fireEvent.click(screen.getByRole("button", { name: /Mark all read/ }));
  await waitFor(() => expect(asked.length).toBe(2));
});
