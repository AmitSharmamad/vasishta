// The tools page: the tools the user can run by hand, in two groups.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import ToolsPage from "@/app/tools/page";

test("the tools show in their groups, each opening its own page", () => {
  render(<ToolsPage />);
  expect(screen.getByRole("heading", { name: "Services" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Sandbox" })).toBeTruthy();
  const hrefs = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
  expect(hrefs).toContain("/tools/rest");
  expect(hrefs).toContain("/tools/python");
});
