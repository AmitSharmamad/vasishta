// A stretch of work folds to one line that counts its steps, opens to its timeline, and cuts where a step made a file.
import { expect, test } from "bun:test";
import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { WorkBlock, cutsOf, isPause, isWork, useSameEntries, type Work } from "@/components/chat/work";
import { PointerProvider } from "@/components/chat/pointers";
import type { Attachment, Entry } from "@/lib/chat-stream";

type Tool = Extract<Entry, { kind: "tool" }>;

const FIRST = "aaaaaaaaaaaa";
const SECOND = "bbbbbbbbbbbb";
const FOLD = "cccccccccccc";

function search(query: string, result?: string, extra: Partial<Tool> = {}): Tool {
  return { kind: "tool", name: "search", args: { query }, result, ...extra };
}

function pythonMaking(path: string, hash: string): Tool {
  const body = JSON.stringify({ stdout: "done", files: [{ path, bytes: 12, name: path.split("/").pop() }] });
  return { kind: "tool", name: "python", args: { code: "make()" }, result: `[result#${hash}]\n${body}` };
}

function block(entries: Work[], live = false, onReview?: () => void, onOpenFile: (file: Attachment) => void = () => {}) {
  return render(<WorkBlock entries={entries} before={[]} live={live} busy={live} onOpenFile={onOpenFile} onReview={onReview} />);
}

test("work is a thought, a memory row or a call; a pause is an ask that sits on the rail", () => {
  expect(isWork({ kind: "thinking", text: "" })).toBe(true);
  expect(isWork({ kind: "answer", text: "hi" })).toBe(false);
  expect(isWork(undefined)).toBe(false);
  expect(isPause({ kind: "access", tool: "bash", paths: [], mounts: [], script: "" })).toBe(true);
  expect(isPause({ kind: "question", question: "?", ask: "text", options: [] })).toBe(false);
});

test("a run is cut after each step that made a new file, when work follows it", () => {
  const made = pythonMaking("/files/a.csv", FIRST);
  const again = pythonMaking("/files/a.csv", SECOND);
  const after = search("more", "{}");
  expect(cutsOf([made, again, after], false)).toEqual([0]);
  expect(cutsOf([made, { kind: "thinking", text: "so" }], false)).toEqual([]);
  expect(cutsOf([made, { kind: "thinking", text: "so" }], true)).toEqual([0]);
  expect(cutsOf([search("open"), made, after], false)).toEqual([]);
});

test("the same list is kept while it holds the same entries", () => {
  const a = { n: 1 };
  const { result, rerender } = renderHook(({ list }) => useSameEntries(list), { initialProps: { list: [a] } });
  const first = result.current;
  rerender({ list: [a] });
  expect(result.current).toBe(first);
  const b = { n: 2 };
  rerender({ list: [a, b] });
  expect(result.current).toEqual([a, b]);
});

test("a finished fold counts its steps and failures, and opens on a click", () => {
  block([
    { kind: "thinking", text: "Look it up", startedAt: 1000, endedAt: 2000 },
    { kind: "memories", memories: [{ id: "m1", kind: "fact", body: "likes rain", answer: "steers", injected: true }] },
    search("rain", `[result#${FIRST}]\n{}`, { startedAt: 2000, endedAt: 3000 }),
    search("snow", '{"refusal":"timeout"}', { startedAt: 3000, endedAt: 4000 }),
  ]);
  const head = screen.getByRole("button", { expanded: false, name: /Worked for 3.0s/ });
  expect(head.textContent).toBe("Worked for 3.0s2 steps1 failed");
  fireEvent.click(head);
  expect(screen.getByText("Look it up")).toBeTruthy();
  expect(screen.getByText("Step 1")).toBeTruthy();
  expect(screen.getByText("Step 2")).toBeTruthy();
});

test("a finished fold's menu opens the Tool of Thoughts", async () => {
  const opened: string[] = [];
  block([search("rain", "{}"), search("snow", "{}")], false, () => opened.push("thoughts"));
  fireEvent.contextMenu(screen.getByRole("button", { name: /Worked/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Open Tool of Thoughts" }));
  expect(opened).toEqual(["thoughts"]);
});

test("a live fold says the call in flight and stays open", () => {
  const { unmount } = block([search("rain", "{}"), search("snow")], true);
  expect(screen.getByText("Searching for “snow”")).toBeTruthy();
  expect(screen.getByText("· 2 steps")).toBeTruthy();
  expect(screen.getByText("Step 1")).toBeTruthy();
  unmount();
});

test("a live fold whose last row is a thought says that thought's first line", () => {
  const { unmount } = block([search("rain", "{}"), { kind: "thinking", text: "Now compare them" }], true);
  expect(screen.getAllByText("Now compare them").length).toBeGreaterThan(0);
  unmount();
});

test("the files a run made stand under the fold as cards", () => {
  block([pythonMaking("/files/report.csv", FIRST)]);
  const cards = screen.getByRole("list", { name: "Files made" });
  expect(cards.textContent).toContain("report.csv");
});

test("a call made again after the same call failed reads as a retry, and a file another step made is linked", () => {
  const staged = { kind: "tool", name: "bash", args: { script: "ls" }, result: '{"stdout":"wrote /files/data.csv"}' } satisfies Tool;
  block([
    staged,
    search("rain", '{"refusal":"timeout"}'),
    search("rain", "{}"),
    { kind: "tool", name: "python", args: { code: "open('/files/data.csv')" }, result: "{}" },
  ]);
  fireEvent.click(screen.getByRole("button", { name: /Worked/ }));
  expect(screen.getByText("retries step 2")).toBeTruthy();
  expect(screen.getByText("file from step 1")).toBeTruthy();
});

test("answered pauses sit on the rail as what the user did", () => {
  block([
    search("rain", "{}"),
    { kind: "permission", calls: [{ tool: "python", args: { code: "x" } }], decided: ["approve"] },
    { kind: "permission", calls: [{ tool: "python", args: {} }, { tool: "bash", args: {} }], decided: ["reject", "reject"] },
    { kind: "access", tool: "bash", paths: ["/docs"], mounts: [], script: "", decided: "always" },
    { kind: "access", tool: "bash", paths: ["/x"], mounts: [], script: "" },
    { kind: "signin", service: "github", refusal: "auth_missing", message: "", decided: "connected" },
    { kind: "signin", service: "slack", refusal: "auth_missing", message: "", decided: "cancelled" },
  ]);
  fireEvent.click(screen.getByRole("button", { name: /Worked/ }));
  expect(screen.getByText("run python x")).toBeTruthy();
  expect(screen.getByText("You allowed 0 of 2 calls")).toBeTruthy();
  expect(screen.getByText("You always allow: /docs")).toBeTruthy();
  expect(screen.getByText("Left undecided")).toBeTruthy();
  expect(screen.getByText("You connected github")).toBeTruthy();
  expect(screen.getByText("slack — not connected")).toBeTruthy();
});

test("steps the model folded away collapse to the fold's reason and open on a click", () => {
  const first = search("rain", `[result#${FIRST}]\n{}`);
  const second = search("snow", `[result#${SECOND}]\n{}`);
  const fold: Tool = {
    kind: "tool",
    name: "fold",
    args: { first: `result#${FIRST}`, last: `result#${SECOND}` },
    result: `[fold#${FOLD}]\n${JSON.stringify({ first: FIRST, last: SECOND, reason: "weather is settled" })}`,
  };
  const entries = [first, second, fold];
  render(
    <PointerProvider entries={entries}>
      <WorkBlock entries={entries} before={[]} live={false} busy={false} onOpenFile={() => {}} />
    </PointerProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /Worked/ }));
  expect(screen.getByText("2 steps folded away")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Show the folded steps" }));
  expect(screen.getByRole("button", { name: "Hide the folded steps" })).toBeTruthy();
  expect(screen.getByText(/rain/)).toBeTruthy();
});

test("work that only forked has no Worked line over its forks", () => {
  block([{ kind: "tool", name: "fork", args: { reason: "Count the rain" }, result: '{"refusal":"not_allowed"}' }]);
  expect(screen.queryByText("Worked")).toBeNull();
});

test("a fork call is no step: the line counts the others, and the timeline leaves it out", () => {
  const fork: Tool = { kind: "tool", name: "fork", args: { reason: "Count the rain" }, result: '{"refusal":"not_allowed"}' };
  block([search("rain", "{}"), fork]);
  const head = screen.getByRole("button", { name: /Worked/ });
  expect(head.textContent).toBe("Worked1 step");
  fireEvent.click(head);
  expect(screen.queryByText("Count the rain")).toBeNull();
});
