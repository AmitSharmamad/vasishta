// The judge's rings on a call: one per cited thing with its percent, and what was asked on a rest or a tap.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { JudgeRings } from "@/components/chat/judge";
import { PointerProvider } from "@/components/chat/pointers";
import { JudgeMark } from "@/components/chat/score";
import type { Asked, Cited } from "@/lib/judge";

const ask: Asked = { pointer: "user#cccccccccccc", question: "ask", answer: "holds", strength: 0.96 };
const needed: Asked = { pointer: "memory#eeeeeeeeeeee", question: "needed", answer: "fails", strength: 0.42 };
const instructs: Asked = { pointer: "memory#eeeeeeeeeeee", question: "instructs", answer: "fails", strength: 0.12 };
const support: Asked = { pointer: "document#aaaaaaaaaaaa", question: "support", answer: "partly", strength: 0.6 };
const WORDS: Cited = { pointer: ask.pointer, kind: "user", asked: [ask], grade: ask };
const MEMORY: Cited = { pointer: needed.pointer, kind: "memory", asked: [instructs, needed], grade: needed };
const DOCUMENT: Cited = { pointer: support.pointer, kind: "document", asked: [support], grade: support };

function drawn(cited: Cited[]) {
  render(
    <PointerProvider entries={[{ kind: "user", text: "play chess", pointer: "cccccccccccc" }]}>
      <JudgeRings cited={cited} />
    </PointerProvider>,
  );
}

test("each cited thing is a ring with its name and percent", () => {
  drawn([WORDS, MEMORY]);
  expect(screen.getByRole("button", { name: /96% ?Your words/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: /42% ?Memory/ })).toBeTruthy();
});

test("a tap on a ring shows the thing's words, the question and its answer", async () => {
  drawn([WORDS]);
  fireEvent.click(screen.getByRole("button", { name: /Your words/ }));
  await waitFor(() => expect(screen.getByText("play chess")).toBeTruthy());
  expect(screen.getByText("Your words ask for this call, or for a task this call is a step toward.")).toBeTruthy();
  expect(screen.getAllByText("96%").length).toBe(2);
});

test("a memory's card shows the answer that grades it first", async () => {
  drawn([MEMORY]);
  fireEvent.click(screen.getByRole("button", { name: /Memory/ }));
  await waitFor(() => expect(screen.getAllByRole("listitem").length).toBe(2));
  const [first, second] = screen.getAllByRole("listitem");
  expect(first!.textContent).toContain("The memory is needed for this call.");
  expect(second!.textContent).toContain("The memory stands for an instruction you gave");
});

test("a document's card says which word the judge chose", async () => {
  drawn([DOCUMENT]);
  fireEvent.click(screen.getByRole("button", { name: /Document/ }));
  await waitFor(() => expect(screen.getByText(/Answer: partly\./)).toBeTruthy());
});

test("a closed step's mark names what failed, or only says it passed", () => {
  const { rerender } = render(<JudgeMark cited={[WORDS, MEMORY]} />);
  expect(screen.getByLabelText("Failed").parentElement!.textContent).toBe("Memory");
  rerender(<JudgeMark cited={[WORDS]} />);
  expect(screen.getByLabelText("Passed")).toBeTruthy();
});
