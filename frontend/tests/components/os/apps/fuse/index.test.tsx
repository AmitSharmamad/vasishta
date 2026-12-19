// The Fuse window: it fits the canvas, hands keys to the game only while focused, and draws each frame it is given.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { FuseApp } from "@/components/os/apps/fuse";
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

function app() {
  return screen.getByRole("application", { name: "Fuse" });
}

/** The colour at the top left of the screen after a frame as if `ms` had passed. */
function corner(ms: number) {
  frames.run(ms);
  const canvas = app().querySelector("canvas");
  if (!canvas) throw new Error("no canvas");
  return canvases.pixel(canvas, 0, 0).join(",");
}

test("the window takes the focus and draws the title in black", () => {
  render(<FuseApp />);
  expect(document.activeElement).toBe(app());
  expect(corner(0)).toBe("0,0,0,255");
  expect(app().querySelector("canvas")?.style.width).toBe("0px");
});

test("Enter starts the game, and after its card the grey bar shows", () => {
  render(<FuseApp />);
  fireEvent.keyDown(app(), { code: "Enter" });
  corner(20);
  for (let i = 0; i < 10; i++) corner(250);
  expect(corner(20)).toBe("188,188,188,255");
});

test("the game's keys are taken, and keys with a modifier or of no use pass by", () => {
  render(<FuseApp />);
  for (const code of ["ArrowUp", "KeyD", "Space", "Enter"]) {
    expect(fireEvent.keyDown(app(), { code })).toBe(false);
    fireEvent.keyUp(app(), { code });
  }
  expect(fireEvent.keyDown(app(), { code: "ArrowUp" })).toBe(false);
  expect(fireEvent.keyDown(app(), { code: "ArrowUp" })).toBe(false);
  expect(fireEvent.keyDown(app(), { code: "Space", repeat: true })).toBe(false);
  expect(fireEvent.keyDown(app(), { code: "KeyQ" })).toBe(true);
  expect(fireEvent.keyDown(app(), { code: "Space", metaKey: true })).toBe(true);
});

test("losing the focus holds the game still, and a press takes the focus back", () => {
  render(<FuseApp />);
  fireEvent.blur(app());
  fireEvent.keyDown(app(), { code: "Enter" });
  expect(corner(250)).toBe("0,0,0,255");
  fireEvent.pointerDown(app());
  expect(document.activeElement).toBe(app());
});

test("closing the window stops the frames", () => {
  const { unmount } = render(<FuseApp />);
  unmount();
  expect(frames.cancelled()).toBe(true);
});
