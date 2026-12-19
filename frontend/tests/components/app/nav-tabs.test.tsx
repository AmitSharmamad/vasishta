// A row of link tabs marks the current one and shows a count or other ink beside a label.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { NavTabs } from "@/components/app/nav-tabs";

test("the current tab is marked as the page and its count is shown", () => {
  render(
    <NavTabs
      label="Lanes"
      tabs={[
        { href: "/a", label: "World", meta: 12, current: true },
        { href: "/b", label: "Life", meta: "new", dimmed: true },
        { href: "/c", label: "Install" },
      ]}
    />,
  );
  expect(screen.getByRole("navigation", { name: "Lanes" })).toBeTruthy();
  const world = screen.getByRole("link", { name: /World/ });
  expect(world.getAttribute("aria-current")).toBe("page");
  expect(world.textContent).toContain("12");
  const life = screen.getByRole("link", { name: /Life/ });
  expect(life.getAttribute("aria-current")).toBeNull();
  expect(life.className).toContain("opacity-60");
  expect(life.textContent).toContain("new");
  expect(screen.getByRole("link", { name: "Install" }).getAttribute("href")).toBe("/c");
});
