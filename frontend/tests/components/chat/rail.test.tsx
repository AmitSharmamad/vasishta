// The rail a fold's steps hang on: numbers, nodes, time bars on the fold's clock, and "from" chips that jump.
import { expect, test } from "bun:test";
import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { BarSlot, FromStep, Node, StepNumber, TimeBar, WorkProvider, useNow, type WorkClock } from "@/components/chat/rail";
import { PointerProvider, usePointers } from "@/components/chat/pointers";

function clock(bars: boolean, span: WorkClock["span"], numbers: [string, number][] = []): WorkClock {
  return {
    numbers: new Map(numbers),
    order: new Map(),
    span,
    bars,
    links: new Map(),
    hovered: null,
    hover: () => {},
  };
}

function onRail(work: WorkClock, children: ReactNode) {
  return render(<WorkProvider value={work}>{children}</WorkProvider>);
}

function barOf(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>("[aria-hidden] > span");
}

test("a step's number shows in its column, and none shows empty", () => {
  render(
    <p>
      <StepNumber n={4} />
      <StepNumber n={null} />
    </p>,
  );
  expect(screen.getByText("4")).toBeTruthy();
});

test("a running node orbits, a failed one does not", () => {
  const { container } = render(
    <>
      <Node state="running">a</Node>
      <Node state="failed">b</Node>
      <Node state="idle" tone="you">
        c
      </Node>
    </>,
  );
  expect(container.querySelectorAll(".orbit").length).toBe(1);
});

test("outside a fold there is no time bar and no bar slot", () => {
  const { container } = render(
    <>
      <TimeBar startedAt={1} endedAt={2} />
      <BarSlot />
    </>,
  );
  expect(container.innerHTML).toBe("");
});

test("a step's bar sits at its share of the fold's clock", () => {
  const { container } = onRail(clock(true, { start: 0, end: 1000 }), <TimeBar startedAt={250} endedAt={750} tone="danger" />);
  const bar = barOf(container);
  expect(bar?.style.left).toBe("25%");
  expect(bar?.style.width).toBe("50%");
});

test("a running step's bar runs to the clock's end, never thinner than a sliver", () => {
  const { container } = onRail(clock(true, { start: 0, end: 1000 }), <TimeBar startedAt={1000} tone="live" />);
  expect(barOf(container)?.style.width).toBe("1.2%");
});

test("a step with no start keeps the bar's room empty", () => {
  const { container } = onRail(
    clock(true, null),
    <>
      <TimeBar />
      <BarSlot />
    </>,
  );
  expect(container.querySelectorAll("span").length).toBe(2);
  expect(barOf(container)).toBeNull();
});

test("now ticks while active and is null otherwise", async () => {
  const idle = renderHook(() => useNow(false));
  expect(idle.result.current).toBeNull();
  const live = renderHook(() => useNow(true));
  await waitFor(() => expect(live.result.current).not.toBeNull());
  live.unmount();
});

function Jumped() {
  const { target } = usePointers();
  return <span data-testid="jumped">{target?.hash ?? "none"}</span>;
}

test("a pointer another step made reads as that step's number and jumps to it", () => {
  render(
    <PointerProvider entries={[]}>
      <WorkProvider value={clock(false, null, [["aaaaaaaaaaaa", 2]])}>
        <FromStep pointer="result#aaaaaaaaaaaa" />
        <Jumped />
      </WorkProvider>
    </PointerProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Step 2" }));
  expect(screen.getByTestId("jumped").textContent).toBe("aaaaaaaaaaaa");
});

test("a pointer no step here made reads as the pointer", () => {
  render(<FromStep pointer="user#bbbbbbbbbbbb" />);
  expect(screen.getByRole("button", { name: "user#bbbbbbbbbbbb" })).toBeTruthy();
});
