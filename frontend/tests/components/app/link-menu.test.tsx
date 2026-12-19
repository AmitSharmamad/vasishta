// A server-drawn list names its menu items by where they go; each one opens, copies or asks as named.
import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { LinkMenu, askHref, copyLink, type LinkItem } from "@/components/app/link-menu";
import { router } from "../../next";

beforeEach(() => {
  if (globalThis.ResizeObserver === undefined) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  spyOn(toast, "success").mockImplementation(() => 1);
});

afterEach(() => {
  mock.restore();
});

const ITEMS: LinkItem[] = [
  { label: "Open", open: "/timers/1", primary: true },
  { label: "Open in new window", open: "/timers/1", fresh: true },
  "rule",
  { label: "Copy id", copy: "timer_1" },
  { label: "Copy link", link: "/timers/1" },
  { label: "Ask about it", ask: "What does timer 1 do?" },
];

function chooseFromMenu(label: string) {
  const target = screen.getByText("Timer 1");
  fireEvent.pointerDown(target, { button: 2 });
  fireEvent.contextMenu(target);
  fireEvent.click(screen.getByRole("menuitem", { name: label }));
}

function renderMenu() {
  render(
    <LinkMenu items={ITEMS} label="Timer">
      <div>Timer 1</div>
    </LinkMenu>,
  );
}

test("Open goes to the address here", () => {
  renderMenu();
  chooseFromMenu("Open");
  expect(router.pushed).toEqual(["/timers/1"]);
});

test("Open in new window opens a fresh window", () => {
  const opened = spyOn(window, "open").mockImplementation(() => null);
  renderMenu();
  chooseFromMenu("Open in new window");
  expect(opened).toHaveBeenCalledWith("/timers/1", "_blank", "noopener");
});

test("a copy item copies its text and a link item copies the absolute link", async () => {
  const written = spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  renderMenu();
  chooseFromMenu("Copy id");
  chooseFromMenu("Copy link");
  await waitFor(() => expect(written).toHaveBeenCalledTimes(2));
  expect(written.mock.calls[0]).toEqual(["timer_1"]);
  expect(written.mock.calls[1]).toEqual(["http://localhost:3000/timers/1"]);
});

test("Ask opens a new chat with the draft in its box", () => {
  renderMenu();
  chooseFromMenu("Ask about it");
  expect(router.pushed).toEqual(["/chat/new?draft=What%20does%20timer%201%20do%3F"]);
});

test("the ask address carries the draft encoded", () => {
  expect(askHref("a&b")).toBe("/chat/new?draft=a%26b");
});

test("copyLink makes an item that copies the absolute link when chosen", async () => {
  const written = spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  const item = copyLink("Copy link", "/x");
  if (item === "rule" || !("onSelect" in item)) throw new Error("copyLink must make a choosable item");
  item.onSelect();
  await waitFor(() => expect(written).toHaveBeenCalledWith("http://localhost:3000/x"));
});
