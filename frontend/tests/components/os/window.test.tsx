// One window on the desktop: a page drawn under a title bar with its own address and history, that snaps, hides and closes.
import "@/components/os/apps";
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Route } from "@/components/os/links";
import type { Snap } from "@/components/os/snap-layouts";
import { OsWindow, appKeyOf } from "@/components/os/window";
import { answer, asked, json } from "../../fetch";

beforeEach(() => {
  document.documentElement.dataset.motion = "reduce";
});

afterEach(() => {
  delete document.documentElement.dataset.motion;
});

type Seen = { titles: string[]; places: string[]; snaps: Snap[]; left: [Route, boolean, string][]; said: string[] };

type Props = Partial<React.ComponentProps<typeof OsWindow>>;

function windowAt(start: string, props: Props = {}) {
  const seen: Seen = { titles: [], places: [], snaps: [], left: [], said: [] };
  const all: React.ComponentProps<typeof OsWindow> = {
    start,
    z: 1,
    hidden: false,
    place: 1,
    windowKey: "w1",
    tiles: false,
    focused: true,
    onFocus: () => seen.said.push("focus"),
    onTitle: (title) => seen.titles.push(title),
    onName: () => {},
    onShows: () => {},
    onPlace: (href) => seen.places.push(href),
    onSnap: (snap) => seen.snaps.push(snap),
    onSpot: () => {},
    onSize: () => {},
    onHide: () => seen.said.push("hide"),
    onClose: () => seen.said.push("close"),
    onLeave: (route, fresh, key) => seen.left.push([route, fresh, key]),
    ...props,
  };
  const view = render(<OsWindow {...all} />);
  const rerender = (more: Props) => view.rerender(<OsWindow {...all} {...more} />);
  return { seen, rerender };
}

function pathBar() {
  return screen.getByRole("navigation", { name: "Path" });
}

function linkInBody(href: string): HTMLAnchorElement {
  const link = document.createElement("a");
  link.href = href;
  document.querySelector("[data-os-window-body]")!.append(link);
  return link;
}

test("an address no window shows offers to open it in a new tab", async () => {
  const { seen } = windowAt("/nowhere");
  expect(await screen.findByText("This page doesn’t open in a window")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open in a new tab" }).getAttribute("href")).toBe("/nowhere");
  expect(screen.getByRole("region", { name: "Window" })).toBeTruthy();
  expect(seen.places).toEqual(["/nowhere"]);
  expect(seen.snaps).toEqual(["free"]);
});

test("a page shown names the window, and its title reaches the desktop", async () => {
  const { seen } = windowAt("/apps/zebra");
  expect(await screen.findByText("No app named zebra is installed.")).toBeTruthy();
  expect(screen.getByRole("region", { name: "App" })).toBeTruthy();
  await waitFor(() => expect(seen.titles).toEqual(["App"]));
  expect(within(pathBar()).getByRole("button", { name: "Zebra" }).getAttribute("aria-current")).toBe("page");
});

test("a page that cannot be read says so, and Try again reads it again", async () => {
  windowAt("/memories");
  expect(await screen.findByText("Couldn’t open this page")).toBeTruthy();
  const reads = asked.filter((call) => call.url.endsWith("/memories")).length;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(asked.filter((call) => call.url.endsWith("/memories")).length).toBe(reads + 1));
});

test("the path bar walks up to the app, and Back and Forward walk the window's history", async () => {
  const { seen } = windowAt("/apps/zebra?open=stripes");
  const back = screen.getByRole("button", { name: "Back" });
  const forward = screen.getByRole("button", { name: "Forward" });
  expect(back.hasAttribute("disabled")).toBe(true);
  expect(within(pathBar()).getByRole("button", { name: "stripes" }).getAttribute("aria-current")).toBe("page");
  fireEvent.click(within(pathBar()).getByRole("button", { name: "Zebra" }));
  await waitFor(() => expect(seen.places.at(-1)).toBe("/apps/zebra"));
  fireEvent.click(back);
  await waitFor(() => expect(seen.places.at(-1)).toBe("/apps/zebra?open=stripes"));
  fireEvent.click(forward);
  await waitFor(() => expect(seen.places.at(-1)).toBe("/apps/zebra"));
  expect(forward.hasAttribute("disabled")).toBe(true);
});

test("Alt arrows walk the history while the window has the focus", async () => {
  const { seen } = windowAt("/apps/zebra?open=stripes");
  fireEvent.keyDown(window, { key: "ArrowUp", altKey: true });
  await waitFor(() => expect(seen.places.at(-1)).toBe("/apps/zebra"));
  fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });
  await waitFor(() => expect(seen.places.at(-1)).toBe("/apps/zebra?open=stripes"));
  fireEvent.keyDown(window, { key: "ArrowRight", altKey: true });
  await waitFor(() => expect(seen.places.at(-1)).toBe("/apps/zebra"));
  fireEvent.keyDown(window, { key: "ArrowDown", altKey: true });
  fireEvent.keyDown(window, { key: "ArrowLeft" });
  expect(seen.places.at(-1)).toBe("/apps/zebra");
});

test("the desktop sends the window to an address in place", async () => {
  const { seen, rerender } = windowAt("/apps/zebra");
  rerender({ goTo: { href: "/apps/zebra?open=mane", n: 1 } });
  await waitFor(() => expect(seen.places.at(-1)).toBe("/apps/zebra?open=mane"));
});

test("a link to the window's own app walks there; another app's, a chat's, or a fresh one goes to the desktop", async () => {
  const { seen } = windowAt("/apps/zebra");
  linkInBody("/apps/zebra?open=tail").click();
  await waitFor(() => expect(seen.places.at(-1)).toBe("/apps/zebra?open=tail"));
  linkInBody("/clock").click();
  linkInBody("/chat/abc").click();
  linkInBody("/apps/zebra").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }));
  expect(seen.left).toEqual([
    [{ kind: "window", href: "/clock" }, false, "w1"],
    [{ kind: "chat", chat: "abc", hash: "" }, false, "w1"],
    [{ kind: "window", href: "/apps/zebra" }, true, "w1"],
  ]);
});

test("a double click on the title bar fills the desktop, and another floats it again", async () => {
  const { seen } = windowAt("/apps/zebra");
  const bar = document.querySelector("[data-os-titlebar]")!;
  fireEvent.doubleClick(bar);
  await waitFor(() => expect(seen.snaps.at(-1)).toBe("max"));
  expect(document.querySelector("[data-os-resize]")).toBeNull();
  fireEvent.doubleClick(bar);
  await waitFor(() => expect(seen.snaps.at(-1)).toBe("free"));
});

test("Chats opens filling the desktop", () => {
  const { seen } = windowAt("/chats");
  expect(seen.snaps).toEqual(["max"]);
});

test("Minimise hides the window and Close closes it", async () => {
  const { seen } = windowAt("/apps/zebra");
  fireEvent.click(screen.getByRole("button", { name: "Minimise" }));
  await waitFor(() => expect(seen.said).toEqual(["hide"]));
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(seen.said).toEqual(["hide", "close"]);
});

test("closing the last Chats window only hides it", async () => {
  const { seen } = windowAt("/chats");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(seen.said).toEqual(["hide"]));
});

test("the title bar's menu reloads, snaps, opens the full page, minimises and closes", async () => {
  const opened = spyOn(window, "open").mockImplementation(() => null);
  const { seen } = windowAt("/apps/zebra");
  const bar = document.querySelector("[data-os-titlebar]")!;
  const pick = (name: string) => {
    fireEvent.contextMenu(bar);
    fireEvent.click(screen.getByRole("menuitem", { name }));
  };
  pick("Left half");
  await waitFor(() => expect(seen.snaps.at(-1)).toBe("left"));
  pick("Open as full page");
  expect(opened).toHaveBeenCalledWith("/apps/zebra", "_blank", "noopener");
  pick("Reload");
  pick("Minimise");
  await waitFor(() => expect(seen.said).toEqual(["hide"]));
  pick("Close");
  expect(seen.said).toEqual(["hide", "close"]);
  opened.mockRestore();
});

test("after a walk the title bar's menu offers Back, then Forward", async () => {
  const { seen } = windowAt("/apps/zebra?open=stripes");
  fireEvent.click(within(pathBar()).getByRole("button", { name: "Zebra" }));
  await waitFor(() => expect(seen.places.at(-1)).toBe("/apps/zebra"));
  const bar = document.querySelector("[data-os-titlebar]")!;
  fireEvent.contextMenu(bar);
  fireEvent.click(screen.getByRole("menuitem", { name: "Back" }));
  await waitFor(() => expect(seen.places.at(-1)).toBe("/apps/zebra?open=stripes"));
  fireEvent.contextMenu(bar);
  fireEvent.click(screen.getByRole("menuitem", { name: "Forward" }));
  await waitFor(() => expect(seen.places.at(-1)).toBe("/apps/zebra"));
});

test("dragged to an edge, the title bar shows where the window will land and lets it go there", async () => {
  const { seen } = windowAt("/apps/zebra");
  const bar = document.querySelector<HTMLElement>("[data-os-titlebar]")!;
  fireEvent.pointerDown(bar, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
  fireEvent.pointerMove(bar, { pointerId: 1, clientX: 100, clientY: 100 });
  expect(screen.getByText("Beside the chat")).toBeTruthy();
  fireEvent.pointerUp(bar, { pointerId: 1, clientX: 100, clientY: 100 });
  await waitFor(() => expect(seen.snaps.at(-1)).toBe("right"));
});

test("a press on a title bar button is no drag", () => {
  const { seen } = windowAt("/apps/zebra");
  fireEvent.pointerDown(screen.getByRole("button", { name: "Back" }), { button: 0, pointerId: 1 });
  fireEvent.pointerMove(document.querySelector("[data-os-titlebar]")!, { pointerId: 1 });
  expect(seen.snaps).toEqual(["free"]);
});

test("the corner sizes a free window", () => {
  windowAt("/apps/zebra");
  const corner = document.querySelector<HTMLElement>("[data-os-resize]")!;
  fireEvent.pointerDown(corner, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
  fireEvent.pointerMove(corner, { pointerId: 1, clientX: 500, clientY: 400 });
  fireEvent.pointerUp(corner, { pointerId: 1 });
  const box = screen.getByRole("region", { name: "Window" });
  expect(box.style.width).toBe("500px");
  expect(box.style.height).toBe("400px");
});

test("a window the agent works in says so, and Stop ends its chat's turn", () => {
  const said: string[] = [];
  windowAt("/apps/zebra", { docked: true, agent: "working", onStop: () => said.push("stop") });
  expect(screen.getByText("Vasishta is working")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Stop" }));
  expect(said).toEqual(["stop"]);
  expect(screen.queryByRole("button", { name: /^Maximise/ })).toBeNull();
});

test("a window the agent waits in says it waits for you", () => {
  windowAt("/apps/zebra", { docked: true, agent: "waiting" });
  expect(screen.getByText("Waiting for you")).toBeTruthy();
});

test("a window the user has taken says so, and Give back returns it", () => {
  const said: string[] = [];
  windowAt("/apps/zebra", { docked: true, taken: true, onGive: () => said.push("give") });
  expect(screen.getByText("You have it")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Give back" }));
  expect(said).toEqual(["give"]);
});

test("a window among tiles takes its place and has no corner; a click it waits on is ringed", () => {
  windowAt("/apps/zebra", { tiles: true, tile: { left: "10px", top: "20px" }, asked: { x: 30, y: 40 } });
  const box = screen.getByRole("region", { name: "Window" });
  expect(box.style.left).toBe("10px");
  expect(document.querySelector("[data-os-resize]")).toBeNull();
  const ring = box.querySelector<HTMLElement>(".ring-accent")!;
  expect(ring.style.left).toBe("30px");
});

test("with motion on, Minimise lands even when no flight runs to a tile", async () => {
  delete document.documentElement.dataset.motion;
  const { seen } = windowAt("/apps/zebra");
  fireEvent.click(screen.getByRole("button", { name: "Minimise" }));
  await waitFor(() => expect(seen.said).toEqual(["hide"]));
});

test("with motion on and a dock tile, the window flies into it and back", async () => {
  delete document.documentElement.dataset.motion;
  const dock = document.createElement("nav");
  dock.setAttribute("data-os-dock", "");
  dock.innerHTML = `<span data-dock-tile data-dock-temporary data-app="zebra"></span>`;
  document.body.append(dock);
  const { seen, rerender } = windowAt("/apps/zebra");
  rerender({ hidden: true });
  rerender({ hidden: false });
  fireEvent.click(screen.getByRole("button", { name: "Minimise" }));
  await waitFor(() => expect(seen.said).toEqual(["hide"]), { timeout: 1000 });
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(seen.said).toEqual(["hide", "close"]), { timeout: 1000 });
  dock.remove();
});

test("each address is named for its app's tile", () => {
  expect(appKeyOf("/webhooks/3")).toBe("library");
  expect(appKeyOf("/appearance")).toBe("settings");
  expect(appKeyOf("/monitor")).toBe("system-monitor");
});

test("a page answered by the server is drawn in the window", async () => {
  answer("GET /apps", json([{ name: "zebra", origin: "package", entry: null, description: "", opens: [], default_for: [], control: null, version: null, updated_at: "" }]));
  windowAt("/apps/zebra");
  expect(await screen.findByText("No app named zebra is installed.")).toBeTruthy();
});
