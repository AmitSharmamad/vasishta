// The REST tool page: find an operation, fill the request line and its parts, see the response.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { RestTool } from "@/components/tools/rest";

test("the rest page starts on GET with an empty endpoint and no response", () => {
  render(<RestTool />);
  expect(screen.getByRole("combobox", { name: "Method" }).textContent).toBe("GET");
  expect(screen.getByRole("textbox", { name: "Endpoint" }).getAttribute("placeholder")).toBe("/repos/{owner}/{repo}/pulls");
  expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
  expect(screen.getByText("No response yet")).toBeTruthy();
});

test("the request parts open on Path, and Body shows the body box", () => {
  render(<RestTool />);
  expect(screen.getByRole("textbox", { name: "Placeholder 1" })).toBeTruthy();
  const body = screen.getByRole("tab", { name: "Body" });
  fireEvent.mouseDown(body, { button: 0 });
  expect(screen.getByRole("textbox", { name: "Body" })).toBeTruthy();
});
