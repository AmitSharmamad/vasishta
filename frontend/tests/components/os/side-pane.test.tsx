// A window's side pane: its content, and beside it a pane when there is something to show.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { SidePane } from "@/components/os/side-pane";

test("with something to show, the pane stands beside the content under its label", () => {
  render(
    <SidePane side="The file's details" label="Details">
      The list
    </SidePane>,
  );
  expect(screen.getByText("The list")).toBeTruthy();
  expect(screen.getByRole("complementary", { name: "Details" }).textContent).toBe("The file's details");
});

test("with nothing to show, only the content", () => {
  render(
    <SidePane side={null} label="Details">
      The list
    </SidePane>,
  );
  expect(screen.queryByRole("complementary")).toBeNull();
});
