// The Uninstall tool page: a filter over the installed services and one destructive confirm.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { UninstallTool } from "@/components/tools/uninstall";

test("the uninstall page filters services and has no services yet", () => {
  render(<UninstallTool />);
  expect(screen.getByPlaceholderText("Filter services")).toBeTruthy();
  expect(screen.getByText("No services yet")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Uninstall" })).toBeTruthy();
});
