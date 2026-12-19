// The right-click menu: its items in order, rules only between items, a submenu, a confirm before a destructive item, and the browser's own menu over fields.
import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { Menu, copyItem, type MenuItem } from "@/components/app/menu";

beforeEach(() => {
  if (globalThis.ResizeObserver === undefined) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

afterEach(() => {
  mock.restore();
});

function openMenu(target: HTMLElement) {
  fireEvent.pointerDown(target, { button: 2 });
  fireEvent.contextMenu(target);
}

test("a right click opens the items, a rule only between them, and a click runs one", () => {
  const opened = mock(() => {});
  const items: MenuItem[] = ["rule", { label: "Open", onSelect: opened, primary: true, keys: "Enter" }, "rule", "rule", { label: "Rename", onSelect: () => {} }, "rule"];
  render(
    <Menu items={items} label="Chat actions">
      <div>A chat</div>
    </Menu>,
  );
  openMenu(screen.getByText("A chat"));
  expect(screen.getByRole("menu", { name: "Chat actions" })).toBeTruthy();
  expect(screen.getAllByRole("separator").length).toBe(1);
  expect(screen.getByText("Enter")).toBeTruthy();
  const open = screen.getByRole("menuitem", { name: /Open/ });
  expect(open.className).toContain("font-semibold");
  fireEvent.click(open);
  expect(opened).toHaveBeenCalledTimes(1);
});

test("a list of nothing but rules leaves the element as it is", () => {
  const { container } = render(
    <Menu items={["rule"]}>
      <div>Bare</div>
    </Menu>,
  );
  expect(container.innerHTML).toBe("<div>Bare</div>");
});

test("a destructive item that asks first runs only after the confirm", async () => {
  const forgot = mock(() => {});
  const items: MenuItem[] = [
    { label: "Forget…", onSelect: forgot, danger: true, confirm: { title: "Forget this memory?", body: "It cannot be brought back." } },
  ];
  render(
    <Menu items={items}>
      <div>A memory</div>
    </Menu>,
  );
  openMenu(screen.getByText("A memory"));
  const forget = screen.getByRole("menuitem", { name: "Forget…" });
  expect(forget.getAttribute("data-variant")).toBe("destructive");
  fireEvent.click(forget);
  const dialog = await screen.findByRole("alertdialog");
  expect(dialog.textContent).toContain("It cannot be brought back.");
  expect(forgot).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Forget" }));
  expect(forgot).toHaveBeenCalledTimes(1);
});

test("Cancel in the confirm closes it without running the item", async () => {
  const forgot = mock(() => {});
  const items: MenuItem[] = [{ label: "Delete", onSelect: forgot, confirm: { title: "Delete it?", body: "Gone for good." } }];
  render(
    <Menu items={items}>
      <div>A file</div>
    </Menu>,
  );
  openMenu(screen.getByText("A file"));
  fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
  fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(forgot).not.toHaveBeenCalled();
});

test("an item holding items opens them as a submenu", async () => {
  const picked = mock(() => {});
  const items: MenuItem[] = [{ label: "Move to", items: [{ label: "Archive", onSelect: picked }] }];
  render(
    <Menu items={items}>
      <div>A note</div>
    </Menu>,
  );
  openMenu(screen.getByText("A note"));
  const move = screen.getByRole("menuitem", { name: "Move to" });
  fireEvent.keyDown(move, { key: "ArrowRight" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Archive" }));
  expect(picked).toHaveBeenCalledTimes(1);
});

test("over a field the browser keeps its own menu", () => {
  render(
    <Menu items={[{ label: "Open", onSelect: () => {} }]}>
      <div>
        <input aria-label="Name" />
      </div>
    </Menu>,
  );
  openMenu(screen.getByLabelText("Name"));
  expect(screen.queryByRole("menu")).toBeNull();
});

test("outside the part `only` allows the browser keeps its own menu", () => {
  render(
    <Menu items={[{ label: "Open", onSelect: () => {} }]} only={(target) => target.hasAttribute("data-handle")}>
      <div>
        <span data-handle>Handle</span>
        <span>Elsewhere</span>
      </div>
    </Menu>,
  );
  openMenu(screen.getByText("Elsewhere"));
  expect(screen.queryByRole("menu")).toBeNull();
  openMenu(screen.getByText("Handle"));
  expect(screen.getByRole("menu")).toBeTruthy();
});

test("Shift F10 over a field decides for the browser's menu too", () => {
  render(
    <Menu items={[{ label: "Open", onSelect: () => {} }]}>
      <div>
        <textarea aria-label="Body" />
      </div>
    </Menu>,
  );
  const field = screen.getByLabelText("Body");
  fireEvent.keyDown(field, { key: "F10", shiftKey: true });
  fireEvent.contextMenu(field);
  expect(screen.queryByRole("menu")).toBeNull();
});

test("a copy item copies its text and says what was copied", async () => {
  const written = spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  const success = spyOn(toast, "success").mockImplementation(() => 1);
  await act(async () => copyItem("Copy link", "https://example.test/x").onSelect());
  expect(written).toHaveBeenCalledWith("https://example.test/x");
  await waitFor(() => expect(success).toHaveBeenCalledWith("Link copied"));
});

test("a copy item names the thing itself when its label has no Copy in front", async () => {
  spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  const success = spyOn(toast, "success").mockImplementation(() => 1);
  await act(async () => copyItem("Id", "42").onSelect());
  await waitFor(() => expect(success).toHaveBeenCalledWith("Id copied"));
});

test("a refused clipboard says the copy failed", async () => {
  spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
  const failed = spyOn(toast, "error").mockImplementation(() => 1);
  await act(async () => copyItem("Copy id", "42").onSelect());
  await waitFor(() => expect(failed).toHaveBeenCalledWith("Couldn't copy — the clipboard was refused"));
});
