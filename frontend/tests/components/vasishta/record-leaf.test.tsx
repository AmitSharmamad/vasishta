// A record page wears one header with its name, its actions and its toolbar over its body; the tagline is no longer drawn.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { RecordLeaf } from "@/components/vasishta/record-leaf";

test("the name, the actions, the toolbar and the body show, the tagline does not", () => {
  render(
    <RecordLeaf name="Memories" tagline="What the agent keeps" actions={<button type="button">New</button>} toolbar={<span>Filter</span>}>
      <p>The rows</p>
    </RecordLeaf>,
  );
  expect(screen.getByRole("heading", { name: "Memories" })).toBeDefined();
  expect(screen.queryByText("What the agent keeps")).toBeNull();
  expect(screen.getByRole("button", { name: "New" })).toBeDefined();
  expect(screen.getByText("Filter")).toBeDefined();
  expect(screen.getByText("The rows")).toBeDefined();
});
