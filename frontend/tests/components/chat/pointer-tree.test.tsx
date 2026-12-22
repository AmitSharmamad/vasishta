// The pointer tree draws a chat's turns and steps as nodes, filters them, and opens a picked node on its own stage.
import { afterAll, afterEach, beforeAll, expect, spyOn, test } from "bun:test";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PointerTreeView } from "@/components/chat/pointer-tree";
import type { Entry } from "@/lib/chat-stream";
import { Layer } from "@/lib/layer";
import { setPref } from "@/lib/prefs";

const ENTRIES: Entry[] = [
  { kind: "user", text: "find the weather", pointer: "user#111111111111" },
  {
    kind: "tool",
    name: "search",
    args: { query: "weather", citations: ["user#111111111111"] },
    result: "[result#aaaaaaaaaaaa]\n{}",
    judgment: {
      support: "unjudged",
      probability: 0,
      arguments_follow: 0,
      links: [{ pointer: "user#111111111111", question: "ask", answer: "holds", strength: 0.9 }],
    },
  },
  {
    kind: "tool",
    name: "rest",
    args: { service: "met", method: "GET", endpoint: "/today", citations: ["result#aaaaaaaaaaaa"] },
    result: '{"refusal":"timeout"}',
  },
  { kind: "answer", text: "It rains today.", pointer: "answer#222222222222" },
  { kind: "user", text: "and tomorrow?", pointer: "user#333333333333", source: { kind: "world", service: "met", subscription: "daily", event_type: "forecast" } },
];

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

afterEach(() => {
  setPref("thoughtsDirection", "down");
});

async function drawn(full = false, onFull: (full: boolean) => void = () => {}) {
  const view = render(<PointerTreeView entries={ENTRIES} chat="chat-1" full={full} onFull={onFull} />);
  await waitFor(() => expect(document.querySelector('[data-id="aaaaaaaaaaaa"]')).toBeTruthy());
  return view;
}

function node(id: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
  if (!found) throw new Error(`no node ${id}`);
  return found;
}

test("every message, step and answer is a node named for what it is", async () => {
  await drawn();
  expect(node("111111111111").getAttribute("aria-label")).toBe("Your message: find the weather");
  expect(node("step-2").getAttribute("aria-label")).toBe("Step 2: timeout, failed");
  expect(node("222222222222").getAttribute("aria-label")).toBe("Answer: It rains today.");
  expect(screen.getByText("an event, not your words")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Turn 1" })).toBeTruthy();
  expect(screen.getByLabelText("How to read the ties").textContent).toContain("the judge said no");
});

test("a picked step opens on its own stage, and the stage walks and closes", async () => {
  await drawn();
  fireEvent.click(node("step-2"));
  const stage = await screen.findByRole("complementary", { name: "Step on its own" });
  expect(stage.textContent).toContain("Step 2");
  expect(stage.textContent).toContain("What it rests on");
  expect(screen.getByRole("link", { name: "Open the chat" }).getAttribute("href")).toBe("/chat/chat-1");
  fireEvent.click(screen.getByRole("button", { name: "Previous item" }));
  expect(screen.getByRole("complementary", { name: "Step on its own" }).textContent).toContain("Step 1");
  expect(screen.getByRole("complementary").textContent).toContain("Depended on by 1");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("complementary")).toBeNull();
});

test("a judged step on its stage shows its rings, and its card on a press", async () => {
  await drawn();
  fireEvent.click(node("aaaaaaaaaaaa"));
  const stage = await screen.findByRole("complementary", { name: "Step on its own" });
  expect(screen.getByRole("group", { name: "Judge" }).textContent).toBe("90%Your words");
  expect(stage.textContent).not.toContain("What it rests on");
  fireEvent.click(screen.getByRole("button", { name: "Call and result" }));
  expect(screen.getByRole("button", { name: "Hide the card" })).toBeTruthy();
  expect(screen.getAllByRole("group", { name: "Judge" }).length).toBe(1);
});

test("a ring's card on the stage opens over the page, not in the window behind it", async () => {
  const behind = document.createElement("div");
  render(
    <Layer.Provider value={behind}>
      <PointerTreeView entries={ENTRIES} chat="chat-1" full={false} onFull={() => {}} />
    </Layer.Provider>,
  );
  await waitFor(() => expect(document.querySelector('[data-id="aaaaaaaaaaaa"]')).toBeTruthy());
  fireEvent.click(node("aaaaaaaaaaaa"));
  fireEvent.click(await screen.findByRole("button", { name: /90% ?Your words/ }));
  await waitFor(() => expect(document.body.querySelector('[data-slot="hover-card-content"]')).toBeTruthy());
  expect(behind.childElementCount).toBe(0);
});

test("a picked message offers its pointer to copy, and Esc closes the stage", async () => {
  const clipboard = spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  await drawn();
  fireEvent.click(node("111111111111"));
  await screen.findByRole("complementary", { name: "Your message on its own" });
  fireEvent.click(screen.getByRole("button", { name: "Copy pointer" }));
  expect(clipboard).toHaveBeenCalledWith("user#111111111111");
  fireEvent.keyDown(document.body, { key: "ArrowDown" });
  expect(screen.getByRole("complementary", { name: "Step on its own" })).toBeTruthy();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByRole("complementary")).toBeNull();
  clipboard.mockRestore();
});

test("the answer on its stage reads as prose", async () => {
  await drawn();
  fireEvent.click(node("222222222222"));
  const stage = await screen.findByRole("complementary", { name: "Answer on its own" });
  expect(stage.textContent).toContain("It rains today.");
});

test("the failed filter and a turn's chip each press on and off", async () => {
  await drawn();
  const failed = screen.getByRole("button", { name: /Failed/ });
  fireEvent.click(failed);
  expect(failed.getAttribute("aria-pressed")).toBe("true");
  const weak = screen.getByRole("button", { name: /Weak citations/ });
  fireEvent.click(weak);
  expect(weak.getAttribute("aria-pressed")).toBe("true");
  const turn = screen.getByRole("button", { name: "Turn 2" });
  fireEvent.click(turn);
  expect(turn.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(turn);
  expect(turn.getAttribute("aria-pressed")).toBe("false");
});

test("a turn's header folds the turn to its message", async () => {
  await drawn();
  const header = node("turn-1").querySelector("button")!;
  expect(header.textContent).toContain("2 steps");
  expect(header.textContent).toContain("1 failed");
  fireEvent.click(header);
  await waitFor(() => expect(screen.getByText("3 items folded")).toBeTruthy());
  expect(header.textContent).toContain("folded");
});

test("the direction switch draws the tree left to right", async () => {
  await drawn();
  const switcher = screen.getByRole("button", { name: "Left to right" });
  await act(async () => {
    fireEvent.click(switcher);
  });
  expect(screen.getByRole("button", { name: "Left to right" }).getAttribute("aria-pressed")).toBe("true");
  await waitFor(() => expect(document.querySelector('[data-id="aaaaaaaaaaaa"]')).toBeTruthy());
  fireEvent.click(node("aaaaaaaaaaaa"));
  await screen.findByRole("complementary", { name: "Step on its own" });
  fireEvent.keyDown(document.body, { key: "ArrowRight" });
  expect(screen.getByRole("complementary").textContent).toContain("Step 2");
});

test("full screen gives itself back on its button or on Esc", async () => {
  const asked: boolean[] = [];
  await drawn(true, (full) => asked.push(full));
  fireEvent.click(screen.getByRole("button", { name: "Exit full screen" }));
  fireEvent.keyDown(window, { key: "Escape" });
  expect(asked).toEqual([false, false]);
});
