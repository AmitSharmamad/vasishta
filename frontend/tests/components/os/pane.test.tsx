// The right half of a list window: the record's name, its body, its actions, and a way back to the list.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Pane } from "@/components/os/pane";

test("a pane shows its title, meta, body and footer, and closes to the list", () => {
  render(<Pane title="github" meta="Ready" body="Its documents" footer="Connect" close="/applications" />);
  const pane = screen.getByRole("region", { name: "Service" });
  expect(pane.textContent).toContain("github");
  expect(screen.getByText("Ready")).toBeTruthy();
  expect(screen.getByText("Its documents")).toBeTruthy();
  expect(screen.getByText("Connect")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Close" }).getAttribute("href")).toBe("/applications");
});

test("a pane with no meta or footer shows only its title and body, under its own label", () => {
  render(<Pane title="raga" body="A song app" close="/store" label="Package" />);
  expect(screen.getByRole("region", { name: "Package" }).textContent).toBe("ragaA song app");
});
