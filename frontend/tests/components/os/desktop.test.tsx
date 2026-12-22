// The desktop: the chat as the ground, windows over it, and a bar with the dock, the workspaces, search, the clock and who is signed in.
import "@/components/os/apps";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { handsOf, windows } from "@/atty/windows";
import type { PermissionCall } from "@/lib/permission";
import { showInstall } from "@/lib/installs";
import { showPause, type Pause } from "@/lib/pauses";
import { showElement } from "@/lib/viewer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Desktop } from "@/components/os/desktop";
import { answer, asked, json } from "../../fetch";
import { routerState } from "../../next";

/** The agent's socket, which the test page cannot open: it stays connecting until it is closed. */
class QuietSocket {
  static OPEN = 1;
  readyState = 0;
  onclose: ((event: { code: number }) => void) | null = null;
  send() {}
  close() {
    this.onclose?.({ code: 1000 });
  }
}

const realSocket = globalThis.WebSocket;

beforeEach(() => {
  globalThis.WebSocket = QuietSocket as unknown as typeof WebSocket;
  document.documentElement.dataset.motion = "reduce";
});

afterEach(() => {
  for (const chat of ["abc", "zzz", "qqq"]) showPause(chat, null);
  globalThis.WebSocket = realSocket;
  sessionStorage.clear();
  delete document.documentElement.dataset.motion;
  window.history.replaceState(null, "", "/");
});

function renderDesktop(chat: string | null = null) {
  answer("GET /api/agent/me", json({ name: "amara", username: "amara" }));
  const chats = [{ id: "abc", name: "Tea plans", at: "2026-12-19T10:00:00Z", started: "2026-12-19T09:00:00Z" }];
  return render(
    <TooltipProvider>
      <Desktop chat={chat} chats={chats} unread={0} models={null} prompt={null} />
    </TooltipProvider>,
  );
}

/** A click on a link anywhere on the desktop, as a page would draw it. */
function follow(href: string, init: MouseEventInit = {}) {
  const link = document.createElement("a");
  link.href = href;
  document.querySelector("[data-os-ground]")!.append(link);
  act(() => {
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
  });
  link.remove();
}

function openWindows() {
  return [...document.querySelectorAll<HTMLElement>("[data-os-window]")];
}

function dock() {
  return screen.getByRole("navigation", { name: "Dock" });
}

function press(init: KeyboardEventInit) {
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
  });
}

test("the bar holds the system menu, the first workspace, search, the dock and who is signed in", async () => {
  renderDesktop();
  expect(screen.getByRole("button", { name: "Vasishta menu" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Workspace 1" }).getAttribute("aria-current")).toBe("true");
  expect(screen.getByRole("button", { name: "Search or ask (Ctrl K)" })).toBeTruthy();
  expect(within(dock()).getAllByRole("button").map((tile) => tile.getAttribute("aria-label"))).toEqual(["Chats", "Library", "Terminal", "Settings"]);
  expect(await screen.findByRole("button", { name: "amara, account" })).toBeTruthy();
  expect(document.querySelector("[data-os-ground]")).toBeTruthy();
});

test("a link opens its page in a window, named in the bar, with a button of its own in the dock", async () => {
  renderDesktop();
  follow("/nowhere");
  await waitFor(() => expect(openWindows()).toHaveLength(1));
  expect(openWindows()[0]!.getAttribute("data-window-app")).toBe("nowhere");
  const button = within(dock()).getByRole("button", { name: "nowhere" });
  expect(button.getAttribute("aria-current")).toBe("true");
  expect(windows()[0]).toMatchObject({ app: "nowhere", state: "front", opened_by: "user" });
});

test("the same app's link raises its window and sends it there; a Ctrl click opens another", async () => {
  renderDesktop();
  follow("/apps/zebra");
  await waitFor(() => expect(openWindows()).toHaveLength(1));
  follow("/apps/zebra?open=mane");
  await waitFor(() => expect(within(openWindows()[0]!).getByRole("button", { name: "mane" })).toBeTruthy());
  follow("/apps/zebra", { ctrlKey: true });
  await waitFor(() => expect(openWindows()).toHaveLength(2));
});

test("the Library tile opens the Library's window, and the bar says where you are", async () => {
  renderDesktop();
  fireEvent.click(within(dock()).getByRole("button", { name: "Library" }));
  await waitFor(() => expect(openWindows()).toHaveLength(1));
  expect(openWindows()[0]!.getAttribute("data-window-app")).toBe("library");
  expect(within(dock()).getByRole("button", { name: "Library" }).getAttribute("aria-current")).toBe("true");
  expect(document.querySelector("header p")?.textContent).toBe("Library · Sandbox");
});

test("a window minimised and closed leaves the desktop, and its dock button goes with it", async () => {
  renderDesktop();
  follow("/nowhere");
  await waitFor(() => expect(openWindows()).toHaveLength(1));
  fireEvent.click(within(openWindows()[0]!).getByRole("button", { name: "Minimise" }));
  await waitFor(() => expect(openWindows()[0]!.hidden).toBe(true));
  expect(windows()[0]!.state).toBe("minimised");
  fireEvent.click(within(dock()).getByRole("button", { name: "nowhere" }));
  await waitFor(() => expect(openWindows()[0]!.hidden).toBe(false));
  fireEvent.click(within(openWindows()[0]!).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(openWindows()).toHaveLength(0));
  expect(within(dock()).queryByRole("button", { name: "nowhere" })).toBeNull();
});

test("a press on the bare desktop minimises every window", async () => {
  renderDesktop();
  follow("/nowhere");
  await waitFor(() => expect(openWindows()).toHaveLength(1));
  fireEvent.pointerDown(document.querySelector("[data-os-ground]")!);
  await waitFor(() => expect(openWindows()[0]!.hidden).toBe(true));
});

test("the dock's own tile menu opens, minimises, shows and closes the app's windows", async () => {
  renderDesktop();
  follow("/sandbox");
  follow("/applications", { ctrlKey: true });
  await waitFor(() => expect(openWindows()).toHaveLength(2));
  const tile = within(dock()).getByRole("button", { name: "Library" });
  const pick = (name: string) => {
    fireEvent.contextMenu(tile);
    fireEvent.click(screen.getByRole("menuitem", { name }));
  };
  pick("Minimise");
  await waitFor(() => expect(openWindows().every((one) => one.hidden)).toBe(true));
  pick("Show all windows");
  await waitFor(() => expect(openWindows().every((one) => !one.hidden)).toBe(true));
  pick("New window");
  await waitFor(() => expect(openWindows()).toHaveLength(3));
  pick("Close all windows");
  await waitFor(() => expect(openWindows()).toHaveLength(0));
});

test("a window's own dock button closes that window alone", async () => {
  renderDesktop();
  follow("/nowhere");
  follow("/elsewhere");
  await waitFor(() => expect(openWindows()).toHaveLength(2));
  fireEvent.contextMenu(within(dock()).getByRole("button", { name: "nowhere" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Close" }));
  await waitFor(() => expect(openWindows()).toHaveLength(1));
  fireEvent.contextMenu(within(dock()).getByRole("button", { name: "elsewhere" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Open" }));
  expect(openWindows()).toHaveLength(1);
});

test("Chats' last window only hides when closed, so it comes back as it was", async () => {
  renderDesktop();
  fireEvent.contextMenu(within(dock()).getByRole("button", { name: "Chats" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "New window" }));
  await waitFor(() => expect(openWindows()).toHaveLength(1));
  fireEvent.contextMenu(within(dock()).getByRole("button", { name: "Chats" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Close all windows" }));
  await waitFor(() => expect(openWindows()[0]!.hidden).toBe(true));
});

test("the desktop's own menu opens Files, the apps and shows the desktop", async () => {
  renderDesktop("abc");
  const ground = document.querySelector("[data-os-ground]")!.parentElement!.firstElementChild!;
  const pick = (name: string) => {
    fireEvent.contextMenu(ground);
    fireEvent.click(screen.getByRole("menuitem", { name }));
  };
  pick("Open Files");
  await waitFor(() => expect(openWindows()).toHaveLength(1));
  pick("Show desktop");
  await waitFor(() => expect(openWindows()[0]!.hidden).toBe(true));
  fireEvent.contextMenu(ground);
  expect(screen.getByRole("menuitem", { name: "Review this run" })).toBeTruthy();
  fireEvent.click(screen.getByRole("menuitem", { name: "Apps" }));
  expect(screen.getByRole("textbox", { name: "Search apps" })).toBeTruthy();
});

test("the app grid filters the apps, and Enter opens the first", async () => {
  renderDesktop();
  fireEvent.click(screen.getByRole("button", { name: "Apps" }));
  const filter = screen.getByRole("textbox", { name: "Search apps" });
  const grid = filter.closest<HTMLElement>("[data-os-system]")!;
  expect(within(grid).getByRole("button", { name: "Library" })).toBeTruthy();
  expect(within(grid).queryByRole("button", { name: "Text Editor" })).toBeNull();
  fireEvent.change(filter, { target: { value: "monit" } });
  expect(within(grid).queryByRole("button", { name: "Library" })).toBeNull();
  fireEvent.submit(filter.closest("form")!);
  await waitFor(() => expect(openWindows()[0]!.getAttribute("data-window-app")).toBe("system-monitor"));
  expect(screen.queryByRole("textbox", { name: "Search apps" })).toBeNull();
});

test("an app's menu in the grid opens it in a new window, and a press on the ground closes the grid", async () => {
  renderDesktop();
  fireEvent.click(screen.getByRole("button", { name: "Apps" }));
  fireEvent.contextMenu(screen.getByRole("button", { name: "System Monitor" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "New window" }));
  await waitFor(() => expect(openWindows()).toHaveLength(1));
  fireEvent.click(screen.getByRole("button", { name: "Apps" }));
  const grid = screen.getByRole("textbox", { name: "Search apps" }).closest("[data-os-system]")!;
  fireEvent.pointerDown(grid);
  expect(screen.queryByRole("textbox", { name: "Search apps" })).toBeNull();
});

test("an installed package stands in the grid and leaves through the installer", async () => {
  answer("GET /api/agent/apps", json([{ name: "zebra", origin: "package", entry: "index.html", description: "", opens: [], default_for: [], control: null, version: null, updated_at: "" }]));
  renderDesktop();
  window.dispatchEvent(new Event("vasishta-apps"));
  fireEvent.click(screen.getByRole("button", { name: "Apps" }));
  const tile = await screen.findByRole("button", { name: "Zebra" });
  fireEvent.contextMenu(tile);
  fireEvent.click(screen.getByRole("menuitem", { name: "Uninstall…" }));
  await waitFor(() => expect(openWindows()[0]!.getAttribute("data-window-app")).toBe("installer"));
  answer("GET /api/agent/apps", json([]));
  window.dispatchEvent(new Event("vasishta-apps"));
});

test("the search button and Ctrl K open the spotlight, Escape closes it", () => {
  renderDesktop();
  fireEvent.click(screen.getByRole("button", { name: "Search or ask (Ctrl K)" }));
  expect(screen.getByRole("combobox")).toBeTruthy();
  press({ key: "Escape" });
  expect(screen.queryByRole("combobox")).toBeNull();
  press({ key: "k", ctrlKey: true });
  expect(screen.getByRole("combobox")).toBeTruthy();
  press({ key: "k", ctrlKey: true });
  expect(screen.queryByRole("combobox")).toBeNull();
  press({ key: " ", code: "Space", ctrlKey: true });
  expect(screen.getByRole("combobox")).toBeTruthy();
});

test("Alt 0 opens the app grid and Alt 2 the Library", async () => {
  renderDesktop();
  press({ key: "0", code: "Digit0", altKey: true });
  expect(screen.getByRole("textbox", { name: "Search apps" })).toBeTruthy();
  press({ key: "0", code: "Digit0", altKey: true });
  expect(screen.queryByRole("textbox", { name: "Search apps" })).toBeNull();
  press({ key: "2", code: "Digit2", altKey: true });
  await waitFor(() => expect(openWindows()[0]!.getAttribute("data-window-app")).toBe("library"));
});

test("Alt Tab shows the switcher, and letting go of Alt raises the one picked", async () => {
  renderDesktop();
  follow("/nowhere");
  follow("/elsewhere");
  await waitFor(() => expect(openWindows()).toHaveLength(2));
  press({ key: "Tab", altKey: true });
  const options = screen.getAllByRole("option");
  expect(options).toHaveLength(2);
  expect(options[1]!.getAttribute("aria-selected")).toBe("true");
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "Alt" }));
  });
  expect(screen.queryByRole("listbox", { name: "Windows" })).toBeNull();
  await waitFor(() => expect(windows().find((one) => one.state === "front")?.app).toBe("nowhere"));
});

test("Alt Tab with no windows shows nothing", () => {
  renderDesktop();
  press({ key: "Tab", altKey: true });
  expect(screen.queryByRole("listbox", { name: "Windows" })).toBeNull();
});

test("the lock key locks the desktop", () => {
  renderDesktop();
  press({ key: "l", metaKey: true });
  expect(screen.getByRole("dialog", { name: "Locked" })).toBeTruthy();
});

test("while locked no shortcut reaches the desktop behind", () => {
  renderDesktop();
  press({ key: "l", metaKey: true });
  press({ key: "k", ctrlKey: true });
  expect(screen.queryByRole("combobox")).toBeNull();
});

test("the system menu locks, closes every window and opens About", async () => {
  renderDesktop();
  follow("/nowhere");
  await waitFor(() => expect(openWindows()).toHaveLength(1));
  const pick = (name: string) => {
    fireEvent.pointerDown(screen.getByRole("button", { name: "Vasishta menu" }), { button: 0, ctrlKey: false, pointerType: "mouse" });
    fireEvent.click(screen.getByRole("menuitem", { name }));
  };
  pick("Close all windows");
  await waitFor(() => expect(openWindows()).toHaveLength(0));
  pick("About Vasishta");
  expect(await screen.findByRole("dialog")).toBeTruthy();
});

test("New chat in the bar shows the chat alone on the first workspace", async () => {
  renderDesktop();
  follow("/nowhere");
  await waitFor(() => expect(openWindows()).toHaveLength(1));
  fireEvent.click(screen.getByRole("button", { name: "New chat" }));
  await waitFor(() => expect(openWindows()[0]!.hidden).toBe(true));
});

test("the address the desktop opens on asks for a window, and is cleared", async () => {
  window.history.replaceState(null, "", "/os?open=/nowhere");
  renderDesktop();
  await waitFor(() => expect(openWindows()).toHaveLength(1));
  expect(window.location.search).toBe("");
});

test("the agent's open puts its window in a workspace of its own, and close takes it away", async () => {
  renderDesktop();
  let key: string | null = null;
  act(() => {
    key = handsOf()!.open({ kind: "app", id: "/nowhere", chat: null, by: "chat#abc123" });
  });
  await waitFor(() => expect(screen.getByRole("button", { name: "Workspace 2" })).toBeTruthy());
  expect(windows()[0]).toMatchObject({ id: key, opened_by: "agent" });
  fireEvent.click(screen.getByRole("button", { name: "Workspace 2" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Workspace 2" }).getAttribute("aria-current")).toBe("true"));
  act(() => handsOf()!.close(key!));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Workspace 2" })).toBeNull());
  expect(screen.getByRole("button", { name: "Workspace 1" }).getAttribute("aria-current")).toBe("true");
});

test("the agent raises a window by its key, glances at its workspace, and names what no app opens", async () => {
  renderDesktop();
  follow("/nowhere");
  follow("/elsewhere");
  await waitFor(() => expect(openWindows()).toHaveLength(2));
  const first = windows().find((one) => one.app === "nowhere")!.id;
  let was: string | null = null;
  act(() => {
    was = handsOf()!.raise(first);
  });
  expect(was === first).toBe(false);
  await waitFor(() => expect(windows().find((one) => one.state === "front")?.id).toBe(first));
  act(() => {
    expect(handsOf()!.open({ kind: "window", id: first, chat: null, by: null })).toBe(first);
    expect(handsOf()!.open({ kind: "window", id: "gone", chat: null, by: null })).toBeNull();
    expect(handsOf()!.open({ kind: "file", id: "/files/a.unknownkind", chat: null, by: null })).toBeNull();
    handsOf()!.glance(first);
    handsOf()!.glance(null);
  });
  expect(handsOf()!.raise("gone")).toBe(first);
});

test("the agent's open finds the window for a chat, a memory, a timer and a document", async () => {
  renderDesktop();
  act(() => {
    handsOf()!.open({ kind: "timer", id: "t1", chat: null, by: "chat#a" });
    handsOf()!.open({ kind: "memory", id: "m1", chat: null, by: "chat#a" });
    handsOf()!.open({ kind: "document", id: "d1", chat: null, by: "chat#a" });
    handsOf()!.open({ kind: "message", id: "m2", chat: "abc", by: "chat#a" });
  });
  await waitFor(() => expect(windows()).toHaveLength(4));
  const shows = windows().map((one) => one.shows);
  expect(shows.sort()).toEqual(["chat#abc", "document#d1", "memory#m1", "timer#t1"]);
  expect(windows().every((one) => one.opened_by === "agent")).toBe(true);
});

test("a stop asked in an agent's window ends its chat's turn", async () => {
  answer("POST /api/agent/chats/abc/stop", json({}));
  answer("GET /api/agent/ps", () => new Response(`data: ${JSON.stringify([{ chat: "abc", here: false, parent: null, children: [], asked: "", calls: [], model: null }])}\n\n`, { headers: { "content-type": "text/event-stream" } }));
  renderDesktop();
  act(() => {
    handsOf()!.open({ kind: "app", id: "/nowhere", chat: null, by: "abc" });
  });
  fireEvent.click(await screen.findByRole("button", { name: "Workspace 2, Vasishta is working" }));
  fireEvent.click(await screen.findByRole("button", { name: "Stop" }));
  await waitFor(() => expect(asked.some((call) => call.method === "POST" && call.url.endsWith("/stop"))).toBe(true));
});

test("the dock walks with the arrow keys and grows under the pointer", () => {
  document.documentElement.dataset.motion = "";
  renderDesktop();
  const tiles = within(dock()).getAllByRole("button");
  tiles[0]!.focus();
  fireEvent.keyDown(dock(), { key: "ArrowRight" });
  expect(document.activeElement).toBe(tiles[1]!);
  fireEvent.keyDown(dock(), { key: "End" });
  expect(document.activeElement).toBe(tiles.at(-1)!);
  fireEvent.keyDown(dock(), { key: "Home" });
  expect(document.activeElement).toBe(tiles[0]!);
  fireEvent.keyDown(dock(), { key: "ArrowLeft" });
  expect(document.activeElement).toBe(tiles.at(-1)!);
  fireEvent.pointerMove(dock(), { clientX: 0 });
  const art = dock().querySelector<HTMLElement>("[data-dock-tile]")!;
  expect(art.style.scale).toBe("1.28");
  fireEvent.pointerLeave(dock());
  expect(art.style.scale).toBe("");
});

test("a chat's card waiting on the ground lights the bar, and a click brings the chat forward", async () => {
  renderDesktop();
  follow("/nowhere");
  await waitFor(() => expect(openWindows()).toHaveLength(1));
  const card = document.createElement("div");
  card.className = "gate-arrive";
  card.scrollIntoView = () => {};
  act(() => {
    document.querySelector("[data-os-ground]")!.append(card);
  });
  fireEvent.click(await screen.findByRole("button", { name: "Waiting for you" }));
  await waitFor(() => expect(openWindows()[0]!.hidden).toBe(true));
});

type Viewport = { happyDOM: { setViewport: (size: { width: number }) => void } };

function viewportWidth(width: number) {
  (window as unknown as Viewport).happyDOM.setViewport({ width });
}

test("on a phone the dock is the tab bar: the apps, an opened app's tile, Settings and Apps", async () => {
  viewportWidth(400);
  try {
    renderDesktop();
    const tabs = () => within(dock()).getAllByRole("button").map((tile) => tile.getAttribute("aria-label"));
    expect(tabs()).toEqual(["Chats", "Library", "Terminal", "Settings", "Apps"]);
    follow("/nowhere");
    await waitFor(() => expect(tabs()).toEqual(["Chats", "Library", "Terminal", "nowhere", "Settings", "Apps"]));
    fireEvent.click(within(dock()).getByRole("button", { name: "Apps" }));
    expect(screen.getByRole("textbox", { name: "Search apps" })).toBeTruthy();
    fireEvent.click(within(dock()).getByRole("button", { name: "nowhere" }));
    expect(within(dock()).getByRole("button", { name: "nowhere" }).getAttribute("aria-current")).toBe("true");
  } finally {
    viewportWidth(1024);
  }
});

test("Alt 1 opens Chats, and New chat there opens a new chat in it", async () => {
  renderDesktop();
  press({ key: "1", code: "Digit1", altKey: true });
  await waitFor(() => expect(openWindows()[0]!.getAttribute("data-window-app")).toBe("chats"));
  press({ key: "o", shiftKey: true, ctrlKey: true });
  await waitFor(() => expect(windows()[0]!.state).toBe("front"));
  expect(openWindows()).toHaveLength(1);
});

test("New chat from the keys with no Chats in front begins the ground's chat again", async () => {
  renderDesktop();
  follow("/nowhere");
  await waitFor(() => expect(openWindows()).toHaveLength(1));
  press({ key: "o", shiftKey: true, ctrlKey: true });
  await waitFor(() => expect(openWindows()[0]!.hidden).toBe(true));
});

test("a draft in the desktop's address opens Chats with it", async () => {
  window.history.replaceState(null, "", "/os?draft=hello");
  renderDesktop();
  await waitFor(() => expect(openWindows()[0]?.getAttribute("data-window-app")).toBe("chats"));
});

test("a memory a chat shows opens in its app's window, not on the stage", async () => {
  renderDesktop();
  act(() => showElement("s1", { type: "Memory", props: { id: "m1" } }, { id: "m1", label: "Tea" }));
  await waitFor(() => expect(windows().map((one) => one.shows)).toEqual(["memory#m1"]));
});

function pauseOf(chat: string, calls: PermissionCall[], answers: string[][]): Pause {
  return { chat, shownIn: chat, key: `${chat}-1`, entry: { kind: "permission", calls }, decide: (decisions) => answers.push(decisions) };
}

test("a held call that reaches past the chat opens as a dialog, and Hide tucks it away", async () => {
  const answers: string[][] = [];
  renderDesktop();
  act(() => showPause("abc", pauseOf("abc", [{ tool: "web", args: { service: "brave" }, reaches: true }], answers)));
  expect(await screen.findByRole("heading", { name: "Switch web search to brave?" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Switch" }));
  expect(answers).toEqual([["approve"]]);
  const dialog = screen.getByRole("heading", { name: "Switch web search to brave?" }).closest<HTMLElement>("[role=dialog]")!;
  fireEvent.click(within(dialog).getByRole("button", { name: "Hide" }));
  expect(screen.queryByRole("heading", { name: "Switch web search to brave?" })).toBeNull();
});

test("another chat's question waits in the corner, and Show opens that chat", async () => {
  renderDesktop();
  act(() => showPause("zzz", pauseOf("zzz", [{ tool: "web", args: { service: "brave" } }], [])));
  const corner = await screen.findByRole("region", { name: "Vasishta is waiting for you" });
  fireEvent.click(within(corner).getByRole("button", { name: "Show" }));
  await waitFor(() => expect(openWindows()[0]?.getAttribute("data-window-app")).toBe("chats"));
});

test("a question of a forked chat shown beside the desktop's chat is asked there, not in the corner too", () => {
  renderDesktop();
  act(() => showPause("zzz", { ...pauseOf("zzz", [{ tool: "rest", args: {} }], []), shownIn: null }));
  expect(screen.queryByRole("region", { name: "Vasishta is waiting for you" })).toBeNull();
});

test("a click held for the user's say names its window, and Show brings that window forward", async () => {
  renderDesktop();
  act(() => {
    handsOf()!.open({ kind: "app", id: "/nowhere", chat: null, by: "qqq" });
  });
  await waitFor(() => expect(windows()).toHaveLength(1));
  const key = windows()[0]!.id;
  act(() => showPause("qqq", pauseOf("qqq", [{ tool: "mouse", args: { window: `window#${key}`, x: 5, y: 6, action: "click" } }], [])));
  const corner = await screen.findByRole("region", { name: "Vasishta is waiting for you" });
  expect(screen.getByRole("button", { name: "Workspace 2, waiting for you" })).toBeTruthy();
  fireEvent.click(within(corner).getByRole("button", { name: "Show" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Workspace 2, waiting for you" }).getAttribute("aria-current")).toBe("true"));
  expect(openWindows()[0]!.querySelector<HTMLElement>(".ring-accent")?.style.left).toBe("5px");
  fireEvent.click(within(corner).getByRole("button", { name: "Hide" }));
  expect(screen.queryByRole("region", { name: "Vasishta is waiting for you" })).toBeNull();
});

test("the chat's install opens its window; hidden, it leaves a pill in the bar that shows it again", async () => {
  renderDesktop();
  act(() => showInstall({ key: "i1", tool: "install", packages: false, steps: [{ name: "github", state: "started", index: 0, total: 2 }], done: false }));
  expect(await screen.findByRole("heading", { name: "Installing 2 services" })).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: "Hide" }).at(-1)!);
  const pill = await screen.findByRole("button", { name: "Installing 0 of 2" });
  fireEvent.click(pill);
  expect(await screen.findByRole("heading", { name: "Installing 2 services" })).toBeTruthy();
  act(() => showInstall({ key: "i1", tool: "install", packages: false, steps: [{ name: "github", state: "refused", index: 0, total: 1, message: "no" }], done: true }));
  expect(await screen.findByRole("heading", { name: "Installed 0 of 1 services" })).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: "Close" }).at(-1)!);
  expect(screen.queryByRole("heading", { name: "Installed 0 of 1 services" })).toBeNull();
});

test("Open on desktop shows the chat on the desktop itself, and New chat there begins another", async () => {
  answer("GET http://127.0.0.1:8000/settings", json({ model: "m", models: [], window_tokens: 1000 }));
  answer("GET http://127.0.0.1:8000/instructions", () => new Response(""));
  answer("GET http://127.0.0.1:8000/chats", json({ count: 0, total: 0, offset: 0, chats: [] }));
  answer("GET /api/agent/chats/abc", json([{ kind: "message", content: "Which tea?" }, { kind: "answer", content: "Assam." }]));
  routerState.search = "chat=abc";
  window.history.replaceState(null, "", "/os?chat=abc");
  renderDesktop();
  const ground = () => document.querySelector<HTMLElement>("[data-os-ground]")!;
  fireEvent.click(await screen.findByRole("button", { name: "Open on desktop" }));
  await within(ground()).findByText("Assam.");
  await waitFor(() => expect(openWindows()[0]!.hidden).toBe(true));
  press({ key: "o", shiftKey: true, ctrlKey: true });
  await waitFor(() => expect(within(ground()).queryByText("Assam.")).toBeNull());
});

test("a reload brings back the windows, minimised or not, and what opens next still opens", async () => {
  const before = renderDesktop();
  follow("/nowhere");
  follow("/elsewhere");
  await waitFor(() => expect(openWindows()).toHaveLength(2));
  fireEvent.click(within(openWindows()[0]!).getByRole("button", { name: "Minimise" }));
  await waitFor(() => expect(openWindows()[0]!.hidden).toBe(true));
  before.unmount();
  renderDesktop();
  await waitFor(() => expect(openWindows().map((one) => [one.dataset.windowApp, one.hidden])).toEqual([["nowhere", true], ["elsewhere", false]]));
  follow("/apps/zebra");
  await waitFor(() => expect(openWindows()).toHaveLength(3));
});

test("a reload brings back the chat on the ground", async () => {
  answer("GET /api/agent/chats/abc", json([{ kind: "message", content: "Which tea?" }, { kind: "answer", content: "Assam." }]));
  sessionStorage.setItem("vasishta:desktop", JSON.stringify({ wins: [], space: 1, chat: "abc" }));
  renderDesktop();
  await within(document.querySelector<HTMLElement>("[data-os-ground]")!).findByText("Assam.");
});
