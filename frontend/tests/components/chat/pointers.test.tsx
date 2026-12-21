// Pointers in a chat link to the row that made them, copy themselves, light the far end, and show what they name.
import { afterEach, expect, spyOn, test } from "bun:test";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  Citation,
  InlinePointer,
  PointerChip,
  PointerProvider,
  anchorId,
  useLitRow,
  usePointers,
} from "@/components/chat/pointers";
import type { Entry } from "@/lib/chat-stream";
import type { Link } from "@/lib/agent-stream";
import { answer, asked, json } from "../../fetch";

const FOUND = "aaaaaaaaaaaa";
const CITING = "bbbbbbbbbbbb";
const CARRIED = "cccccccccccc";

const ENTRIES: Entry[] = [
  { kind: "user", text: "find it", pointer: "111111111111" },
  { kind: "memories", memories: [{ id: "dddddddddddd", kind: "procedure", body: "always ask first", answer: "steers", injected: true }] },
  { kind: "tool", name: "fetch", args: { reason: "read the docs" }, result: `[result#${FOUND}]\nthe docs say yes` },
  { kind: "tool", name: "search", args: { citations: [`result#${FOUND}`] }, result: `[result#${CITING}]\n{}` },
  { kind: "answer", text: "Yes.", pointer: "222222222222" },
  { kind: "opening", chat: "older-chat", brief: "go on", pointers: [{ pointer: CARRIED, tool: "search", reason: "carried" }] },
];

afterEach(() => {
  spyOn(navigator.clipboard, "writeText").mockRestore();
});

function inChat(children: ReactNode, entries: Entry[] = ENTRIES, at?: string) {
  return render(
    <PointerProvider entries={entries} at={at}>
      {children}
    </PointerProvider>,
  );
}

function Lit({ hash, refs }: { hash: string | null; refs: string[] }) {
  return <span data-testid="lit">{useLitRow(hash, refs) ? "lit" : "dark"}</span>;
}

function Target() {
  const { target, checks } = usePointers();
  return (
    <span data-testid="target">
      {target ? `${target.hash}:${target.n}` : "none"}|{[...checks.entries()].map(([k, v]) => `${k}=${v}`).join(",")}
    </span>
  );
}

test("a bubble's DOM id is its hash after p-", () => {
  expect(anchorId(FOUND)).toBe(`p-${FOUND}`);
});

test("a citation of a row in this chat is a link that jumps there", () => {
  inChat(
    <>
      <PointerChip pointer={`result#${FOUND}`} />
      <Target />
    </>,
  );
  const chip = screen.getByRole("button", { name: `result#${FOUND}` });
  expect(chip.getAttribute("title")).toBe("Go to the cited result");
  fireEvent.click(chip);
  expect(screen.getByTestId("target").textContent).toStartWith(`${FOUND}:1`);
});

test("a citation of nothing in this chat is struck through and disabled", () => {
  inChat(<PointerChip pointer="result#999999999999" />);
  const chip = screen.getByRole("button", { name: "result#999999999999" });
  expect(chip.getAttribute("title")).toBe("Not in this transcript");
  expect(chip.hasAttribute("disabled")).toBe(true);
});

test("a row's own chip copies its pointer, and says when a later call cites it", async () => {
  const written: string[] = [];
  spyOn(navigator.clipboard, "writeText").mockImplementation(async (text: string) => {
    written.push(text);
  });
  inChat(<PointerChip pointer={`result#${FOUND}`} own />);
  const chip = screen.getByRole("button", { name: `result#${FOUND}` });
  expect(chip.getAttribute("title")).toBe("Cited by a later call — click to copy");
  await act(async () => {
    fireEvent.click(chip);
  });
  expect(written).toEqual([`result#${FOUND}`]);
});

test("a bare hash reads with a leading #", () => {
  inChat(<PointerChip pointer={CITING} own />);
  expect(screen.getByRole("button", { name: `#${CITING}` }).getAttribute("title")).toBe("Copy this pointer");
});

test("resting on a citation lights the row it names, and leaving lets it go", () => {
  inChat(
    <>
      <PointerChip pointer={`result#${FOUND}`} />
      <Lit hash={FOUND} refs={[]} />
      <Lit hash={CITING} refs={[`result#${FOUND}`]} />
    </>,
  );
  const [cited, citing] = screen.getAllByTestId("lit");
  expect(cited!.textContent).toBe("dark");
  fireEvent.mouseEnter(screen.getByRole("button", { name: `result#${FOUND}` }));
  expect(cited!.textContent).toBe("lit");
  expect(citing!.textContent).toBe("dark");
  fireEvent.mouseLeave(screen.getByRole("button", { name: `result#${FOUND}` }));
  expect(cited!.textContent).toBe("dark");
});

test("resting on a row's own chip lights the rows that cite it", () => {
  inChat(
    <>
      <PointerChip pointer={`result#${FOUND}`} own />
      <Lit hash={CITING} refs={[`result#${FOUND}`]} />
    </>,
  );
  fireEvent.focus(screen.getByRole("button", { name: `result#${FOUND}` }));
  expect(screen.getByTestId("lit").textContent).toBe("lit");
});

test("a result carried from another chat links back to it there", () => {
  inChat(<PointerChip pointer={`result#${CARRIED}`} />);
  const link = screen.getByRole("link", { name: `result#${CARRIED}` });
  expect(link.getAttribute("href")).toBe(`/chat/older-chat#p-${CARRIED}`);
});

test("the provider jumps once to the pointer it is told to open", () => {
  inChat(<Target />, ENTRIES, FOUND);
  expect(screen.getByTestId("target").textContent).toStartWith(`${FOUND}:1`);
});

test("a dry run's install and update facts are kept by service", () => {
  const entries: Entry[] = [
    {
      kind: "tool",
      name: "install",
      args: { dry_run: true },
      result: JSON.stringify([{ name: "github", installed: { operations: 28, auth: "key" } }, { name: "bad" }]),
    },
    { kind: "tool", name: "update", args: { dry_run: true }, result: JSON.stringify([{ name: "slack", updated: { added: 3, changed: 1 } }]) },
    { kind: "tool", name: "install", args: { dry_run: true }, result: "not json" },
  ];
  inChat(<Target />, entries);
  expect(screen.getByTestId("target").textContent).toBe(
    "none|github=28 operations · key auth,slack=3 added · 1 changed · 0 dropped",
  );
});

test("a pointer the model wrote is a chip when its row is here, a link for a chat, and plain words otherwise", () => {
  inChat(
    <p>
      <InlinePointer pointer={`result#${FOUND}`} />
      <InlinePointer pointer="chat#abc" />
      <InlinePointer pointer="result#999999999999" />
    </p>,
  );
  expect(screen.getByRole("button", { name: `result#${FOUND}` })).toBeTruthy();
  expect(screen.getByRole("link", { name: "chat#abc" }).getAttribute("href")).toBe("/chat/abc");
  expect(screen.getByText("result#999999999999")).toBeTruthy();
});

test("a citation of nothing known shows the chip alone", () => {
  inChat(
    <Citation pointer="result#999999999999">
      <span>chip</span>
    </Citation>,
  );
  expect(screen.getByText("chip").getAttribute("data-state")).toBeNull();
});

test("a citation of a row here opens a card with what it names and the judge's answers", async () => {
  const links: Link[] = [
    { pointer: `result#${FOUND}`, question: "result", answer: "holds", strength: 0.8 },
    { pointer: `result#${FOUND}`, question: "needed", answer: "fails", strength: null },
  ];
  inChat(
    <Citation pointer={`result#${FOUND}`} links={links}>
      <button type="button">chip</button>
    </Citation>,
  );
  fireEvent.pointerEnter(screen.getByText("chip"), { pointerType: "mouse" });
  fireEvent.focus(screen.getByText("chip"));
  await waitFor(() => expect(screen.getByText("Documentation · fetch — read the docs")).toBeTruthy());
  expect(screen.getByText("the docs say yes")).toBeTruthy();
  expect(screen.getByText("gives this call a fact or a value")).toBeTruthy();
  expect(screen.getByText("holds 0.80")).toBeTruthy();
  expect(screen.getByText("fails")).toBeTruthy();
});

test("a memory the chat never showed is read from the store for its card", async () => {
  answer("GET /api/agent/memories", json([{ id: "eeeeeeee-eeee-0000", kind: "fact", body: "lives in Leeds" }]));
  inChat(
    <Citation pointer="memory#eeeeeeeeeeee">
      <button type="button">chip</button>
    </Citation>,
  );
  await waitFor(() => expect(asked.some((call) => call.url.endsWith("/api/agent/memories"))).toBe(true));
  fireEvent.focus(screen.getByText("chip"));
  await waitFor(() => expect(screen.getByText("lives in Leeds")).toBeTruthy());
  expect(screen.getByText("Memory · fact")).toBeTruthy();
});

test("a document is read from the agent for its card", async () => {
  answer("GET /api/agent/documents/ffffffffffff", json({ service: "github", key: "repos/list", content: "Lists repos." }));
  inChat(
    <Citation pointer="document#ffffffffffff">
      <button type="button">chip</button>
    </Citation>,
  );
  await waitFor(() => expect(asked.some((call) => call.url.endsWith("/documents/ffffffffffff"))).toBe(true));
  fireEvent.focus(screen.getByText("chip"));
  await waitFor(() => expect(screen.getByText("Documentation · github · repos/list")).toBeTruthy());
  expect(screen.getByText("Lists repos.")).toBeTruthy();
});
