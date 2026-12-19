// The app's own shortcuts go to Settings, a new chat, the Manual or the shortcuts sheet; on the desktop only the sheet.
import { afterEach, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { Shortcuts } from "@/components/vasishta/shortcuts";
import { PREF_DEFAULTS, setPref } from "@/lib/prefs";
import { router, routerState } from "../../next";

afterEach(() => {
  setPref("shortcuts", { ...PREF_DEFAULTS.shortcuts });
});

test("each app shortcut goes where it says", () => {
  render(<Shortcuts />);
  fireEvent.keyDown(window, { key: ",", ctrlKey: true });
  fireEvent.keyDown(window, { key: "o", ctrlKey: true, shiftKey: true });
  fireEvent.keyDown(window, { key: "F1" });
  expect(router.pushed).toEqual(["/admin/settings", "/chat/new", "/os?open=/manual"]);
});

test("Ctrl slash opens the shortcuts sheet", () => {
  render(<Shortcuts />);
  fireEvent.keyDown(window, { key: "/", ctrlKey: true });
  expect(screen.getByRole("heading", { name: "Keyboard shortcuts" })).toBeDefined();
});

test("a key that is no shortcut, or one turned off, does nothing", () => {
  setPref("shortcuts", { on: true, off: ["settings"] });
  render(<Shortcuts />);
  fireEvent.keyDown(window, { key: "x" });
  fireEvent.keyDown(window, { key: ",", ctrlKey: true });
  expect(router.pushed).toEqual([]);
});

test("on the desktop the page leaves its shortcuts to the desktop, all but the sheet", () => {
  routerState.pathname = "/os";
  render(<Shortcuts />);
  fireEvent.keyDown(window, { key: ",", ctrlKey: true });
  expect(router.pushed).toEqual([]);
  fireEvent.keyDown(window, { key: "/", ctrlKey: true });
  expect(screen.getByRole("heading", { name: "Keyboard shortcuts" })).toBeDefined();
});
