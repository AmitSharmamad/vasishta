// The timeline lists the days with something in them, opens one, searches, and unfolds a chat's or a memory's links.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { JourneyTimeline, timelineHref } from "@/components/vasishta/journey";
import type { Journey } from "@/lib/agent";
import { router } from "../../next";

const story: Journey = {
  chats: [
    { id: "a", name: "Plan the trip", at: "2026-10-21T09:20:00", started: "2026-10-21T09:15:00" },
    { id: "b", name: "Book the hotel", at: "2026-10-21T14:40:00", started: "2026-10-21T14:30:00" },
    { id: "c", name: "Read the report", at: "2026-10-20T08:05:00", started: "2026-10-20T08:00:00" },
    { id: "d", name: "", at: "2026-06-01T10:00:00", started: "2026-06-01T10:00:00" },
    { id: "e", name: "May chat", at: "2026-05-01T10:00:00", started: "2026-05-01T10:00:00" },
    { id: "f", name: "April chat", at: "2026-04-01T10:00:00", started: "2026-04-01T10:00:00" },
  ],
  memories: [
    { id: "m1", kind: "fact", body: "The hotel is near the station", created_at: "2026-10-21T10:00:00", written_in: "a" },
    { id: "m2", kind: "procedure", body: "Check the train times first", created_at: "2026-10-20T08:30:00", written_in: "c" },
  ],
  seen: [
    { memory: "m2", chat: "a", shown: 3, used: 2 },
    { memory: "m1", chat: "b", shown: 1, used: 0 },
  ],
  cited: [
    { chat: "a", service: "drive", key: "report" },
    { chat: "c", service: "drive", key: "report" },
  ],
  links: [{ source: "a", target: "b", kind: "continued" }],
};

beforeEach(() => {
  setSystemTime(new Date("2026-10-22T12:00:00"));
});

afterEach(() => {
  setSystemTime();
  window.history.replaceState(null, "", "/");
});

function show(initialDay?: string) {
  return render(
    <TooltipProvider>
      <JourneyTimeline story={story} initialDay={initialDay} />
    </TooltipProvider>,
  );
}

function dayTitle(): string {
  return document.getElementById("day-title")?.textContent ?? "";
}

function dayButton(day: string): HTMLElement {
  const found = document.getElementById(`day-${day}`);
  if (!found) throw new Error(`no day ${day} in the list`);
  return found;
}

test("a timeline's link opens the day the date falls on", () => {
  expect(timelineHref(new Date("2026-10-21T23:00:00"))).toBe("/journey?day=2026-10-21");
});

test("it opens on the latest day with chats and says what happened in it", () => {
  show();
  expect(dayTitle()).toBe("Wednesday 21 October");
  expect(screen.getByText("2 chats, 09:15 to 14:30 · 1 memory written")).toBeDefined();
  expect(window.location.search).toBe("?day=2026-10-21");
});

test("the day the address names opens first", () => {
  show("2026-10-20");
  expect(dayTitle()).toBe("Tuesday 20 October");
  expect(screen.getByText("Read the report")).toBeDefined();
});

test("each chat says in words what it did", () => {
  show();
  expect(screen.getByText("Used 1 memory · Wrote 1 memory · Cited 1 doc")).toBeDefined();
  expect(screen.getByText("Continued a chat")).toBeDefined();
});

test("a day with nothing in it says so, and Today walks back to today", () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "Next day" }));
  expect(dayTitle()).toBe("Thursday 22 October");
  expect(screen.getByText("Nothing happened on this day")).toBeDefined();
  expect(screen.getByText("No chats or memories on this day.")).toBeDefined();
  expect(screen.getByRole("button", { name: "Next day" }).hasAttribute("disabled")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
  fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
  expect(dayTitle()).toBe("Tuesday 20 October");
  fireEvent.click(screen.getByRole("button", { name: "Today" }));
  expect(dayTitle()).toBe("Thursday 22 October");
});

test("the list names today and yesterday, and counts each day's chats", () => {
  show();
  expect(within(dayButton("2026-10-22")).getByText("Today")).toBeDefined();
  expect(within(dayButton("2026-10-22")).getByText("Quiet")).toBeDefined();
  expect(within(dayButton("2026-10-21")).getByText("Yesterday")).toBeDefined();
  expect(within(dayButton("2026-10-21")).getByText("2 chats")).toBeDefined();
  expect(within(dayButton("2026-10-20")).getByText("Tuesday")).toBeDefined();
});

test("a click on a day in the list opens it", () => {
  show();
  fireEvent.click(dayButton("2026-10-20"));
  expect(dayTitle()).toBe("Tuesday 20 October");
  expect(dayButton("2026-10-20").getAttribute("aria-current")).toBe("date");
});

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

test("the arrow keys walk the list, and the chosen day takes the focus", async () => {
  show();
  const list = screen.getByRole("navigation", { name: "Days" });
  fireEvent.keyDown(list, { key: "ArrowDown" });
  expect(dayTitle()).toBe("Tuesday 20 October");
  fireEvent.keyDown(list, { key: "ArrowUp" });
  fireEvent.keyDown(list, { key: "ArrowUp" });
  expect(dayTitle()).toBe("Thursday 22 October");
  fireEvent.keyDown(list, { key: "x" });
  expect(dayTitle()).toBe("Thursday 22 October");
  await nextFrame();
  expect(document.activeElement?.id).toBe("day-2026-10-22");
});

test("the list draws three months, and older months come on request", () => {
  show();
  expect(document.getElementById("day-2026-04-01")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Show earlier months/ }));
  expect(document.getElementById("day-2026-04-01")).not.toBeNull();
  expect(screen.queryByRole("button", { name: /Show earlier months/ })).toBeNull();
});

test("a search narrows the list to days whose chats match, and marks the words", () => {
  show();
  const search = screen.getByLabelText("Find a chat or a date");
  fireEvent.change(search, { target: { value: "hotel" } });
  expect(screen.getByText("1 day found")).toBeDefined();
  expect(within(dayButton("2026-10-21")).getByText("1 match")).toBeDefined();
  expect(document.getElementById("day-2026-10-20")).toBeNull();
  expect(document.querySelector("mark")?.textContent).toBe("hotel");
});

test("a search finds a date by its words, and an old one beyond the drawn months", () => {
  show();
  const search = screen.getByLabelText("Find a chat or a date");
  fireEvent.change(search, { target: { value: "1 april" } });
  expect(document.getElementById("day-2026-04-01")).not.toBeNull();
});

test("a search that matches nothing says so, and Clear search empties it", () => {
  show();
  const search = screen.getByLabelText("Find a chat or a date");
  fireEvent.change(search, { target: { value: "zebra" } });
  expect(screen.getByText("No chats or dates match “zebra”")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
  expect(screen.queryByText(/No chats or dates match/)).toBeNull();
});

test("Escape in the search empties it", () => {
  show();
  const search = screen.getByLabelText("Find a chat or a date");
  fireEvent.change(search, { target: { value: "trip" } });
  fireEvent.keyDown(search, { key: "Escape" });
  expect((search as HTMLInputElement).value).toBe("");
});

test("slash jumps to the search from anywhere on the page", () => {
  show();
  fireEvent.keyDown(document.body, { key: "/" });
  expect(document.activeElement?.id).toBe("days-search");
});

test("opening a chat unfolds its links, and lights the days they reach", () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: /Plan the trip/ }));
  expect(screen.getByRole("link", { name: "Open chat" }).getAttribute("href")).toBe("/chat/a");
  expect(screen.getByText("Linked chats")).toBeDefined();
  expect(screen.getByText(/Continued in ·/)).toBeDefined();
  expect(screen.getByText("Memories it used")).toBeDefined();
  expect(screen.getByText("×2")).toBeDefined();
  expect(screen.getByText("Memories it wrote")).toBeDefined();
  expect(screen.getByText("A fact · 10:00")).toBeDefined();
  expect(screen.getByText("Docs it cited")).toBeDefined();
  expect(screen.getByText("Also cited in 1 other chat")).toBeDefined();
  expect(within(dayButton("2026-10-20")).getByText("2 links")).toBeDefined();
});

test("a chat that was shown memories it did not use says how many", () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: /Book the hotel/ }));
  expect(screen.getByText("1 other memory was shown here but not used.")).toBeDefined();
  expect(screen.getByText(/Continued from ·/)).toBeDefined();
});

test("a link in an unfolded chat goes to the other chat on its own day", () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: /Plan the trip/ }));
  fireEvent.click(screen.getByRole("button", { name: /Also cited in 1 other chat/ }));
  expect(dayTitle()).toBe("Tuesday 20 October");
  expect(screen.getByRole("button", { name: /Read the report/ }).getAttribute("aria-expanded")).toBe("true");
});

test("opening what is open closes it, and so does Escape", () => {
  show();
  const row = screen.getByRole("button", { name: /Plan the trip/ });
  fireEvent.click(row);
  fireEvent.click(row);
  expect(screen.queryByText("Linked chats")).toBeNull();
  fireEvent.click(row);
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByText("Linked chats")).toBeNull();
});

test("a chat with no links says nothing links to it yet", () => {
  show("2026-06-01");
  fireEvent.click(screen.getByRole("button", { name: /^10:00\s*Chat$/ }));
  expect(screen.getByText("Nothing links to this chat yet.")).toBeDefined();
});

test("opening a memory shows where it was written and the chats that used it", () => {
  show("2026-10-20");
  fireEvent.click(screen.getByRole("button", { name: /Check the train times first/ }));
  expect(screen.getByText("Shown 3 times · used 2")).toBeDefined();
  expect(screen.getByText("Written in")).toBeDefined();
  expect(screen.getByText("Chats that used it")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: /Plan the trip.*×2/ }));
  expect(dayTitle()).toBe("Wednesday 21 October");
});

test("a memory no chat used says so", () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: /The hotel is near the station/ }));
  expect(screen.getByText("No chat has used it yet.")).toBeDefined();
  expect(screen.getByText("Shown 1 times · used 0")).toBeDefined();
});

test("a chat's right-click menu opens the chat", async () => {
  show();
  fireEvent.contextMenu(screen.getByRole("button", { name: /Plan the trip/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Open chat" }));
  expect(router.pushed).toEqual(["/chat/a"]);
});
