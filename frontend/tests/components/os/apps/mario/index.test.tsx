// The Mario window: it fits the canvas, hands keys to the game only while focused, and draws each frame it is given.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { MarioApp } from "@/components/os/apps/mario";
import { standInCanvas, type Canvases } from "../../../../stand-ins/canvas";
import { standInFrames, type Frames } from "../../../../stand-ins/frames";

let canvases: Canvases;
let frames: Frames;

beforeEach(() => {
  canvases = standInCanvas();
  frames = standInFrames();
});

afterEach(() => {
  canvases.restore();
  frames.restore();
});

/** Runs a frame as if `ms` had passed, and gives the words it wrote. */
function frame(ms: number) {
  canvases.calls.length = 0;
  frames.run(ms);
  return canvases.named("fillText").map((call) => call.args[0]);
}

function app() {
  return screen.getByRole("application", { name: "Mario" });
}

test("the window takes the focus and the first frame shows the title", () => {
  render(<MarioApp />);
  expect(document.activeElement).toBe(app());
  expect(frame(0)).toContain("MARIO");
  expect(app().querySelector("canvas")?.style.width).toBe("0px");
});

test("Enter while focused starts the game at the first level's card", () => {
  render(<MarioApp />);
  fireEvent.focus(app());
  fireEvent.keyDown(app(), { code: "Enter" });
  expect(frame(20)).toContain("LEVEL 1");
});

test("the game's keys are taken, and keys with a modifier or of no use pass by", () => {
  render(<MarioApp />);
  for (const code of ["Space", "KeyC", "ArrowRight", "ShiftLeft"]) {
    expect(fireEvent.keyDown(app(), { code })).toBe(false);
    fireEvent.keyUp(app(), { code });
  }
  expect(fireEvent.keyDown(app(), { code: "KeyQ" })).toBe(true);
  expect(fireEvent.keyDown(app(), { code: "Space", ctrlKey: true })).toBe(true);
});

test("losing the focus pauses the game, and a press takes it back", () => {
  render(<MarioApp />);
  fireEvent.keyDown(app(), { code: "Enter" });
  frame(20);
  fireEvent.keyDown(app(), { code: "ArrowRight" });
  fireEvent.blur(app());
  expect(frame(20)).toContain("PAUSED");
  fireEvent.pointerDown(app());
  expect(document.activeElement).toBe(app());
});

test("closing the window stops the frames", () => {
  const { unmount } = render(<MarioApp />);
  unmount();
  expect(frames.cancelled()).toBe(true);
});
