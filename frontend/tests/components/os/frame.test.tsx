// The frame every window wears: its places down the side, then the filter, the sort and Grid/List, each written to the window's address.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { FRAMES } from "@/components/os/apps";
import { WindowFrame } from "@/components/os/frame";
import { DesktopOpen } from "@/components/os/open";
import { router, routerState } from "../../next";

function at(path: string, search = "") {
  routerState.pathname = path;
  routerState.search = search;
}

function sidebar() {
  return screen.getAllByRole("navigation", { name: "Places" })[0]!;
}

test("a window with no frame is its content alone", () => {
  render(<WindowFrame frame={null}>the page</WindowFrame>);
  expect(screen.getByText("the page")).toBeTruthy();
  expect(screen.queryByRole("navigation")).toBeNull();
});

test("an app's places run down the side, the one it is at lit, and a place is an address", () => {
  at("/memories", "place=fact");
  render(<WindowFrame frame={FRAMES.memories!}>list</WindowFrame>);
  const facts = within(sidebar()).getByRole("button", { name: "Facts" });
  expect(facts.getAttribute("aria-current")).toBe("page");
  fireEvent.click(within(sidebar()).getByRole("button", { name: "Procedures" }));
  expect(router.pushed).toEqual(["/memories?place=procedure"]);
});

test("a place followed keeps a view other than the app's own", () => {
  at("/memories", "view=list");
  render(<WindowFrame frame={FRAMES.memories!}>list</WindowFrame>);
  fireEvent.click(within(sidebar()).getByRole("button", { name: "Facts" }));
  expect(router.pushed).toEqual(["/memories?place=fact&view=list"]);
});

test("Grid and List write the view, the app's own one dropped from the address", () => {
  at("/memories", "q=tea");
  render(<WindowFrame frame={FRAMES.memories!}>list</WindowFrame>);
  const views = screen.getByRole("group", { name: "View" });
  expect(within(views).getByRole("button", { name: "Grid" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(within(views).getByRole("button", { name: "List" }));
  fireEvent.click(within(views).getByRole("button", { name: "Grid" }));
  expect(router.pushed).toEqual(["/memories?q=tea&view=list", "/memories?q=tea"]);
});

test("the filter writes the app's query once the typing settles", async () => {
  at("/memories");
  render(<WindowFrame frame={FRAMES.memories!}>list</WindowFrame>);
  fireEvent.change(screen.getByRole("textbox", { name: "Filter" }), { target: { value: " tea " } });
  expect(router.pushed).toEqual([]);
  await waitFor(() => expect(router.pushed).toEqual(["/memories?q=tea"]));
});

test("the sort names its order and writes another to the address", () => {
  at("/memories", "sort=az");
  render(<WindowFrame frame={FRAMES.memories!}>list</WindowFrame>);
  const sort = screen.getByRole("button", { name: "Sort: A to Z" });
  fireEvent.pointerDown(sort, { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Most used" }));
  expect(router.pushed).toEqual(["/memories"]);
});

test("at a Library place the side lists every place, and a row across the top does too", () => {
  at("/sandbox");
  render(<WindowFrame frame={FRAMES.sandbox!}>files</WindowFrame>);
  const [side, row] = screen.getAllByRole("navigation", { name: "Places" });
  expect(within(side!).getByRole("button", { name: "Sandbox" }).getAttribute("aria-current")).toBe("page");
  fireEvent.click(within(side!).getByRole("button", { name: "Webhooks" }));
  fireEvent.click(within(row!).getByRole("button", { name: "Applications" }));
  expect(router.pushed).toEqual(["/webhooks", "/applications"]);
});

test("a place's menu opens it in a new window on the desktop", () => {
  at("/sandbox");
  const opened: [string, boolean][] = [];
  render(
    <DesktopOpen.Provider value={(href, fresh) => opened.push([href, fresh])}>
      <WindowFrame frame={FRAMES.sandbox!}>files</WindowFrame>
    </DesktopOpen.Provider>,
  );
  fireEvent.contextMenu(within(sidebar()).getByRole("button", { name: "Webhooks" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Open in new window" }));
  expect(opened).toEqual([["/webhooks", true]]);
});

test("a window kept in its home app keeps the home's places down the side, the toolbar the page's own", () => {
  at("/clock");
  render(<WindowFrame frame={FRAMES.memories!}>timers</WindowFrame>);
  expect(within(sidebar()).getByRole("button", { name: "Facts" })).toBeTruthy();
  expect(screen.getByRole("group", { name: "View" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Most used" })).toBeNull();
  fireEvent.click(within(sidebar()).getByRole("button", { name: "All memories" }));
  expect(router.pushed).toEqual(["/memories"]);
});

test("kept in its home app, a page with places of its own shows them on the toolbar", () => {
  at("/store", "show=apps");
  render(<WindowFrame frame={FRAMES.memories!}>apps</WindowFrame>);
  const show = screen.getByRole("group", { name: "Show" });
  expect(within(show).getByRole("button", { name: "Apps" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(within(show).getByRole("button", { name: "Games" }));
  expect(router.pushed).toEqual(["/store?show=games"]);
});

test("one record has no toolbar", () => {
  at("/webhooks/12");
  render(<WindowFrame frame={FRAMES.webhooks!}>one webhook</WindowFrame>);
  expect(screen.queryByRole("textbox", { name: "Filter" })).toBeNull();
  expect(screen.queryByRole("group", { name: "View" })).toBeNull();
});

test("a thing shown full-bleed drops the side and the toolbar", () => {
  at("/gallery", "item=x");
  render(<WindowFrame frame={FRAMES.gallery!}>one picture</WindowFrame>);
  expect(screen.queryByRole("navigation")).toBeNull();
  expect(screen.getByText("one picture")).toBeTruthy();
});

test("a space after the words asks for nothing again", async () => {
  at("/memories", "q=tea");
  render(<WindowFrame frame={FRAMES.memories!}>list</WindowFrame>);
  fireEvent.change(screen.getByRole("textbox", { name: "Filter" }), { target: { value: "tea " } });
  await new Promise((done) => setTimeout(done, 400));
  expect(router.pushed).toEqual([]);
});

test("a filter cleared in the address clears the box", () => {
  at("/memories", "q=tea");
  const shown = render(<WindowFrame frame={FRAMES.memories!}>list</WindowFrame>);
  at("/memories");
  shown.rerender(<WindowFrame frame={FRAMES.memories!}>another list</WindowFrame>);
  expect((screen.getByRole("textbox", { name: "Filter" }) as HTMLInputElement).value).toBe("");
});
