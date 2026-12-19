// The settings pages carry their own nav, General then Appearance, the page in view marked; nothing off a settings page.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { SettingsNav, SettingsTabs, isSettingsPath } from "@/components/vasishta/settings-nav";
import { routerState } from "../../next";

test("only the settings pages count as settings", () => {
  expect(isSettingsPath("/admin/settings")).toBe(true);
  expect(isSettingsPath("/appearance")).toBe(true);
  expect(isSettingsPath("/memories")).toBe(false);
});

test("the column lists General then Appearance and marks the page in view", () => {
  routerState.pathname = "/admin/settings";
  render(<SettingsNav />);
  const links = screen.getAllByRole("link");
  expect(links.map((link) => link.textContent)).toEqual(["General", "Appearance"]);
  expect(links[0]?.getAttribute("aria-current")).toBe("page");
  expect(links[1]?.getAttribute("aria-current")).toBeNull();
});

test("on a phone the same pages are tabs, and off a settings page there are none", () => {
  routerState.pathname = "/appearance";
  const { unmount } = render(<SettingsTabs />);
  expect(screen.getByRole("link", { name: "Appearance" }).getAttribute("href")).toBe("/appearance");
  unmount();
  routerState.pathname = "/memories";
  const { container } = render(<SettingsTabs />);
  expect(container.innerHTML).toBe("");
});
