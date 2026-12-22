// The bar's clock and the day it opens: the latest notifications, this month with today lit, and the live timers.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { NotificationRow, TimerRow } from "@/lib/agent";
import { ClockMenu } from "@/components/os/clock-menu";
import { answer, asked, json } from "../../fetch";

function note(id: string, minutesAgo: number, extra: Partial<NotificationRow> = {}): NotificationRow {
  const at = new Date(Date.now() - minutesAgo * 60_000).toISOString();
  return { id, event_id: `e${id}`, message: `message ${id}`, read_at: null, received_at: at, timer_id: null, chat: null, ...extra };
}

function timer(id: string, label: string, state: TimerRow["state"]): TimerRow {
  return { id, user_id: "u", label, state, config: { cron: "0 9 * * *", outcome: { kind: "notify" } }, created_at: "2026-12-01T00:00:00Z", similarity: null };
}

function openClock(unread = 0) {
  const opened: string[] = [];
  render(<ClockMenu unread={unread} onOpen={(href) => opened.push(href)} />);
  fireEvent.click(screen.getByRole("button", { name: /and today/ }));
  return opened;
}

test("the button says how many notifications are unread", () => {
  render(<ClockMenu unread={3} onOpen={() => {}} />);
  expect(screen.getByRole("button", { name: "Notifications, 3 unread, and today" })).toBeTruthy();
});

test("opened, it lists the notifications with how long ago, and only the live timers", async () => {
  answer("GET /notifications/all", json([note("1", 0), note("2", 5), note("3", 120), note("4", 60 * 24 * 3)]));
  answer("GET /timers", json([timer("t1", "Morning tea", "live"), timer("t2", "Old", "stopped")]));
  openClock();
  await waitFor(() => expect(screen.getByText("message 1")).toBeTruthy());
  expect(screen.getByText("now")).toBeTruthy();
  expect(screen.getByText("5 min ago")).toBeTruthy();
  expect(screen.getByText("2 h ago")).toBeTruthy();
  expect(screen.getByRole("button", { name: /Morning tea/ }).textContent).toContain("daily at 09:00");
  expect(screen.queryByText("Old")).toBeNull();
  expect(document.querySelector("[aria-current='date']")?.textContent).toBe(String(new Date().getDate()));
});

test("a click on an unread notification marks it read and opens its chat", async () => {
  answer("GET /notifications/all", json([note("1", 1, { chat: "abc" })]));
  answer("GET /timers", json([]));
  answer("POST /api/agent/notifications/1/read", json({}));
  const opened = openClock();
  fireEvent.click(await screen.findByRole("button", { name: /message 1/ }));
  expect(opened).toEqual(["/chat/abc"]);
  expect(asked.some((call) => call.method === "POST" && call.url === "/api/agent/notifications/1/read")).toBe(true);
});

test("a read notification opens Notifications without marking it again", async () => {
  answer("GET /notifications/all", json([note("1", 1, { read_at: "2026-12-19T09:00:00Z" })]));
  answer("GET /timers", json([timer("t1", "Morning tea", "live")]));
  const opened = openClock();
  fireEvent.click(await screen.findByRole("button", { name: /message 1/ }));
  expect(asked.some((call) => call.method === "POST")).toBe(false);
  expect(opened).toEqual(["/admin/notifications"]);
});

test("opening a page from the menu closes it", async () => {
  answer("GET /notifications/all", json([]));
  answer("GET /timers", json([]));
  const opened = openClock();
  fireEvent.click(await screen.findByRole("button", { name: "All notifications" }));
  expect(opened).toEqual(["/admin/notifications"]);
  await waitFor(() => expect(screen.queryByRole("button", { name: "All notifications" })).toBeNull());
});

test("a timer opens its own page", async () => {
  answer("GET /notifications/all", json([]));
  answer("GET /timers", json([timer("t1", "Morning tea", "live")]));
  const opened = openClock();
  fireEvent.click(await screen.findByRole("button", { name: /Morning tea/ }));
  expect(opened).toEqual(["/clock/t1"]);
});

test("with the server away the day is empty: all caught up, no timers", async () => {
  openClock();
  await waitFor(() => expect(screen.getByText("You’re all caught up")).toBeTruthy());
  expect(screen.getByText("None set")).toBeTruthy();
});

test("each notification wears the icon of where it came from: the clock, a chat or a webhook", async () => {
  answer("GET /notifications/all", json([note("1", 0, { timer_id: "t1", chat: "c1" }), note("2", 5, { chat: "c1" }), note("3", 9)]));
  answer("GET /timers", json([]));
  openClock();
  await screen.findByText("message 3");
  const icons = [...document.querySelectorAll("[data-app-icon]")].map((icon) => icon.getAttribute("data-app"));
  expect(icons).toEqual(["clock", "chats", "webhooks"]);
});
