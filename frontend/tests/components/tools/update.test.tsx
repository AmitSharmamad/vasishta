// The Update tool page: installed services with their new OpenAPI documents, a dry run, then Update.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { UpdateTool } from "@/components/tools/update";

test("the update page asks for new documents and promises the sign-in stays", () => {
  render(<UpdateTool />);
  expect(screen.getByRole("textbox", { name: "OpenAPI document 1" }).getAttribute("placeholder")).toBe("path to its new OpenAPI document");
  expect(screen.getByRole("switch", { name: "Dry run" })).toBeTruthy();
  expect(screen.getByText("Nothing updated yet")).toBeTruthy();
  expect(screen.getByText(/The sign-in and your saved credentials stay as they are/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Update" })).toBeTruthy();
});
