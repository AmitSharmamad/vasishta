// A tool call reads as one sentence with its outcome, opens to its card, and shows its step number, links and judge's word.
import { afterEach, expect, spyOn, test } from "bun:test";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { Step, seconds, useElapsed } from "@/components/chat/steps";
import { PointerProvider } from "@/components/chat/pointers";
import { WorkProvider, type WorkClock } from "@/components/chat/rail";
import type { Entry } from "@/lib/chat-stream";
import { setPref } from "@/lib/prefs";

type Tool = Extract<Entry, { kind: "tool" }>;

const HASH = "abcdef123456";
const OTHER = "123456abcdef";

afterEach(() => {
  setPref("view", "human");
});

function searchCall(result?: string, extra: Partial<Tool> = {}): Tool {
  return { kind: "tool", name: "search", args: { query: "weather", services: ["metoffice"] }, result, ...extra };
}

function clock(numbers: [string, number][], order: [object, number][], links: WorkClock["links"] = new Map()): WorkClock {
  return {
    numbers: new Map(numbers),
    order: new Map(order),
    span: null,
    bars: false,
    links,
    hovered: null,
    hover: () => {},
  };
}

test("a span of time reads in tenths of a second, then minutes and seconds", () => {
  expect(seconds(2300)).toBe("2.3s");
  expect(seconds(-5)).toBe("0.0s");
  expect(seconds(72_000)).toBe("1m 12s");
});

test("the elapsed time is frozen once the call ends, and absent without a start", () => {
  expect(renderHook(() => useElapsed(1000, 3500, false)).result.current).toBe("2.5s");
  expect(renderHook(() => useElapsed(undefined, 3500, false)).result.current).toBeNull();
  expect(renderHook(() => useElapsed(1000, undefined, false)).result.current).toBeNull();
});

test("a running call's elapsed time counts from its start", () => {
  const { result, unmount } = renderHook(() => useElapsed(Date.now() - 2000, undefined, true));
  expect(result.current).toMatch(/^2\.\ds$/);
  unmount();
});

test("a finished search reads as a past sentence and opens its card on a click", () => {
  render(<Step entry={searchCall(`[result#${HASH}]\n{"hits":[]}`)} busy={false} />);
  const row = screen.getByRole("button", { expanded: false, name: /Searched/ });
  expect(row.textContent).toContain("metoffice for “weather”");
  fireEvent.click(row);
  expect(screen.getByRole("button", { name: "Hide the card" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Copy the result" })).toBeTruthy();
  expect(screen.getAllByText(`result#${HASH}`).length).toBeGreaterThan(0);
});

test("the copy button copies the result without its stamp", async () => {
  const written: string[] = [];
  const clipboard = spyOn(navigator.clipboard, "writeText").mockImplementation(async (text: string) => {
    written.push(text);
  });
  render(<Step entry={searchCall(`[result#${HASH}]\nplain words`)} busy={false} defaultOpen />);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Copy the result" }));
  });
  expect(written).toEqual(["plain words"]);
  clipboard.mockRestore();
});

test("a call that carried a reason reads the reason", () => {
  render(<Step entry={{ kind: "tool", name: "python", args: { code: "print(1)", reason: "add the totals" }, result: "{}" }} busy={false} />);
  expect(screen.getByText("add the totals")).toBeTruthy();
});

test("a call still on the wire shows it runs and how long it has taken", () => {
  const { unmount } = render(<Step entry={searchCall(undefined, { startedAt: Date.now() - 1500 })} busy />);
  expect(screen.getByText("running")).toBeTruthy();
  expect(screen.getByText(/Searching/)).toBeTruthy();
  expect(screen.getByText(/^1\.\ds$/)).toBeTruthy();
  unmount();
});

test("a call with no result after the turn says so, and one held for the user says it waited", () => {
  render(<Step entry={searchCall()} busy={false} />);
  expect(screen.getByText("No result")).toBeTruthy();
  render(<Step entry={searchCall()} busy awaited />);
  expect(screen.getByText("Waited for you")).toBeTruthy();
});

test("a call the agent did not wait for stays running", () => {
  render(<Step entry={{ kind: "tool", name: "bash", args: { script: "sleep 60" }, result: '{"running":true}' }} busy={false} />);
  expect(screen.getByText("running")).toBeTruthy();
});

test("a refused call shows the refusal as its outcome", () => {
  render(<Step entry={searchCall('{"refusal":"not_found"}')} busy={false} />);
  expect(screen.getByText("not found")).toBeTruthy();
});

test("a call that took no time says under a tenth of a second", () => {
  render(<Step entry={searchCall("{}", { startedAt: 100, endedAt: 120 })} busy={false} />);
  expect(screen.getByText("<0.1s")).toBeTruthy();
});

test("a running install shows how many services are done and which runs now", () => {
  render(
    <Step
      entry={{
        kind: "tool",
        name: "install",
        args: { specs: [{ name: "a" }, { name: "b" }, { name: "c" }] },
        installing: [
          { name: "a", state: "installed", index: 0, total: 3 },
          { name: "b", state: "refused", index: 1, total: 3 },
          { name: "c", state: "started", index: 2, total: 3 },
        ],
      }}
      busy
    />,
  );
  const bar = screen.getByRole("progressbar", { name: "Services installed" });
  expect(bar.getAttribute("aria-valuenow")).toBe("2");
  expect(screen.getByText("2 of 3")).toBeTruthy();
  expect(screen.getByText("1 refused")).toBeTruthy();
});

test("the judge's word on the citation, each document, the reason and each link shows beside the outcome", () => {
  render(
    <Step
      entry={searchCall("{}", {
        judgment: {
          support: "does_not",
          probability: 0.2,
          arguments_follow: 1,
          documents: {
            "document#aaaaaaaaaaaa": { support: "supports", probability: 0.9, arguments_follow: 1 },
            "document#bbbbbbbbbbbb": { support: "does_not", probability: 0.1, arguments_follow: 0 },
          },
          reason: "fails",
          reason_strength: 0.3,
          links: [
            { pointer: "user#cccccccccccc", question: "ask", answer: "holds", strength: 0.8 },
            { pointer: "user#dddddddddddd", question: "needed", answer: "unjudged", strength: null },
          ],
        },
      })}
      busy={false}
    />,
  );
  expect(screen.getByText("· does not 0.20")).toBeTruthy();
  expect(screen.getByText("· document#bbbbbbbbbbbb does not 0.10")).toBeTruthy();
  expect(screen.getByText("· reason fails 0.30")).toBeTruthy();
  expect(screen.getByText("· ask holds")).toBeTruthy();
  expect(screen.queryByText("· needed unjudged")).toBeNull();
});

test("the agent view shows the call as the model made it and the result word for word", () => {
  setPref("view", "agent");
  render(<Step entry={searchCall(`[result#${HASH}]\nfound`)} busy={false} defaultOpen />);
  expect(screen.getAllByText(/^search\(/).length).toBeGreaterThan(0);
  expect(screen.getByText(`[result#${HASH}]\nfound`, { normalizer: (text) => text })).toBeTruthy();
});

test("inside a fold the step shows its number, a retry, a staged file and the steps it cites", () => {
  const failed = searchCall('{"refusal":"timeout"}');
  const entry = searchCall(`[result#${HASH}]\n{}`, { args: { query: "weather", citations: [`result#${OTHER}`] } });
  const work = clock(
    [[OTHER, 1]],
    [[entry, 3]],
    new Map([
      [
        entry,
        [
          { kind: "retry", n: 2, from: failed },
          { kind: "file", n: 1, from: failed },
        ],
      ],
    ]),
  );
  render(
    <WorkProvider value={work}>
      <Step entry={entry} busy={false} />
    </WorkProvider>,
  );
  expect(screen.getByText("Step 3")).toBeTruthy();
  expect(screen.getByText("retries step 2")).toBeTruthy();
  expect(screen.getByText("file from step 1")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Step 1" })).toBeTruthy();
});

test("a jump to a step's pointer opens its card", () => {
  const entry = searchCall(`[result#${HASH}]\n{}`);
  function Jumped({ children }: { children: ReactNode }) {
    return (
      <PointerProvider entries={[entry]} at={HASH}>
        {children}
      </PointerProvider>
    );
  }
  render(
    <Jumped>
      <Step entry={entry} busy={false} />
    </Jumped>,
  );
  expect(screen.getByRole("button", { name: "Hide the card" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Hide the card" }));
  expect(screen.getByRole("button", { name: "Show the card" })).toBeTruthy();
});

test("a fold's row counts the steps its block hides", () => {
  const first = searchCall(`[result#${OTHER}]\n{}`);
  const fold: Tool = {
    kind: "tool",
    name: "fold",
    args: { first: `result#${OTHER}`, last: `result#${OTHER}` },
    result: `[fold#${HASH}]\n{"first":"${OTHER}","last":"${OTHER}","reason":"done with it"}`,
  };
  render(
    <PointerProvider entries={[first, fold]}>
      <Step entry={fold} busy={false} />
    </PointerProvider>,
  );
  expect(screen.getByText("1 folded")).toBeTruthy();
});
