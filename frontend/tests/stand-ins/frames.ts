// A stand-in for the browser's frame clock and resize observer, so a test runs a game's frames one at a time.
import { spyOn } from "bun:test";

export type Frames = {
  /** Moves the clock on by `ms` and runs the newest frame callback at that time. */
  run: (ms: number) => void;
  /** Whether the frames were cancelled. */
  cancelled: () => boolean;
  restore: () => void;
};

/** A resize observer that reports once, as soon as it is told what to watch. */
class ReportingObserver {
  constructor(private report: ResizeObserverCallback) {}
  observe() {
    this.report([], this as unknown as ResizeObserver);
  }
  unobserve() {}
  disconnect() {}
}

export function standInFrames(): Frames {
  const callbacks: FrameRequestCallback[] = [];
  let stopped = false;
  let clock = 0;
  const before = globalThis.ResizeObserver;
  const request = spyOn(globalThis, "requestAnimationFrame").mockImplementation((callback) => {
    // The clock starts when the game first asks for a frame, just after it read the time itself.
    if (callbacks.length === 0) clock = performance.now();
    callbacks.push(callback);
    return callbacks.length;
  });
  const cancel = spyOn(globalThis, "cancelAnimationFrame").mockImplementation(() => {
    stopped = true;
  });
  globalThis.ResizeObserver = ReportingObserver as unknown as typeof ResizeObserver;
  return {
    run: (ms) => {
      clock += ms;
      callbacks[callbacks.length - 1](clock);
    },
    cancelled: () => stopped,
    restore: () => {
      request.mockRestore();
      cancel.mockRestore();
      globalThis.ResizeObserver = before;
    },
  };
}
