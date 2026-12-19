// The Throttle window: it keeps the season in the browser, hands keys to the race only while focused, and draws each frame.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThrottleApp } from "@/components/os/apps/throttle";
import { fresh, type Save } from "@/components/os/apps/throttle/game";
import { standInCanvas, type Canvases } from "../../../../stand-ins/canvas";
import { standInFrames, type Frames } from "../../../../stand-ins/frames";

const SAVED = "throttle-season";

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
  return screen.getByRole("application", { name: "Throttle" });
}

function saved(): Save {
  return JSON.parse(localStorage.getItem(SAVED) ?? "null") as Save;
}

/** Whether the last frame drawn put up the pause. */
function paused() {
  canvases.calls.length = 0;
  frames.run(20);
  return canvases.named("fillRect").some((call) => call.fill === "rgba(0,0,0,0.6)");
}

test("Enter opens the menu, and the season is saved as it does", () => {
  render(<ThrottleApp />);
  expect(document.activeElement).toBe(app());
  frames.run(0);
  fireEvent.keyDown(app(), { code: "Enter" });
  frames.run(20);
  expect(saved()).toEqual(fresh());
});

test("a season saved before is played on", () => {
  localStorage.setItem(SAVED, JSON.stringify({ ...fresh(), cash: 777, level: 2 }));
  render(<ThrottleApp />);
  fireEvent.keyDown(app(), { code: "Space" });
  frames.run(20);
  expect(saved()).toMatchObject({ cash: 777, level: 2 });
});

test("a save that does not read starts a new season", () => {
  localStorage.setItem(SAVED, "{not json");
  render(<ThrottleApp />);
  fireEvent.keyDown(app(), { code: "Enter" });
  frames.run(20);
  expect(saved()).toEqual(fresh());
});

test("a save from another season's set of courses starts a new season", () => {
  localStorage.setItem(SAVED, JSON.stringify({ ...fresh(), cash: 777, qualified: [true] }));
  render(<ThrottleApp />);
  fireEvent.keyDown(app(), { code: "Enter" });
  frames.run(20);
  expect(saved()).toEqual(fresh());
});

test("a race is ridden from the grid with the arrows held", () => {
  render(<ThrottleApp />);
  fireEvent.keyDown(app(), { code: "Enter" });
  frames.run(20);
  fireEvent.keyDown(app(), { code: "Enter" });
  frames.run(20);
  fireEvent.keyDown(app(), { code: "ArrowUp" });
  for (let i = 0; i < 16; i++) frames.run(250);
  fireEvent.keyDown(app(), { code: "ArrowLeft" });
  fireEvent.keyDown(app(), { code: "ArrowDown" });
  fireEvent.keyDown(app(), { code: "KeyZ" });
  for (let i = 0; i < 4; i++) frames.run(250);
  fireEvent.keyUp(app(), { code: "ArrowLeft" });
  expect(canvases.named("drawImage").length).toBeGreaterThan(0);
});

test("the game's keys are taken, and keys with a modifier or of no use pass by", () => {
  render(<ThrottleApp />);
  for (const code of ["ArrowUp", "KeyX", "KeyC", "KeyV", "Escape", "Backspace", "KeyM"]) expect(fireEvent.keyDown(app(), { code })).toBe(false);
  expect(fireEvent.keyDown(app(), { code: "Enter", repeat: true })).toBe(false);
  expect(fireEvent.keyDown(app(), { code: "ArrowUp", repeat: true })).toBe(false);
  expect(fireEvent.keyDown(app(), { code: "KeyQ" })).toBe(true);
  expect(fireEvent.keyDown(app(), { code: "Enter", altKey: true })).toBe(true);
});

test("losing the focus pauses, and a press takes the focus back", () => {
  render(<ThrottleApp />);
  expect(paused()).toBe(false);
  fireEvent.blur(app());
  expect(paused()).toBe(true);
  fireEvent.pointerDown(app());
  expect(document.activeElement).toBe(app());
});

test("closing the window stops the frames", () => {
  const { unmount } = render(<ThrottleApp />);
  unmount();
  expect(frames.cancelled()).toBe(true);
});
