// A dropdown menu opens from its button; its items run, tick, pick one and open a submenu.
import { beforeEach, expect, mock, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

beforeEach(() => {
  if (globalThis.ResizeObserver === undefined) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

type Handlers = {
  onRename?: () => void;
  onChecked?: (checked: boolean) => void;
  onPick?: (value: string) => void;
  onArchive?: () => void;
};

function renderMenu({ onRename, onChecked, onPick, onArchive }: Handlers) {
  render(
    <DropdownMenu>
      <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel inset>Chat</DropdownMenuLabel>
        <DropdownMenuGroup>
          <DropdownMenuItem inset onSelect={onRename}>
            Rename
            <DropdownMenuShortcut>R</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem checked={false} onCheckedChange={onChecked}>
          Pinned
        </DropdownMenuCheckboxItem>
        <DropdownMenuRadioGroup value="list" onValueChange={onPick}>
          <DropdownMenuRadioItem value="list">List</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="grid">Grid</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger inset>Move to</DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent>
              <DropdownMenuItem onSelect={onArchive}>Archive</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>,
  );
  fireEvent.keyDown(screen.getByRole("button", { name: "Actions" }), { key: "Enter" });
}

test("the button opens the menu with its label, items, shortcut and rule", () => {
  renderMenu({});
  expect(screen.getByRole("menu")).toBeTruthy();
  expect(screen.getByText("Chat").getAttribute("data-inset")).toBe("true");
  expect(screen.getByText("R").getAttribute("data-slot")).toBe("dropdown-menu-shortcut");
  expect(screen.getByRole("menuitem", { name: "Delete" }).getAttribute("data-variant")).toBe("destructive");
  expect(screen.getByRole("separator")).toBeTruthy();
});

test("choosing an item runs it", () => {
  const renamed = mock(() => {});
  renderMenu({ onRename: renamed });
  fireEvent.click(screen.getByRole("menuitem", { name: /Rename/ }));
  expect(renamed).toHaveBeenCalledTimes(1);
});

test("a tick item reports it is now ticked", () => {
  const checked = mock((value: boolean) => value);
  renderMenu({ onChecked: checked });
  fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Pinned" }));
  expect(checked).toHaveBeenCalledWith(true);
});

test("a pick-one item reports the value picked, and the current one is ticked", () => {
  const picked = mock((value: string) => value);
  renderMenu({ onPick: picked });
  expect(screen.getByRole("menuitemradio", { name: "List" }).getAttribute("aria-checked")).toBe("true");
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Grid" }));
  expect(picked).toHaveBeenCalledWith("grid");
});

test("the submenu opens from its row and its item runs", async () => {
  const archived = mock(() => {});
  renderMenu({ onArchive: archived });
  fireEvent.keyDown(screen.getByRole("menuitem", { name: "Move to" }), { key: "ArrowRight" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Archive" }));
  expect(archived).toHaveBeenCalledTimes(1);
});
