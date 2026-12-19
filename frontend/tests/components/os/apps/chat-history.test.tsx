// The Chats app's history lists every chat by day, filters by name, reads more on asking, and opens a chat on a click.
import "@/components/os/apps";
import { expect, mock, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ChatHistory } from "@/components/os/apps/chat-history";
import type { ChatRow } from "@/lib/agent";
import { answer, asked, json } from "../../../fetch";

const NOW = new Date().toISOString();

function chat(id: string, name: string): ChatRow {
  return { id, name, at: NOW, started: NOW };
}

function nothing() {}

test("the chats the window opened with show until the list is read, then the list replaces them", async () => {
  answer("GET /api/agent/chats", json({ count: 1, total: 1, offset: 0, chats: [chat("b", "Read from the server")] }));
  render(<ChatHistory first={[chat("a", "Opened with")]} front={null} fresh="" onOpen={nothing} onNewWindow={nothing} />);
  expect(screen.getByText("Opened with")).toBeTruthy();
  await screen.findByText("Read from the server");
  expect(screen.getByRole("heading", { name: "Today" })).toBeTruthy();
  expect(asked[0]?.url).toBe("/api/agent/chats?limit=50");
});

test("the chat in front is lit, and a click opens another", async () => {
  const onOpen = mock((id: string) => id);
  render(<ChatHistory first={[chat("a", "First"), chat("b", "Second")]} front="a" fresh="" onOpen={onOpen} onNewWindow={nothing} />);
  expect(screen.getByRole("button", { name: "First" }).getAttribute("aria-current")).toBe("page");
  fireEvent.click(screen.getByRole("button", { name: "Second" }));
  expect(onOpen).toHaveBeenCalledWith("b");
});

test("a middle click opens the chat in a new window", () => {
  const onNewWindow = mock((id: string) => id);
  render(<ChatHistory first={[chat("a", "First")]} front={null} fresh="" onOpen={nothing} onNewWindow={onNewWindow} />);
  fireEvent(screen.getByRole("button", { name: "First" }), new MouseEvent("auxclick", { bubbles: true, button: 1 }));
  expect(onNewWindow).toHaveBeenCalledWith("a");
});

test("the filter keeps the chats whose name holds its words, and says when none do", () => {
  render(<ChatHistory first={[chat("a", "Weather in Pune"), chat("b", "Taxes")]} front={null} fresh="" onOpen={nothing} onNewWindow={nothing} />);
  const filter = screen.getByLabelText("Filter chats");
  fireEvent.change(filter, { target: { value: "pune" } });
  expect(screen.getByText("Weather in Pune")).toBeTruthy();
  expect(screen.queryByText("Taxes")).toBeNull();
  fireEvent.change(filter, { target: { value: "zzz" } });
  expect(screen.getByText("No chat matches.")).toBeTruthy();
});

test("with no chats it says so, and an untitled chat shows as one", async () => {
  const { unmount } = render(<ChatHistory first={[]} front={null} fresh="" onOpen={nothing} onNewWindow={nothing} />);
  expect(screen.getByText("No chats yet.")).toBeTruthy();
  unmount();
  render(<ChatHistory first={[chat("a", "")]} front={null} fresh="" onOpen={nothing} onNewWindow={nothing} />);
  expect(screen.getByText("Untitled chat")).toBeTruthy();
});

test("Show more reads the next page and adds only the chats not shown yet", async () => {
  answer("GET /api/agent/chats?limit=50", json({ count: 1, total: 3, offset: 0, chats: [chat("a", "One")] }));
  answer("GET /api/agent/chats?limit=50&offset=1", json({ count: 2, total: 3, offset: 1, chats: [chat("a", "One"), chat("b", "Two")] }));
  render(<ChatHistory first={[]} front={null} fresh="" onOpen={nothing} onNewWindow={nothing} />);
  fireEvent.click(await screen.findByRole("button", { name: "Show more" }));
  await screen.findByText("Two");
  expect(screen.getAllByText("One").length).toBe(1);
  await waitFor(() => expect(screen.getByRole("button", { name: "Show more" })).toBeTruthy());
});
