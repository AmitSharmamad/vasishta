// The rail lists the pages, the recent chats by day, search and the profile menu, and marks where you are.
import "@/components/os/apps";
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PrimaryNav, SETTINGS, byDay, chatItems, isAt } from "@/components/vasishta/primary-nav";
import type { ChatRow } from "@/lib/agent";
import { answer, asked, json } from "../../fetch";
import { router, routerState } from "../../next";

type Watcher = { callback: IntersectionObserverCallback; observed: Element[] };
const watchers: Watcher[] = [];
const realObserver = globalThis.IntersectionObserver;

class FakeObserver {
  watcher: Watcher;
  constructor(callback: IntersectionObserverCallback) {
    this.watcher = { callback, observed: [] };
    watchers.push(this.watcher);
  }
  observe(target: Element) {
    this.watcher.observed.push(target);
  }
  unobserve() {}
  disconnect() {
    this.watcher.observed.length = 0;
  }
}

beforeEach(() => {
  setSystemTime(new Date("2026-10-22T12:00:00"));
  globalThis.IntersectionObserver = FakeObserver as unknown as typeof IntersectionObserver;
  answer("GET /api/agent/notifications", json([]));
});

afterEach(() => {
  setSystemTime();
  globalThis.IntersectionObserver = realObserver;
  watchers.length = 0;
});

function chat(id: string, name: string, at: string): ChatRow {
  return { id, name, at, started: at };
}

function show(open = true, onToggle = () => {}) {
  return render(
    <TooltipProvider>
      <PrimaryNav open={open} onToggle={onToggle} />
    </TooltipProvider>,
  );
}

function scrollToEnd() {
  for (const watcher of watchers) {
    const entries = watcher.observed.map((target) => ({ isIntersecting: true, target }));
    act(() => watcher.callback(entries as unknown as IntersectionObserverEntry[], {} as IntersectionObserver));
  }
}

test("a path is at a link when it is the link or under it", () => {
  const link = SETTINGS[0];
  if (!link) throw new Error("no settings link");
  expect(link.label).toBe("General");
  expect(isAt("/admin/settings", link)).toBe(true);
  expect(isAt("/admin/settings/keys", link)).toBe(true);
  expect(isAt("/admin/settingsx", link)).toBe(false);
});

test("chats group by how many days back they were active", () => {
  const groups = byDay([
    chat("a", "A", "2026-10-22T09:00:00"),
    chat("b", "B", "2026-10-21T09:00:00"),
    chat("c", "C", "2026-10-18T09:00:00"),
    chat("d", "D", "2026-10-01T09:00:00"),
    chat("e", "E", "2026-06-01T09:00:00"),
    chat("f", "F", "2025-06-01T09:00:00"),
    chat("g", "G", "not a date"),
  ]);
  expect(groups.map((group) => group.key)).toEqual(["today", "yesterday", "week", "month", "2026-5", "2025-5", "older"]);
  expect(groups[4]?.label).toBe(new Date("2026-06-01T09:00:00").toLocaleDateString(undefined, { month: "long" }));
  expect(groups[6]?.label).toBe("Older");
});

test("a chat's menu opens it here, in a new window, or its review", () => {
  const opened: string[] = [];
  const items = chatItems("a b", (href, fresh) => opened.push(fresh ? `new ${href}` : href));
  for (const item of items) if (item !== "rule" && "onSelect" in item && item.label !== "Copy link") item.onSelect();
  expect(opened).toEqual(["/chat/a%20b", "new /chat/a%20b", "/chat/a%20b/review"]);
});

test("wide, the rail lists its pages and marks the one you are on", () => {
  routerState.pathname = "/memories";
  answer("GET /api/agent/chats", json({ count: 0, total: 0, offset: 0, chats: [] }));
  show();
  expect(screen.getByRole("link", { name: "Memories" }).getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("link", { name: "Webhooks" }).getAttribute("aria-current")).toBeNull();
  expect(screen.getByRole("button", { name: "Collapse navigation" })).toBeDefined();
});

test("on a settings page the Settings row is the one marked", () => {
  routerState.pathname = "/appearance";
  answer("GET /api/agent/chats", json({ count: 0, total: 0, offset: 0, chats: [] }));
  show();
  expect(screen.getByRole("link", { name: "Settings" }).getAttribute("aria-current")).toBe("page");
});

test("the recent chats are listed under their day, the open one marked", async () => {
  routerState.pathname = "/chat/a";
  answer(
    "GET /api/agent/chats",
    json({ count: 2, total: 2, offset: 0, chats: [chat("a", "Trip plan", "2026-10-22T09:00:00"), chat("b", "", "2026-10-21T09:00:00")] }),
  );
  show();
  expect(await screen.findByRole("link", { name: "Trip plan" })).toBeDefined();
  expect(screen.getByRole("link", { name: "Trip plan" }).getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("heading", { name: "Today" })).toBeDefined();
  expect(screen.getByRole("heading", { name: "Yesterday" })).toBeDefined();
  expect(screen.getByRole("link", { name: "Chat" }).getAttribute("href")).toBe("/chat/b");
});

test("with no chats the rail says so", async () => {
  answer("GET /api/agent/chats", json({ count: 0, total: 0, offset: 0, chats: [] }));
  show();
  expect(await screen.findByText("No chats yet")).toBeDefined();
});

test("chats that could not be read offer Try again", async () => {
  answer("GET /api/agent/chats", json({ detail: "down" }, 500));
  show();
  expect(await screen.findByText("Couldn’t load chats")).toBeDefined();
  answer("GET /api/agent/chats", json({ count: 1, total: 1, offset: 0, chats: [chat("a", "Back again", "2026-10-22T09:00:00")] }));
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("link", { name: "Back again" })).toBeDefined();
});

test("reaching the end of the list reads the next page", async () => {
  answer("GET /api/agent/chats", () => {
    const last = asked.at(-1)?.url ?? "";
    if (last.includes("offset=0")) return json({ count: 1, total: 2, offset: 0, chats: [chat("a", "First", "2026-10-22T09:00:00")] });
    return json({ count: 1, total: 2, offset: 1, chats: [chat("b", "Second", "2026-10-22T08:00:00")] });
  });
  show();
  await screen.findByRole("link", { name: "First" });
  scrollToEnd();
  expect(await screen.findByRole("link", { name: "Second" })).toBeDefined();
  expect(asked.some((call) => call.url === "/api/agent/chats?offset=1&limit=20")).toBe(true);
});

test("collapsed, the rail hides its labels and shows recent chats on request", () => {
  let toggled = 0;
  show(false, () => toggled++);
  expect(screen.queryByRole("link", { name: "Vasishta home" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Show recent chats" }));
  fireEvent.click(screen.getByRole("button", { name: "Expand navigation" }));
  expect(toggled).toBe(2);
  expect(screen.getByRole("button", { name: "Search" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Account, Username" })).toBeDefined();
});

test("New chat opens a fresh chat without a reload", () => {
  answer("GET /api/agent/chats", json({ count: 0, total: 0, offset: 0, chats: [] }));
  show();
  fireEvent.click(screen.getByRole("link", { name: "New chat" }));
  expect(router.pushed).toEqual(["/chat/new"]);
});

test("the profile row names who is signed in, and Log out ends the sign-in", async () => {
  answer("GET /api/agent/chats", json({ count: 0, total: 0, offset: 0, chats: [] }));
  answer("GET /api/agent/me", json({ name: "amy" }));
  answer("POST /api/agent/logout", json({}));
  show();
  const profile = await screen.findByRole("button", { name: /amy/ });
  fireEvent.pointerDown(profile, { button: 0, ctrlKey: false });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Log out" }));
  await waitFor(() => expect(router.pushed).toEqual(["/"]));
  expect(asked.some((call) => call.method === "POST" && call.url === "/api/agent/logout")).toBe(true);
});

test("Ctrl K opens the search over the page and Escape closes it", async () => {
  answer("GET /api/agent/chats", json({ count: 0, total: 0, offset: 0, chats: [] }));
  show();
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  const field = await screen.findByPlaceholderText("Ask, open an app, find a chat or what a service can do");
  fireEvent.keyDown(field, { key: "Escape" });
  await waitFor(() => expect(screen.queryByPlaceholderText(/Ask, open an app/)).toBeNull());
});

test("an app picked in the search is opened", async () => {
  answer("GET /api/agent/chats", json({ count: 0, total: 0, offset: 0, chats: [] }));
  show();
  fireEvent.click(screen.getByRole("button", { name: /Search/ }));
  fireEvent.click(await screen.findByRole("option", { name: "Memories" }));
  expect(router.pushed).toEqual(["/memories"]);
});
