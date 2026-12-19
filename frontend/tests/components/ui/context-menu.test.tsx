// A context menu opens on a right click; its items run, tick, pick one and open a submenu.
import { beforeEach, expect, mock, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuPortal,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";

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
    <ContextMenu modal={false}>
      <ContextMenuTrigger>A chat</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuLabel inset>Chat</ContextMenuLabel>
        <ContextMenuGroup>
          <ContextMenuItem inset onSelect={onRename}>
            Rename
            <ContextMenuShortcut>R</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem variant="destructive">Delete</ContextMenuItem>
        </ContextMenuGroup>
        <ContextMenuSeparator />
        <ContextMenuCheckboxItem checked={false} onCheckedChange={onChecked}>
          Pinned
        </ContextMenuCheckboxItem>
        <ContextMenuRadioGroup value="list" onValueChange={onPick}>
          <ContextMenuRadioItem value="list">List</ContextMenuRadioItem>
          <ContextMenuRadioItem value="grid">Grid</ContextMenuRadioItem>
        </ContextMenuRadioGroup>
        <ContextMenuSub open>
          <ContextMenuSubTrigger inset>Move to</ContextMenuSubTrigger>
          <ContextMenuPortal>
            <ContextMenuSubContent>
              <ContextMenuItem onSelect={onArchive}>Archive</ContextMenuItem>
            </ContextMenuSubContent>
          </ContextMenuPortal>
        </ContextMenuSub>
      </ContextMenuContent>
    </ContextMenu>,
  );
  const trigger = screen.getByText("A chat");
  fireEvent.pointerDown(trigger, { button: 2 });
  fireEvent.contextMenu(trigger);
}

test("a right click opens the menu, its submenu beside it, with its label, items, shortcut and rule", () => {
  renderMenu({});
  expect(screen.getAllByRole("menu").length).toBe(2);
  expect(screen.getByText("Chat").getAttribute("data-inset")).toBe("true");
  expect(screen.getByText("R").getAttribute("data-slot")).toBe("context-menu-shortcut");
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

test("an open submenu sits beside its row and its item runs", () => {
  const archived = mock(() => {});
  renderMenu({ onArchive: archived });
  expect(screen.getByRole("menuitem", { name: "Move to" }).getAttribute("data-state")).toBe("open");
  fireEvent.click(screen.getByRole("menuitem", { name: "Archive" }));
  expect(archived).toHaveBeenCalledTimes(1);
});
