// The chats a chat forked: read off its own calls and the running list, and their task as one line.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { Brief, briefOf, forkRuns, forksOf } from "@/components/chat/forks";
import type { Entry } from "@/lib/chat-stream";
import type { ProcessRow } from "@/lib/agent-stream";

type Tool = Extract<Entry, { kind: "tool" }>;

function call(name: string, body?: unknown, args: object = {}): Tool {
  return { kind: "tool", name, args, result: body === undefined ? undefined : JSON.stringify(body) };
}

function row(chat: string, parent: string | null, asked = ""): ProcessRow {
  return { chat, here: false, parent, children: [], asked, calls: [], model: null };
}

test("a fork's answer says whether its chat still runs", () => {
  expect(forkRuns(JSON.stringify({ state: "running" }))).toBe(true);
  expect(forkRuns(JSON.stringify({ state: "waiting on the user" }))).toBe(true);
  expect(forkRuns(JSON.stringify({ state: "answered" }))).toBe(false);
  expect(forkRuns("not json")).toBe(false);
});

test("a fork's chat stands where its last join or stop left it", () => {
  const joined = call("fork", { chat: "chat#one", state: "running" });
  const stopped = call("fork", { chat: "chat#two", state: "running" });
  const entries = [joined, stopped, call("join", [{ chat: "chat#one", state: "answered" }]), call("stop", { chats: ["chat#two"] })];
  const made = forksOf("me", entries, [], false);
  expect(made.get(joined)).toEqual({ chat: "one", state: "answered" });
  expect(made.get(stopped)).toEqual({ chat: "two", state: "stopped" });
});

test("a chat that runs again reads as running", () => {
  const fork = call("fork", { chat: "chat#one", state: "answered" });
  expect(forksOf("me", [fork], [row("one", "me")], false).get(fork)).toEqual({ chat: "one", state: "running" });
});

test("a fork still waited on is the running chat that was asked its task", () => {
  const rain = call("fork", undefined, { task: "count the rain" });
  const snow = call("fork", undefined, { task: "count the snow" });
  const running = [row("chat#s", "chat#me", "Forked from chat#me.\n\ncount the snow"), row("chat#r", "chat#me", "Forked from chat#me.\n\ncount the rain"), row("chat#x", null, "count the rain")];
  const made = forksOf("me", [rain, snow], running, true);
  expect(made.get(rain)).toEqual({ chat: "r", state: "running" });
  expect(made.get(snow)).toEqual({ chat: "s", state: "running" });
});

test("two forks waited on for the same task are two chats", () => {
  const first = call("fork", undefined, { task: "look" });
  const second = call("fork", undefined, { task: "look" });
  const made = forksOf("me", [first, second], [row("one", "me", "look"), row("two", "me", "look")], true);
  expect([made.get(first)?.chat, made.get(second)?.chat]).toEqual(["one", "two"]);
});

test("a refused fork made no chat, and keeps the words that say why", () => {
  const refused = call("fork", { refusal: "not_allowed", message: "do the work here" });
  expect(forksOf("me", [refused], [], false).get(refused)).toEqual({ chat: null, state: "refused", why: "do the work here" });
});

test("a fork whose chat is not listed yet is running while the turn is, and stopped once it is over", () => {
  const fork = call("fork", undefined, { task: "look" });
  expect(forksOf("me", [fork], [], true).get(fork)).toEqual({ chat: null, state: "running" });
  expect(forksOf("me", [fork], [], false).get(fork)).toEqual({ chat: null, state: "stopped" });
});

test("a forked chat's task is its first message without the line naming its parent", () => {
  expect(briefOf([{ kind: "user", text: "Forked from chat#a at answer#b.\n\ncount the rain\n\nin two lines" }])).toBe("count the rain\n\nin two lines");
  expect(briefOf([{ kind: "user", text: "count the rain" }])).toBeNull();
  expect(briefOf([])).toBeNull();
});

test("the task opens and closes on a press", () => {
  render(<Brief text="count the rain" />);
  const brief = screen.getByRole("button", { name: "count the rain" });
  expect(brief.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(brief);
  expect(brief.getAttribute("aria-expanded")).toBe("true");
});
