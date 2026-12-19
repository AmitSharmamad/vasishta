// Light or dark and motion on the whole page, kept in step with the choice and left in cookies for the next page.
import { afterEach, expect, spyOn, test } from "bun:test";
import { render } from "@testing-library/react";
import { Appearance, stillness } from "@/lib/appearance";
import { PREF_DEFAULTS, setPref } from "@/lib/prefs";

afterEach(() => {
  setPref("theme", PREF_DEFAULTS.theme);
  delete document.documentElement.dataset.motion;
  delete document.documentElement.dataset.mode;
});

test("the chosen mode and motion land on the page and in its cookies", () => {
  setPref("theme", { ...PREF_DEFAULTS.theme, mode: "light", motion: "reduce" });
  render(<Appearance />);
  expect(document.documentElement.dataset.mode).toBe("light");
  expect(document.documentElement.dataset.motion).toBe("reduce");
  expect(document.cookie).toContain("light");
  expect(stillness()).toBe(true);
});

test("on system the mode follows what the system prefers", () => {
  const listeners: string[] = [];
  using media = spyOn(window, "matchMedia").mockReturnValue({
    matches: true,
    addEventListener: (name: string) => listeners.push(`add ${name}`),
    removeEventListener: (name: string) => listeners.push(`remove ${name}`),
  } as unknown as MediaQueryList);
  setPref("theme", { ...PREF_DEFAULTS.theme, mode: "system" });
  const { unmount } = render(<Appearance />);
  expect(document.documentElement.dataset.mode).toBe("dark");
  expect(document.documentElement.dataset.motion).toBeUndefined();
  unmount();
  expect(listeners).toEqual(["add change", "remove change"]);
  media.mockRestore();
});
