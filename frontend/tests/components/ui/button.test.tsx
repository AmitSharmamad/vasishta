// A button runs its click, says its variant and size, and can wear its child's element.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { Button, buttonVariants } from "@/components/ui/button";

test("a click runs the button's action", () => {
  let clicks = 0;
  render(
    <Button variant="outline" size="sm" onClick={() => (clicks += 1)}>
      Save
    </Button>,
  );
  const button = screen.getByRole("button", { name: "Save" });
  fireEvent.click(button);
  expect(clicks).toBe(1);
  expect(button.getAttribute("data-variant")).toBe("outline");
  expect(button.getAttribute("data-size")).toBe("sm");
});

test("a button asked to be its child becomes the link", () => {
  render(
    <Button asChild>
      <a href="/home">Home</a>
    </Button>,
  );
  expect(screen.getByRole("link", { name: "Home" }).getAttribute("data-slot")).toBe("button");
});

test("the variants give a class list", () => {
  expect(buttonVariants({ size: "icon" })).toContain("size-8");
});
