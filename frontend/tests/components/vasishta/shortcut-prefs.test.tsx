// Settings turns all shortcuts on or off, and each one, and opens the shortcuts sheet.
import { afterEach, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { ShortcutPrefs } from "@/components/vasishta/shortcut-prefs";
import { ShortcutsDialog } from "@/components/vasishta/shortcuts-dialog";
import { PREF_DEFAULTS, readPrefs, setPref } from "@/lib/prefs";

afterEach(() => {
  setPref("shortcuts", { ...PREF_DEFAULTS.shortcuts });
});

test("a shortcut's switch turns it off and back on", () => {
  render(<ShortcutPrefs />);
  fireEvent.click(screen.getByRole("switch", { name: "Manual" }));
  expect(readPrefs().shortcuts.off).toEqual(["help"]);
  fireEvent.click(screen.getByRole("switch", { name: "Manual" }));
  expect(readPrefs().shortcuts.off).toEqual([]);
});

test("all off leaves every switch off and unmovable, and the way out always on", () => {
  render(<ShortcutPrefs />);
  fireEvent.click(screen.getByRole("switch", { name: "Keyboard shortcuts", description: /Esc always closes/ }));
  expect(readPrefs().shortcuts.on).toBe(false);
  const manual = screen.getByRole("switch", { name: "Manual" });
  expect(manual.getAttribute("aria-checked")).toBe("false");
  expect(manual.hasAttribute("disabled")).toBe(true);
  expect(screen.getByText("Always")).toBeDefined();
});

test("See all shortcuts opens the sheet", () => {
  render(
    <>
      <ShortcutPrefs />
      <ShortcutsDialog />
    </>,
  );
  fireEvent.click(screen.getByRole("button", { name: "See all shortcuts" }));
  expect(screen.getByRole("heading", { name: "Keyboard shortcuts", level: 2 })).toBeDefined();
});
