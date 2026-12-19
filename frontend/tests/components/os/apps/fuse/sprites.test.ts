// Fuse's 8-bit art and lettering: every sprite baked at sixteen pixels, and the pixel font written stroke by stroke.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { GLYPH, NES, bake, write } from "@/components/os/apps/fuse/sprites";
import { standInCanvas, type Canvases } from "../../../../stand-ins/canvas";

let canvases: Canvases;

beforeEach(() => {
  canvases = standInCanvas();
});

afterEach(() => {
  canvases.restore();
});

function sheet(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext("2d")! };
}

function white(canvases: Canvases, canvas: HTMLCanvasElement, x: number, y: number) {
  return canvases.pixel(canvas, x, y).join(",") === "252,252,252,255";
}

test("a dash is written as one stroke, two pixels thick across", () => {
  const { canvas, ctx } = sheet(10, 10);
  write(ctx, "-", 0, 0, NES.white, "left", 1, false);
  expect([0, 1, 2, 3, 4, 5].map((x) => white(canvases, canvas, x, 3))).toEqual([false, true, true, true, true, false]);
  expect(white(canvases, canvas, 2, 2)).toBe(false);
});

test("a shadow falls one pixel down and right of the stroke, in black", () => {
  const { canvas, ctx } = sheet(10, 10);
  write(ctx, "-", 0, 0, NES.white);
  expect(canvases.pixel(canvas, 5, 4)).toEqual([0, 0, 0, 255]);
  expect(white(canvases, canvas, 1, 3)).toBe(true);
});

test("centred and right-set lines stand about their x, and an unknown letter is a space", () => {
  const { canvas, ctx } = sheet(40, 10);
  write(ctx, "-", 20, 0, NES.white, "center", 1, false);
  expect(white(canvases, canvas, 19, 3)).toBe(true);
  write(ctx, "-", 40, 0, NES.white, "right", 1, false);
  expect(white(canvases, canvas, 37, 3)).toBe(true);
  const before = canvases.named("fillRect").length;
  write(ctx, "~", 0, 0, NES.white, "left", 1, false);
  expect(canvases.named("fillRect").length).toBe(before);
  expect(GLYPH).toBe(7);
});

test("the baked art holds the miner's four ways, every critter, fire and prize", () => {
  const art = bake();
  expect(art.hard.width).toBe(16);
  expect(art.miner.left).toHaveLength(4);
  expect(Object.keys(art.foes).sort()).toEqual(["bat", "blob", "hunter", "wisp"]);
  expect(art.bomb).toHaveLength(3);
  expect(art.fire.core).toHaveLength(4);
  expect(Object.keys(art.prizes).sort()).toEqual(["bomb", "fire", "speed"]);
  expect(art.open.height).toBe(16);
});
