// A run review reads a chat back as its outcome, its story of steps and its services, with the detail of what is picked.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RunReview, RunReviewView } from "@/components/chat/review";
import type { Entry } from "@/lib/chat-stream";
import { answer, json } from "../../fetch";

const realObserver = globalThis.ResizeObserver;

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterAll(() => {
  globalThis.ResizeObserver = realObserver;
});

function install(names: string[], rows: object[], hash: string, reason?: string): Entry {
  return {
    kind: "tool",
    name: "install",
    args: { specs: names.map((name) => ({ name })), ...(reason ? { reason } : {}) },
    result: `[result#${hash}]\n${JSON.stringify(rows)}`,
  };
}

const INSTALLS: Entry[] = [
  { kind: "user", text: "install spotify, slack and notion" },
  { kind: "answer", text: "I'll install them." },
  install(["spotify", "slack"], [{ name: "spotify" }, { name: "slack", refusal: "bad_spec", message: "spec broken" }], "aaaaaaaaaaaa", "first batch"),
  install(["slack"], [{ name: "slack" }], "bbbbbbbbbbbb", "slack again"),
  install(["notion"], [{ name: "notion", refusal: "no_spec" }], "cccccccccccc"),
  { kind: "answer", text: "Two are in.\n\nNotion has no spec." },
];

function tab(name: string) {
  fireEvent.mouseDown(screen.getByRole("tab", { name }));
}

test("the outcome counts what went in and splits it by how it went", () => {
  render(<RunReviewView chat="chat-1" entries={INSTALLS} />);
  expect(screen.getByText("2 installed")).toBeTruthy();
  expect(screen.getByText("of 3 services tried")).toBeTruthy();
  expect(screen.getByRole("img", { name: "1 on the first try, 1 after retries, 1 not installable" })).toBeTruthy();
  expect(screen.getByText("Tool of Thoughts · 1 turn · 3 steps · 1 failed")).toBeTruthy();
  expect(screen.getByText("install spotify, slack and notion")).toBeTruthy();
});

test("the story lists each chapter's steps, and a picked step says why it ran and what it connects to", () => {
  render(<RunReviewView chat="chat-1" entries={INSTALLS} />);
  tab("Story");
  expect(screen.getByText("You · turn 1")).toBeTruthy();
  expect(screen.getByText("Pick a step or a service")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /slack again/ }));
  const details = screen.getByRole("complementary", { name: "Details" });
  expect(within(details).getByText("Why it ran")).toBeTruthy();
  expect(within(details).getByText("Came from 1")).toBeTruthy();
  expect(within(details).getByText("Nothing used it after")).toBeTruthy();
  expect(within(details).getByText("tries again after the step above")).toBeTruthy();
  fireEvent.click(within(details).getByRole("button", { name: /first batch · step 1/ }));
  expect(within(details).getByText("Led to 1")).toBeTruthy();
  fireEvent.click(within(details).getByRole("button", { name: "Clear" }));
  expect(screen.getByText("Pick a step or a service")).toBeTruthy();
});

test("a batch's services show as chips: in, refused then retried, or refused", () => {
  render(<RunReviewView chat="chat-1" entries={INSTALLS} />);
  tab("Story");
  const batches = screen.getAllByRole("list", { name: "Services in this batch" });
  expect(batches[0]!.textContent).toContain("refused, went in on a later try");
  expect(batches[1]!.textContent).toContain("try 2");
  expect(batches[2]!.textContent).toContain("refused: no_spec");
});

test("Esc clears the picked step", () => {
  render(<RunReviewView chat="chat-1" entries={INSTALLS} />);
  tab("Story");
  fireEvent.click(screen.getByRole("button", { name: /first batch/ }));
  expect(screen.queryByText("Pick a step or a service")).toBeNull();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.getByText("Pick a step or a service")).toBeTruthy();
});

test("an outcome button filters the services, and a picked service lists its attempts", () => {
  render(<RunReviewView chat="chat-1" entries={INSTALLS} />);
  fireEvent.click(screen.getByRole("button", { name: /After retries/ }));
  expect(screen.getByRole("tab", { name: "Services", selected: true })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /^slack/ }));
  const details = screen.getByRole("complementary", { name: "Details" });
  expect(within(details).getByText("Installed after 1 failed try")).toBeTruthy();
  expect(within(details).getByText("Try 1: refused · step 1")).toBeTruthy();
  fireEvent.click(within(details).getByText("Try 2: installed · step 2"));
  expect(screen.getByRole("tab", { name: "Story", selected: true })).toBeTruthy();
});

test("every outcome comes back after a filter", () => {
  render(<RunReviewView chat="chat-1" entries={INSTALLS} />);
  fireEvent.click(screen.getByRole("button", { name: /Not installable/ }));
  fireEvent.click(screen.getByRole("button", { name: /^notion/ }));
  expect(within(screen.getByRole("complementary", { name: "Details" })).getAllByText("Not installable").length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "Show every outcome" }));
  expect(screen.getByRole("region", { name: "First try" })).toBeTruthy();
});

test("a long chapter shows its first steps and the rest on a click", () => {
  const many: Entry[] = [{ kind: "user", text: "look around" }];
  for (let n = 0; n < 6; n++) many.push({ kind: "tool", name: "search", args: { query: `q${n}` }, result: "{}" });
  render(<RunReviewView chat="chat-1" entries={many} />);
  tab("Story");
  fireEvent.click(screen.getByRole("button", { name: "Show 2 more steps" }));
  expect(screen.getByText("Step 6")).toBeTruthy();
});

test("a chat with no steps says nothing ran yet", () => {
  render(<RunReviewView chat="chat-1" entries={[{ kind: "user", text: "hello" }]} />);
  expect(screen.getByText("Nothing ran in this chat yet")).toBeTruthy();
});

test("in the pane the review has no title of its own", () => {
  render(<RunReviewView chat="chat-1" entries={INSTALLS} pane />);
  expect(screen.getByRole("tab", { name: "Tree", selected: true })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "install spotify, slack and notion" })).toBeNull();
});

test("on its page the tree opens full screen", () => {
  render(<RunReviewView chat="chat-1" entries={INSTALLS} />);
  fireEvent.click(screen.getByRole("button", { name: "Show the tree full screen" }));
  expect(screen.getByRole("button", { name: "Exit full screen" })).toBeTruthy();
});

test("the review reads the chat from the agent", async () => {
  answer("GET /api/agent/chats/chat-2", json([{ kind: "message", content: "just saying hi" }]));
  render(<RunReview chat="chat-2" />);
  expect(await screen.findByText("Nothing ran in this chat yet")).toBeTruthy();
});

test("a chat that cannot be read says why", async () => {
  answer("GET /api/agent/chats/chat-3", json({ detail: "no such chat" }, 404));
  render(<RunReview chat="chat-3" />);
  await waitFor(() => expect(screen.getByText("Couldn't read this chat.")).toBeTruthy());
  expect(screen.getByText("no such chat")).toBeTruthy();
});
