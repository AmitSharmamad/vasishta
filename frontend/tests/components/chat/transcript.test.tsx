// The scrolling body of a chat: entries in order, work folded, the thinking line while a turn waits, and Jump to latest.
import { afterEach, expect, test } from "bun:test";
import { createRef } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { TranscriptView } from "@/components/chat/transcript";
import type { Entry } from "@/lib/chat-stream";
import { setPref } from "@/lib/prefs";

afterEach(() => {
  setPref("showTools", true);
  setPref("showThinking", true);
});

function view(entries: Entry[], options: { busy?: boolean; showJump?: boolean; onJump?: () => void } = {}) {
  return render(
    <TranscriptView
      entries={entries}
      busy={options.busy ?? false}
      onSignIn={() => {}}
      onAnswer={() => {}}
      onDecide={() => {}}
      scrollRef={createRef<HTMLDivElement>()}
      endRef={createRef<HTMLDivElement>()}
      onScroll={() => {}}
      showJump={options.showJump ?? false}
      onJump={options.onJump ?? (() => {})}
      empty={<p>Say something</p>}
      onOpenFile={() => {}}
    />,
  );
}

const TURN: Entry[] = [
  { kind: "user", text: "What orgs am I in?" },
  { kind: "thinking", text: "Let me look." },
  {
    kind: "tool",
    name: "rest",
    args: { service: "github", method: "GET", endpoint: "/user/orgs" },
    result: '[result#0123456789ab]\n{"status": 200, "elapsed_ms": 30, "body": []}',
  },
  { kind: "answer", text: "You are in no orgs." },
];

test("an empty chat shows what it was given instead of a list", () => {
  view([]);
  expect(screen.getByText("Say something")).toBeTruthy();
  expect(screen.queryByRole("list")).toBeNull();
});

test("a finished turn shows the question, its work folded, and the answer", () => {
  view(TURN);
  expect(screen.getByText("What orgs am I in?")).toBeTruthy();
  expect(screen.getByText("You are in no orgs.")).toBeTruthy();
  expect(document.querySelectorAll("ol > li")).toHaveLength(3);
});

test("a turn in flight with nothing back yet shows the agent thinking", () => {
  view([{ kind: "user", text: "Hello" }], { busy: true });
  expect(screen.getByText("Thinking")).toBeTruthy();
});

test("with tool calls hidden the work drops out and the talk remains", () => {
  setPref("showTools", false);
  setPref("showThinking", false);
  view(TURN);
  expect(document.querySelectorAll("ol > li")).toHaveLength(2);
});

test("Jump to latest shows when asked and calls back on a press", () => {
  const jumps: number[] = [];
  view(TURN, { showJump: true, onJump: () => jumps.push(1) });
  fireEvent.click(screen.getByRole("button", { name: /Jump to latest/ }));
  expect(jumps).toEqual([1]);
});

test("an answered pause beside no work stands as its own row", () => {
  view([
    { kind: "user", text: "Connect github" },
    { kind: "signin", service: "github", refusal: "credential_missing", message: "", decided: "cancelled" },
    { kind: "signin", service: "slack", refusal: "credential_missing", message: "", decided: "cancelled" },
    { kind: "answer", text: "Skipped." },
  ]);
  expect(screen.getByText("github")).toBeTruthy();
  expect(screen.getByText("slack")).toBeTruthy();
  expect(document.querySelectorAll("ol > li")).toHaveLength(4);
});
