// The players' frames: docked over their host and hidden when out of view, or floating in a card that moves, docks and closes.
import { afterEach, expect, test } from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { FloatingLayer } from "@/components/chat/render/floating-layer";
import { claimFrame, closeFrame, placeFrame, popOut, releaseFrame, useFrames } from "@/lib/floating";

const KEY = "https://www.youtube-nocookie.com/embed/abc";

afterEach(() => {
  act(() => closeFrame(KEY));
});

function claim() {
  act(() => claimFrame(KEY, { src: KEY, title: "A talk", allow: "autoplay" }));
}

test("no frames draw nothing", () => {
  const { container } = render(<FloatingLayer />);
  expect(container.innerHTML).toBe("");
});

test("a docked frame with no box is hidden but kept", () => {
  render(<FloatingLayer />);
  claim();
  const frame = screen.getByTitle("A talk");
  expect(frame.getAttribute("src")).toBe(KEY);
  expect((frame.parentElement?.parentElement as HTMLElement).style.visibility).toBe("hidden");
});

test("a docked frame sits over its host, clipped to what scrolls", () => {
  render(<FloatingLayer />);
  claim();
  act(() => placeFrame(KEY, { left: 10, top: 50, width: 320, height: 180 }, { left: 0, top: 100, width: 800, height: 600 }));
  const wrapper = screen.getByTitle("A talk").parentElement?.parentElement as HTMLElement;
  expect(wrapper.style.left).toBe("10px");
  expect(wrapper.style.clipPath).toBe("inset(50px 0px 0px 0px)");
});

test("a floating frame is a card that docks back and closes", () => {
  render(<FloatingLayer />);
  claim();
  act(() => popOut(KEY));
  expect(screen.getByRole("region", { name: "Playing A talk" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Back into the answer" }));
  expect(screen.queryByRole("region")).toBeNull();
  act(() => popOut(KEY));
  fireEvent.click(screen.getByRole("button", { name: "Close player" }));
  expect(screen.queryByTitle("A talk")).toBeNull();
});

test("a floating frame whose host left plays on with no way back", () => {
  render(<FloatingLayer />);
  claim();
  act(() => popOut(KEY));
  act(() => releaseFrame(KEY));
  expect(screen.queryByRole("button", { name: "Back into the answer" })).toBeNull();
});

test("dragging the card's bar drops it where the pointer goes", () => {
  const latest: { spot: { x: number; y: number } | null } = { spot: null };
  function Probe() {
    latest.spot = useFrames().get(KEY)?.spot ?? null;
    return null;
  }
  render(
    <>
      <FloatingLayer />
      <Probe />
    </>,
  );
  claim();
  act(() => popOut(KEY));
  const bar = screen.getByText("A talk").parentElement as HTMLElement;
  bar.setPointerCapture = () => {};
  fireEvent.pointerDown(bar, { clientX: 0, clientY: 0, pointerId: 1 });
  fireEvent.pointerMove(bar, { clientX: 40, clientY: 30, pointerId: 1 });
  fireEvent.pointerUp(bar);
  expect(latest.spot).toEqual({ x: 40, y: 30 });
  fireEvent.pointerMove(bar, { clientX: 90, clientY: 90 });
  expect(latest.spot).toEqual({ x: 40, y: 30 });
  fireEvent.pointerCancel(bar);
});
