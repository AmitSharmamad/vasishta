// The Install tool page: services by name and OpenAPI document, the tool and a dry run, then Install.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { InstallTool } from "@/components/tools/install";

test("the install page asks for services, offers a dry run, and starts empty", () => {
  render(<InstallTool />);
  expect(screen.getByRole("textbox", { name: "Service 1" }).getAttribute("placeholder")).toBe("github");
  expect(screen.getByRole("switch", { name: "Dry run" })).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "Tool" }).textContent).toBe("REST");
  expect(screen.getByText("Nothing installed yet")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Install" })).toBeTruthy();
});
