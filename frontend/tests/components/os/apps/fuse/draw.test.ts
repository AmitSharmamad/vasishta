// Fuse's drawing: the title, the cards, the bar along the top, the yard with all it holds, and the boxes over it.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { draw } from "@/components/os/apps/fuse/draw";
import { COLS, H, ROWS, TOP, W, newWorld, type World } from "@/components/os/apps/fuse/game";
import { bake, type Art } from "@/components/os/apps/fuse/sprites";
import { standInCanvas, type Canvases } from "../../../../stand-ins/canvas";

let canvases: Canvases;
let canvas: HTMLCanvasElement;
let screen: CanvasRenderingContext2D;
let art: Art;

beforeEach(() => {
  canvases = standInCanvas();
  art = bake();
  canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  screen = canvas.getContext("2d")!;
});

afterEach(() => {
  canvases.restore();
});

function colour(x: number, y: number) {
  const [red, green, blue] = canvases.pixel(canvas, x, y);
  return `#${[red, green, blue].map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}

function painted(world: World, focused = true) {
  canvases.calls.length = 0;
  draw(screen, world, art, focused);
  return canvases.calls;
}

/** A world in play on a yard of floor walled round, with a few crates. */
function inPlay(): World {
  const world = newWorld();
  world.map = Array.from({ length: ROWS }, (_, row) =>
    Array.from({ length: COLS }, (_, col) => (row === 0 || col === 0 || row === ROWS - 1 || col === COLS - 1 ? "wall" : "floor")),
  );
  world.map[1][3] = "crate";
  world.map[1][4] = "crate";
  world.phase = "play";
  return world;
}

/** Whether a row of the screen holds a pixel of the given colour between two columns. */
function rowHolds(y: number, from: number, to: number, wanted: string) {
  for (let x = from; x < to; x++) if (colour(x, y) === wanted) return true;
  return false;
}

test("the title's call to press Enter blinks", () => {
  const world = newWorld();
  const shown = painted(world).length;
  world.tick = 50;
  expect(painted(world).length).toBeLessThan(shown);
  expect(colour(0, 110)).toBe("#10a010");
});

test("the card between stages is black with the stage written in white", () => {
  const world = newWorld();
  world.phase = "card";
  painted(world);
  expect(colour(0, 0)).toBe("#000000");
  expect(rowHolds(H / 2 - 4, 0, W, "#fcfcfc")).toBe(true);
});

test("game over writes the score in grey under the words", () => {
  const world = newWorld();
  Object.assign(world, { phase: "over", score: 1200 });
  painted(world);
  expect(rowHolds(H / 2 + 4, 0, W, "#bcbcbc")).toBe(true);
});

test("in play the grey bar runs along the top over a green yard", () => {
  painted(inPlay());
  expect(colour(0, 0)).toBe("#bcbcbc");
  expect(colour(100, TOP + 100)).toBe("#10a010");
});

test("a game without the focus is boxed as paused", () => {
  const world = inPlay();
  painted(world);
  expect(colour(73, TOP + 86)).not.toBe("#fcfcfc");
  painted(world, false);
  expect(colour(73, TOP + 86)).toBe("#fcfcfc");
});

test("a cleared stage is boxed with its time bonus", () => {
  const world = inPlay();
  Object.assign(world, { phase: "clear", time: 20 });
  painted(world);
  expect(rowHolds(TOP + 84 + 24, 0, W, "#bcbcbc")).toBe(true);
  world.time = 0;
  painted(world);
  expect(rowHolds(TOP + 84 + 24, 0, W, "#bcbcbc")).toBe(false);
});

test("a yard full of things draws each of them", () => {
  const world = inPlay();
  Object.assign(world, { tick: 3, time: 20 });
  world.burns = [{ col: 3, row: 1, t: 25 }, { col: 4, row: 1, t: 8 }];
  world.hatch = { col: 5, row: 3 };
  world.prizes.set("6,3", "speed");
  world.bombs = [{ col: 2, row: 3, fuse: 30, range: 1, free: true }];
  world.flames = [{ col: 7, row: 3, t: 20, arm: "core" }, { col: 8, row: 3, t: 5, arm: "right" }];
  world.foes = [
    { kind: "bat", x: 64, y: 80, dir: "left", dead: 0, stride: 3 },
    { kind: "blob", x: 96, y: 80, dir: "up", dead: 35, stride: 0 },
    { kind: "wisp", x: 112, y: 80, dir: "up", dead: 9, stride: 0 },
    { kind: "hunter", x: 400, y: 80, dir: "up", dead: 0, stride: 0 },
  ];
  world.points = [{ x: 40, y: 40, t: 30, text: "400" }];
  Object.assign(world.hero, { moving: true, stride: 9, facing: "left" });
  const images = painted(world).filter((call) => call.name === "drawImage").map((call) => call.args[0]);
  expect(images).toContain(art.bomb[0]);
  expect(images).toContain(art.prizes.speed);
  expect(images).toContain(art.flash.blob);
  expect(images).toContain(art.miner.left[1]);
  expect(images).toContain(art.hatch);
});

test("a dying miner flashes, then sinks into the ground", () => {
  const world = inPlay();
  Object.assign(world, { phase: "dying", timer: 90 });
  expect(painted(world).filter((call) => call.name === "drawImage").map((call) => call.args[0])).toContain(art.ghost);
  world.timer = 30;
  const sinking = painted(world).find((call) => call.name === "drawImage" && call.args[0] === art.ghost);
  expect(sinking?.args[4]).toBe(8);
});
