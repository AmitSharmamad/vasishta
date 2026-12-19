// A sheet slides in from the side it is given, with its title, words and close buttons.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

test("the trigger opens a sheet on the right and its corner button closes it", async () => {
  render(
    <Sheet>
      <SheetTrigger>Filters</SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription>Narrow the list.</SheetDescription>
        </SheetHeader>
        <SheetFooter>
          <SheetClose>Apply</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Filters" }));
  const sheet = screen.getByRole("dialog", { name: "Filters" });
  expect(sheet.className).toContain("right-0");
  expect(sheet.textContent).toContain("Narrow the list.");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("each side places the sheet on that edge, without a corner button when asked", () => {
  const sides = [
    ["left", "left-0"],
    ["top", "top-0"],
    ["bottom", "bottom-0"],
  ] as const;
  for (const [side, edge] of sides) {
    const { unmount } = render(
      <Sheet defaultOpen>
        <SheetContent side={side} showCloseButton={false}>
          <SheetTitle>Panel</SheetTitle>
          <SheetDescription>On the {side}.</SheetDescription>
        </SheetContent>
      </Sheet>,
    );
    expect(screen.getByRole("dialog", { name: "Panel" }).className).toContain(edge);
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    unmount();
  }
});
