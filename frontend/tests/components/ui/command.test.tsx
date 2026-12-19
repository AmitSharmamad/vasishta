// The command list filters its items as you type, says when nothing matches, and runs the one chosen; the palette holds it in a dialog.
import { beforeEach, expect, mock, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";

beforeEach(() => {
  if (globalThis.ResizeObserver === undefined) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (Element.prototype.scrollIntoView === undefined) {
    Element.prototype.scrollIntoView = () => {};
  }
});

function Items({ onNewChat }: { onNewChat: () => void }) {
  return (
    <>
      <CommandInput placeholder="Type a command" />
      <CommandList>
        <CommandEmpty>No results.</CommandEmpty>
        <CommandGroup heading="Chats">
          <CommandItem onSelect={onNewChat}>
            New chat
            <CommandShortcut>N</CommandShortcut>
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Settings">
          <CommandItem>Appearance</CommandItem>
        </CommandGroup>
      </CommandList>
    </>
  );
}

test("typing narrows the items and a click runs the one chosen", () => {
  const started = mock(() => {});
  render(
    <Command>
      <Items onNewChat={started} />
    </Command>,
  );
  fireEvent.change(screen.getByPlaceholderText("Type a command"), { target: { value: "new" } });
  expect(screen.queryByRole("option", { name: "Appearance" })).toBeNull();
  expect(screen.getByText("N").getAttribute("data-slot")).toBe("command-shortcut");
  fireEvent.click(screen.getByRole("option", { name: /New chat/ }));
  expect(started).toHaveBeenCalledTimes(1);
});

test("a search that matches nothing says so", () => {
  render(
    <Command>
      <Items onNewChat={() => {}} />
    </Command>,
  );
  fireEvent.change(screen.getByPlaceholderText("Type a command"), { target: { value: "zzz" } });
  expect(screen.getByText("No results.")).toBeTruthy();
});

test("the palette opens as a dialog named for screen readers, with a close button", () => {
  render(
    <CommandDialog open>
      <Items onNewChat={() => {}} />
    </CommandDialog>,
  );
  expect(screen.getByRole("dialog", { name: "Command Palette" })).toBeTruthy();
  expect(screen.getByText("Search for a command to run...")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
});
