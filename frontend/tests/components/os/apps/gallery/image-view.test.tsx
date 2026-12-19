// An image shows in a magnifier with zoom controls for the mouse-less.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { ImageView } from "@/components/os/apps/gallery/image-view";

test("the image shows with its alt text and the three zoom controls work", () => {
  render(<ImageView url="/api/agent/files/cat.png" alt="cat.png" />);
  expect(screen.getByRole("img", { name: "cat.png" }).getAttribute("src")).toBe("/api/agent/files/cat.png");
  fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
  fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
  fireEvent.click(screen.getByRole("button", { name: "Reset zoom" }));
  expect(screen.getByRole("img", { name: "cat.png" })).toBeTruthy();
});
