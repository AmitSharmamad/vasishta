// The chats a chat forked: found from its own calls and the running list, drawn as panes, and named on the status line.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { ForkPanes, StatusLine, forkRuns, forksOf, type Fork } from "@/components/chat/forks";
import type { Entry } from "@/lib/chat-stream";
import type { ProcessRow } from "@/lib/agent-stream";

function call(name: string, body: unknown): Entry {
  return { kind: "tool", name, args: {}, result: JSON.stringify(body) };
}

function row(chat: string, parent: string | null): ProcessRow {
  return { chat, here: false, parent, children: [], asked: "", calls: [], model: null };
}

const FORKS: Fork[] = [
  { chat: "aaaaaaaa1111", depth: 1, state: "running", open: true },
  { chat: "bbbbbbbb2222", depth: 2, state: "done", open: false },
];

test("a fork's answer says whether its chat still runs", () => {
  expect(forkRuns(JSON.stringify({ state: "running" }))).toBe(true);
  expect(forkRuns(JSON.stringify({ state: "waiting on the user" }))).toBe(true);
  expect(forkRuns(JSON.stringify({ state: "done" }))).toBe(false);
  expect(forkRuns("not json")).toBe(false);
});

test("forks come from the chat's own fork, join and stop calls, then from what runs under it", () => {
  const entries: Entry[] = [
    call("fork", { chat: "chat#one", state: "running" }),
    call("fork", { chat: "chat#two", state: "running" }),
    call("join", [{ chat: "chat#one", state: "done" }]),
    call("stop", { chats: ["chat#two"] }),
    { kind: "tool", name: "fork", args: {} },
  ];
  const forks = forksOf("me", entries, [row("three", "me"), row("four", "three"), row("other", null)]);
  expect(forks).toEqual([
    { chat: "one", depth: 1, state: "done", open: false },
    { chat: "two", depth: 1, state: "stopped", open: false },
    { chat: "three", depth: 1, state: "running", open: true },
    { chat: "four", depth: 2, state: "running", open: true },
  ]);
});

test("beside the talk only open forks have panes, each with its bar and zoom", () => {
  const zoomed: (string | null)[] = [];
  render(<ForkPanes forks={FORKS} zoom={null} side pane={(chat) => <p>pane {chat}</p>} onZoom={(chat) => zoomed.push(chat)} />);
  expect(screen.getByRole("region", { name: "Forked chat aaaaaaaa1111" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Forked chat bbbbbbbb2222" })).toBeNull();
  expect(screen.getByRole("link", { name: "chat#aaaaaaaa" }).getAttribute("href")).toBe("/chat/aaaaaaaa1111");
  fireEvent.click(screen.getByRole("button", { name: "Zoom to the whole width" }));
  expect(zoomed).toEqual(["aaaaaaaa1111"]);
});

test("a zoomed fork shows alone and zooms back", () => {
  const zoomed: (string | null)[] = [];
  render(<ForkPanes forks={FORKS} zoom="bbbbbbbb2222" side={false} pane={(chat) => <p>pane {chat}</p>} onZoom={(chat) => zoomed.push(chat)} />);
  expect(screen.getByText("pane bbbbbbbb2222")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Back to this chat" }));
  expect(zoomed).toEqual([null]);
});

test("no pane to show draws nothing", () => {
  const { container } = render(<ForkPanes forks={FORKS.slice(1)} zoom={null} side pane={() => null} onZoom={() => {}} />);
  expect(container.innerHTML).toBe("");
});

test("the status line names this chat and every fork, marks the one in view, and zooms on a click", () => {
  const zoomed: (string | null)[] = [];
  render(<StatusLine chat="mychat123456" forks={FORKS} zoom="aaaaaaaa1111" onZoom={(chat) => zoomed.push(chat)} />);
  const line = screen.getByRole("navigation", { name: "Chats under this one" });
  expect(line.textContent).toContain("#mychat12");
  expect(line.textContent).toContain("└");
  const first = screen.getByRole("button", { name: /chat#aaaaaaaa/ });
  expect(first.getAttribute("aria-current")).toBe("true");
  fireEvent.click(first);
  fireEvent.click(screen.getByRole("button", { name: /chat#bbbbbbbb/ }));
  fireEvent.click(screen.getByRole("button", { name: /This chat/ }));
  expect(zoomed).toEqual([null, "bbbbbbbb2222", null]);
});
