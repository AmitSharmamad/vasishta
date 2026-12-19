// The filter chips link to each choice, mark the one in force, and carry counts.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { FilterChips } from "@/components/vasishta/filter-chips";

test("each chip links to its choice and the active one is marked", () => {
  render(
    <FilterChips
      label="Show"
      options={[
        { value: "all", label: "All", count: 4 },
        { value: "live", label: "Live" },
      ]}
      active="live"
      href={(value) => `/webhooks?show=${value}`}
    />,
  );
  expect(screen.getByRole("group", { name: "Show" })).toBeDefined();
  const all = screen.getByRole("link", { name: /All/ });
  expect(all.getAttribute("href")).toBe("/webhooks?show=all");
  expect(all.textContent).toContain("4");
  expect(all.getAttribute("aria-current")).toBeNull();
  expect(screen.getByRole("link", { name: "Live" }).getAttribute("aria-current")).toBe("true");
});
