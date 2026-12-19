// The home page's sample run plays its steps on a clock, the tabs pick a run, and reduced motion shows the last frame.
import "@/components/os/apps";
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LiveRun } from "@/components/vasishta/home/live-run";

afterEach(() => {
  mock.restore();
});

function reduceMotion() {
  spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

function progress(): string {
  const bar = document.querySelector(".live-run [aria-hidden] > div") as HTMLElement | null;
  return bar?.style.width ?? "";
}

test("under reduced motion a run shows its last frame, every step done and the answer whole", () => {
  reduceMotion();
  render(<LiveRun />);
  expect(screen.getByText("Refund the duplicate charge on order 4417.")).toBeDefined();
  expect(screen.getByText("201 · refunded")).toBeDefined();
  expect(screen.getByText("You allowed the call")).toBeDefined();
  expect(screen.getByText(/Refunded ch_3P9, the later of the two charges/)).toBeDefined();
  expect(progress()).toBe("100%");
});

test("a tab picks its run", () => {
  reduceMotion();
  render(<LiveRun />);
  fireEvent.click(screen.getByRole("button", { name: "Watch" }));
  expect(screen.getByRole("button", { name: "Watch" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText("Tell me when a GitHub issue is labelled bug.")).toBeDefined();
  expect(screen.getByText("issues.labeled")).toBeDefined();
});

test("with motion the run starts with the ask alone and its clock moves on", async () => {
  render(<LiveRun />);
  expect(screen.getByText("Refund the duplicate charge on order 4417.")).toBeDefined();
  expect(screen.queryByText("Find how Stripe refunds a charge")).toBeNull();
  expect(progress()).toBe("0%");
  await waitFor(() => expect(progress()).not.toBe("0%"));
});

/** Holds the run's clock so a test moves it by hand, one 50 ms tick at a time. */
function holdClock(): (ticks: number) => void {
  let tick: () => void = () => {};
  spyOn(window, "setInterval").mockImplementation(((callback: () => void) => {
    tick = callback;
    return 1;
  }) as unknown as typeof setInterval);
  return (ticks: number) => {
    act(() => {
      for (let i = 0; i < ticks; i++) tick();
    });
  };
}

test("on its clock a step runs, the approval waits, the answer types, and the next run follows", () => {
  const advance = holdClock();
  render(<LiveRun />);
  advance(20);
  expect(screen.getByText("Find how Stripe refunds a charge")).toBeDefined();
  expect(screen.queryByText("2 operations")).toBeNull();
  advance(60);
  expect(screen.getByText("wants to run a tool call")).toBeDefined();
  expect(screen.getByText("POST /v1/refunds for ch_3P9")).toBeDefined();
  advance(62);
  expect(screen.getByText("You allowed the call")).toBeDefined();
  expect(screen.queryByText(/goes back to the card in 5 to 10 days/)).toBeNull();
  advance(200);
  expect(screen.getByRole("button", { name: "Install" }).getAttribute("aria-pressed")).toBe("true");
});
