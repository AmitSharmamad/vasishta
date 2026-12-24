// Settings › Appearance sets the theme, mode, background, pointer, sound and motion, and resets them all.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ThemePrefs } from "@/components/vasishta/theme-prefs";
import { PREF_DEFAULTS, readPrefs, setPref } from "@/lib/prefs";

beforeEach(() => {
  setPref("theme", { ...PREF_DEFAULTS.theme });
});

afterEach(() => {
  setPref("theme", { ...PREF_DEFAULTS.theme });
});

function group(label: string): HTMLElement {
  return screen.getByRole("radiogroup", { name: label });
}

test("the theme now worn is the one checked", () => {
  render(<ThemePrefs />);
  const vasishta = within(group("Theme")).getByRole("radio", { name: "Vasishta" });
  expect(vasishta.getAttribute("aria-checked")).toBe("true");
});

test("picking a theme wears it with its own rings behind", () => {
  render(<ThemePrefs />);
  fireEvent.click(within(group("Theme")).getByRole("radio", { name: "Earth" }));
  expect(readPrefs().theme.look).toBe("earth");
  expect(readPrefs().theme.wallpaper).toBe("rings");
  expect(within(group("Theme")).getByRole("radio", { name: "Earth" }).getAttribute("aria-checked")).toBe("true");
});

test("the mode, the pointer and the key sound are each picked by a word", () => {
  render(<ThemePrefs />);
  fireEvent.click(within(group("Mode")).getByRole("radio", { name: "Light" }));
  fireEvent.click(within(group("Pointer size")).getByRole("radio", { name: "48 px" }));
  fireEvent.click(within(group("Key sound")).getByRole("radio", { name: "Recorded blue switch" }));
  const theme = readPrefs().theme;
  expect(theme.mode).toBe("light");
  expect(theme.pointer).toBe("48");
  expect(theme.keys).toBe("recorded");
});

test("a background is picked from the rings and the photographs", () => {
  render(<ThemePrefs />);
  fireEvent.click(within(group("Background")).getByRole("radio", { name: "Peaks" }));
  expect(readPrefs().theme.wallpaper).toBe("peaks");
});

test("the sound and reduce motion switches turn their settings off and on", () => {
  render(<ThemePrefs />);
  fireEvent.click(screen.getByRole("switch", { name: "Typing and click sounds" }));
  expect(readPrefs().theme.sounds).toBe(false);
  fireEvent.click(screen.getByRole("switch", { name: "Reduce motion" }));
  expect(readPrefs().theme.motion).toBe("reduce");
  fireEvent.click(screen.getByRole("switch", { name: "Reduce motion" }));
  expect(readPrefs().theme.motion).toBe("system");
});

test("the volume slider shows its share and moves by a step", () => {
  render(<ThemePrefs />);
  expect(screen.getByText("30%")).toBeDefined();
  fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowRight" });
  expect(readPrefs().theme.volume).toBeCloseTo(0.35);
  expect(screen.getByText("35%")).toBeDefined();
});

test("Reset to defaults puts every setting back", () => {
  setPref("theme", { ...PREF_DEFAULTS.theme, mode: "light", sounds: false });
  render(<ThemePrefs />);
  fireEvent.click(screen.getByRole("button", { name: "Reset to defaults" }));
  expect(readPrefs().theme).toEqual(PREF_DEFAULTS.theme);
});
