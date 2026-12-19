// The shortcuts sheet opens from anywhere, lists every shortcut by group with its keys, searches them and marks the ones off.
import { afterEach, expect, test } from "bun:test";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Keys, ShortcutsDialog, openShortcuts } from "@/components/vasishta/shortcuts-dialog";
import { PREF_DEFAULTS, setPref } from "@/lib/prefs";

afterEach(() => {
  setPref("shortcuts", { ...PREF_DEFAULTS.shortcuts });
});

function openSheet() {
  render(<ShortcutsDialog />);
  act(() => openShortcuts());
}

function row(label: string): HTMLElement {
  const found = screen.getByText(label, { selector: "li > span" }).closest("li");
  if (!found) throw new Error(`no row ${label}`);
  return found;
}

test("a key list names Mod as Ctrl off a Mac and as ⌘ on one", () => {
  const { container, rerender } = render(<Keys keys={["Mod", "Alt", "K"]} mac={false} />);
  expect(container.textContent).toBe("CtrlAltK");
  rerender(<Keys keys={["Mod", "Alt", "K"]} mac />);
  expect(container.textContent).toBe("⌘⌥K");
});

test("the sheet opens from anywhere and lists the shortcuts by group", () => {
  openSheet();
  expect(screen.getByRole("heading", { name: "Keyboard shortcuts" })).toBeDefined();
  expect(screen.getByRole("heading", { name: "General" })).toBeDefined();
  expect(screen.getByRole("heading", { name: "Apps" })).toBeDefined();
  expect(row("Search or ask").textContent).toContain("Ctrl");
  expect(row("Search or ask").textContent).toContain("or");
  expect(row("Library").textContent).toContain("· desktop");
});

test("a search keeps the shortcuts whose name or keys match", () => {
  openSheet();
  fireEvent.change(screen.getByLabelText("Search shortcuts"), { target: { value: "manual" } });
  expect(screen.getByText("Manual")).toBeDefined();
  expect(screen.queryByText("Library")).toBeNull();
  fireEvent.change(screen.getByLabelText("Search shortcuts"), { target: { value: "zzz" } });
  expect(screen.getByText("No shortcut matches.")).toBeDefined();
});

test("a shortcut turned off is marked Off, and all off says so", () => {
  setPref("shortcuts", { on: true, off: ["help"] });
  openSheet();
  expect(within(row("Manual")).getByText("Off")).toBeDefined();
  expect(within(row("Settings")).queryByText("Off")).toBeNull();
  act(() => setPref("shortcuts", { on: false, off: [] }));
  expect(screen.getByText("Shortcuts are off. Turn them on in Settings.")).toBeDefined();
  expect(within(row("Settings")).getByText("Off")).toBeDefined();
});

test("the Settings link closes the sheet", () => {
  openSheet();
  fireEvent.click(screen.getByRole("link", { name: "Settings" }));
  expect(screen.queryByRole("heading", { name: "Keyboard shortcuts" })).toBeNull();
});
