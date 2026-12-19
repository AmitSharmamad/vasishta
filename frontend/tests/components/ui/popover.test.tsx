// A popover opens from its trigger and shows its header, title and words.
import { beforeEach, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";

beforeEach(() => {
  if (globalThis.ResizeObserver === undefined) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

test("a click on the trigger opens the popover with its parts", () => {
  render(
    <Popover>
      <PopoverAnchor>
        <span>Anchor</span>
      </PopoverAnchor>
      <PopoverTrigger>Info</PopoverTrigger>
      <PopoverContent>
        <PopoverHeader>
          <PopoverTitle>About</PopoverTitle>
          <PopoverDescription>What this does.</PopoverDescription>
        </PopoverHeader>
      </PopoverContent>
    </Popover>,
  );
  expect(screen.queryByText("About")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Info" }));
  const content = screen.getByRole("dialog");
  expect(content.getAttribute("data-slot")).toBe("popover-content");
  expect(screen.getByText("About").getAttribute("data-slot")).toBe("popover-title");
  expect(screen.getByText("What this does.")).toBeTruthy();
});
