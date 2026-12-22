// The Chats app keeps chats in tabs: the window's address opens or brings one forward, tabs close and restore, and the history hides.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { ChatsApp } from "@/components/os/apps/chats";
import { DesktopChat, DesktopOpen, WindowName, WindowShows } from "@/components/os/open";
import type { ChatRow } from "@/lib/agent";
import { routerState } from "../../../next";

const NOW = new Date().toISOString();
const CHATS: ChatRow[] = [
  { id: "c1", name: "Weather", at: NOW, started: NOW },
  { id: "c2", name: "Taxes", at: NOW, started: NOW },
];

function tabs(): HTMLElement[] {
  return within(screen.getByRole("group", { name: "Open chats" })).getAllByRole("button").filter((b) => b.hasAttribute("data-tab"));
}

function tabNames(): string[] {
  return tabs().map((tab) => tab.textContent ?? "");
}

function chatsApp() {
  return <ChatsApp models={null} prompt={null} chats={CHATS} />;
}

test("with no command the window opens one new chat, and New brings that one forward", () => {
  render(chatsApp());
  expect(tabNames()).toEqual(["New chat"]);
  fireEvent.click(screen.getByTitle("New chat · Ctrl Shift O"));
  expect(tabNames()).toEqual(["New chat"]);
});

test("a chat command opens the chat in a tab named from the list, and the tabs are kept for next time", () => {
  routerState.search = "chat=c1";
  render(chatsApp());
  expect(tabNames()).toEqual(["Weather"]);
  expect(localStorage.getItem("vasishta:chat-tabs")).toBe(JSON.stringify(["c1"]));
});

test("restore reopens the tabs this browser had open, the first in front", () => {
  localStorage.setItem("vasishta:chat-tabs", JSON.stringify(["c1", "c2", 7]));
  routerState.search = "restore=1";
  render(chatsApp());
  expect(tabNames()).toEqual(["Weather", "Taxes"]);
  expect(tabs()[0]?.getAttribute("aria-current")).toBe("page");
});

test("restore with a front chat puts it in front, opening it when no tab had it", () => {
  localStorage.setItem("vasishta:chat-tabs", JSON.stringify(["c1", "c2"]));
  routerState.search = "restore=1&front=c3";
  render(chatsApp());
  expect(tabs()).toHaveLength(3);
  expect(tabs()[2]?.getAttribute("aria-current")).toBe("page");
});

test("restore with nothing kept, or kept unreadably, opens a new chat", () => {
  localStorage.setItem("vasishta:chat-tabs", "{broken");
  routerState.search = "restore=1";
  render(chatsApp());
  expect(tabNames()).toEqual(["New chat"]);
});

test("a click in the history opens the chat beside the others, and a click on a tab brings it forward", () => {
  render(chatsApp());
  const history = screen.getByRole("navigation", { name: "Chats" });
  fireEvent.click(within(history).getByRole("button", { name: "Taxes" }));
  expect(tabNames()).toEqual(["New chat", "Taxes"]);
  expect(tabs()[1]?.getAttribute("aria-current")).toBe("page");
  fireEvent.click(tabs()[0]!);
  expect(tabs()[0]?.getAttribute("aria-current")).toBe("page");
});

test("arrow keys walk the tabs round", () => {
  render(chatsApp());
  fireEvent.click(within(screen.getByRole("navigation", { name: "Chats" })).getByRole("button", { name: "Taxes" }));
  const strip = screen.getByRole("group", { name: "Open chats" });
  fireEvent.keyDown(strip, { key: "ArrowRight" });
  expect(tabs()[0]?.getAttribute("aria-current")).toBe("page");
  fireEvent.keyDown(strip, { key: "ArrowLeft" });
  expect(tabs()[1]?.getAttribute("aria-current")).toBe("page");
  fireEvent.keyDown(strip, { key: "Enter" });
  expect(tabs()[1]?.getAttribute("aria-current")).toBe("page");
});

test("closing the tab in front brings its neighbour forward, and closing the last leaves a new chat", () => {
  routerState.search = "chat=c1";
  render(chatsApp());
  fireEvent.click(within(screen.getByRole("navigation", { name: "Chats" })).getByRole("button", { name: "Taxes" }));
  fireEvent.click(screen.getByRole("button", { name: "Close Taxes" }));
  expect(tabNames()).toEqual(["Weather"]);
  expect(tabs()[0]?.getAttribute("aria-current")).toBe("page");
  fireEvent.click(screen.getByRole("button", { name: "Close Weather" }));
  expect(tabNames()).toEqual(["New chat"]);
});

test("a middle click on a tab closes it", () => {
  routerState.search = "chat=c1";
  render(chatsApp());
  fireEvent.click(screen.getByTitle("New chat · Ctrl Shift O"));
  const weather = tabs()[0]!.parentElement!;
  fireEvent(weather, new MouseEvent("auxclick", { bubbles: true, button: 1 }));
  expect(tabNames()).toEqual(["New chat"]);
});

test("the history hides from the strip's first button and remembers it", () => {
  render(chatsApp());
  fireEvent.click(screen.getByRole("button", { name: "Hide chat history" }));
  expect(screen.queryByRole("complementary", { name: "Chat history" })).toBeNull();
  expect(localStorage.getItem("vasishta:chats-history")).toBe("0");
  fireEvent.click(screen.getByRole("button", { name: "Show chat history" }));
  expect(screen.getByRole("complementary", { name: "Chat history" })).toBeTruthy();
});

test("a history hidden last time starts hidden", () => {
  localStorage.setItem("vasishta:chats-history", "0");
  render(chatsApp());
  expect(screen.getByRole("button", { name: "Show chat history" })).toBeTruthy();
});

test("the window is told the front chat's name and pointer", () => {
  const names: string[] = [];
  const shows: (string | null)[] = [];
  routerState.search = "chat=c2";
  render(
    <WindowName.Provider value={(name) => void names.push(name)}>
      <WindowShows.Provider value={(pointer) => void shows.push(pointer)}>{chatsApp()}</WindowShows.Provider>
    </WindowName.Provider>,
  );
  expect(names.at(-1)).toBe("Taxes");
  expect(shows.at(-1)).toBe("chat#c2");
});

test("a tab's menu moves its chat into a new window", async () => {
  const opened: [string, boolean][] = [];
  function Desk({ children }: { children: ReactNode }) {
    return <DesktopOpen.Provider value={(href, fresh) => void opened.push([href, fresh])}>{children}</DesktopOpen.Provider>;
  }
  routerState.search = "chat=c1";
  render(<Desk>{chatsApp()}</Desk>);
  fireEvent.click(screen.getByTitle("New chat · Ctrl Shift O"));
  await act(async () => {
    fireEvent.contextMenu(tabs()[0]!);
  });
  fireEvent.click(screen.getByRole("menuitem", { name: "Open in new window" }));
  expect(opened).toEqual([["/os?chat=c1", true]]);
  expect(tabNames()).toEqual(["New chat"]);
});

test("Open on desktop moves the chat in front out of its tab, and a new chat has nothing to move", () => {
  const moved: string[] = [];
  routerState.search = "chat=c1";
  render(<DesktopChat.Provider value={(chat) => moved.push(chat)}>{chatsApp()}</DesktopChat.Provider>);
  fireEvent.click(screen.getByRole("button", { name: "Open on desktop" }));
  expect(moved).toEqual(["c1"]);
  expect(tabNames()).toEqual(["New chat"]);
  expect(screen.queryByRole("button", { name: "Open on desktop" })).toBeNull();
});

test("a history row's menu puts its chat on the desktop and leaves the tabs of others open", async () => {
  const moved: string[] = [];
  routerState.search = "chat=c1";
  render(<DesktopChat.Provider value={(chat) => moved.push(chat)}>{chatsApp()}</DesktopChat.Provider>);
  fireEvent.contextMenu(within(screen.getByRole("navigation", { name: "Chats" })).getByRole("button", { name: "Taxes" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Open on desktop" }));
  expect(moved).toEqual(["c2"]);
  expect(tabNames()).toEqual(["Weather"]);
});

test("a tab's menu puts its chat on the desktop; off the desktop nothing offers it", async () => {
  const moved: string[] = [];
  routerState.search = "chat=c1";
  const { unmount } = render(<DesktopChat.Provider value={(chat) => moved.push(chat)}>{chatsApp()}</DesktopChat.Provider>);
  fireEvent.contextMenu(tabs()[0]!);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Open on desktop" }));
  expect(moved).toEqual(["c1"]);
  unmount();
  render(chatsApp());
  expect(screen.queryByRole("button", { name: "Open on desktop" })).toBeNull();
});
