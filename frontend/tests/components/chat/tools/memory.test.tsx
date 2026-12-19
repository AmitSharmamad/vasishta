// Memories as notes: what was kept, what came back, the change a revise made, and the note a forget struck.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { ForgetCard, Kind, MemoryDiff, MemoryNote, RecallList, RememberCard } from "@/components/chat/tools/memory";
import type { Memory } from "@/components/chat/tools/types";

const NOTE: Memory = { id: 12, type: "fact", body: "Ada leads the team", tags: ["work"] };

test("a kind says fact or procedure", () => {
  render(
    <>
      <Kind type="fact" />
      <Kind type="procedure" />
    </>,
  );
  expect(screen.getByText("Fact")).toBeTruthy();
  expect(screen.getByText("Procedure")).toBeTruthy();
});

test("a note shows its id, trust, state and tags, and can be struck", () => {
  render(<MemoryNote memory={{ ...NOTE, untrusted: true, state: "staged" }} struck />);
  expect(screen.getByText("#12")).toBeTruthy();
  expect(screen.getByText("work")).toBeTruthy();
  expect(screen.getByText("Ada leads the team").className).toContain("line-through");
});

test("a kept memory shows the note as saved, or staged until it proves out", () => {
  const saved = render(<RememberCard call={{ args: { body: "Deploy on Fridays", tags: ["ops"] }, result: { id: 3, state: "live" }, ms: 40 }} />);
  expect(screen.getByText("Saved")).toBeTruthy();
  expect(screen.getByText("40 ms")).toBeTruthy();
  expect(screen.getByText("Deploy on Fridays")).toBeTruthy();
  saved.unmount();
  render(<RememberCard call={{ args: { body: "x", memory_type: "procedure" }, result: { id: 4, state: "staged", untrusted: true } }} />);
  expect(screen.getByText("Staged until it proves out")).toBeTruthy();
});

test("a failed remember shows the refusal in words", () => {
  render(<RememberCard call={{ args: { body: "x" }, error: { code: "x", refusal: "malformed_call", message: "body is empty" } }} />);
  expect(screen.getByText("Malformed call")).toBeTruthy();
  expect(screen.getByText("body is empty")).toBeTruthy();
});

test("recalled memories list in the order found, and none says so", () => {
  const found = render(<RecallList call={{ args: { query: "team", tags: ["work"] }, result: { memories: [NOTE] }, ms: 9 }} />);
  expect(screen.getByText("1 memory")).toBeTruthy();
  expect(screen.getByText("Ada leads the team")).toBeTruthy();
  found.unmount();
  const none = render(<RecallList call={{ args: { query: "x" }, result: { memories: [] } }} />);
  expect(screen.getByText("Nothing remembered matches this yet.")).toBeTruthy();
  none.unmount();
  const failed = render(<RecallList call={{ args: { query: "x" }, error: { code: "timeout" } }} />);
  expect(screen.getByText("Timeout")).toBeTruthy();
  failed.unmount();
  const running = render(<RecallList call={{ args: { query: "x" }, running: true }} />);
  expect(screen.getByText("x")).toBeTruthy();
  running.unmount();
});

test("a revise shows the old note struck above the new", () => {
  render(<MemoryDiff call={{ args: { memory_id: 12, body: "Ada and Bob lead" }, result: { id: 12, before: NOTE }, ms: 5 }} />);
  expect(screen.getByText("Was")).toBeTruthy();
  expect(screen.getByText("Ada leads the team").className).toContain("line-through");
  expect(screen.getByText("Ada and Bob lead")).toBeTruthy();
});

test("a revise with nothing to compare shows the new words, or nothing", () => {
  const words = render(<MemoryDiff call={{ args: { memory_id: 1, body: "New text" }, running: true }} />);
  expect(screen.getByText("New text")).toBeTruthy();
  words.unmount();
  const bare = render(<MemoryDiff call={{ args: { memory_id: 1 } }} />);
  expect(screen.getByText("#1")).toBeTruthy();
  bare.unmount();
  render(<MemoryDiff call={{ args: { memory_id: 1 }, error: { code: "not_found" } }} />);
  expect(screen.getByText("Not found")).toBeTruthy();
});

test("a forget shows the note struck, kept for the record", () => {
  const forgot = render(<ForgetCard call={{ args: { memory_id: 12 }, result: { id: 12, state: "revoked", memory: NOTE }, ms: 2 }} />);
  expect(screen.getByText("Revoked, kept for the record")).toBeTruthy();
  expect(screen.getByText("Ada leads the team").className).toContain("line-through");
  forgot.unmount();
  const failed = render(<ForgetCard call={{ args: { memory_id: 12 }, error: { code: "gone" } }} />);
  expect(screen.getByText("Gone")).toBeTruthy();
  failed.unmount();
  render(<ForgetCard call={{ args: { memory_id: 12 }, result: { id: 12, state: "revoked" } }} />);
  expect(screen.queryByRole("article")).toBeNull();
});
