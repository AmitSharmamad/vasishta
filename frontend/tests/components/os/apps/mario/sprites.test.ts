// Mario's pixel art: each sprite baked from its rows of letters into a canvas of its own size and colours.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { bake } from "@/components/os/apps/mario/sprites";
import { standInCanvas, type Canvases } from "../../../../stand-ins/canvas";

let canvases: Canvases;

beforeEach(() => {
  canvases = standInCanvas();
});

afterEach(() => {
  canvases.restore();
});

test("the hero stands sixteen pixels wide with its outline and cap in their colours", () => {
  const art = bake();
  expect(art.stand.width).toBe(16);
  expect(canvases.pixel(art.stand, 6, 0)).toEqual([0x1a, 0x1a, 0x2e, 255]);
  expect(canvases.pixel(art.stand, 6, 1)).toEqual([0x1f, 0xa5, 0x9a, 255]);
  expect(canvases.pixel(art.stand, 0, 0)).toEqual([0, 0, 0, 0]);
});

test("the charged poses burn the scarf pale cyan where the plain ones are orange", () => {
  const art = bake();
  expect(canvases.pixel(art.stand, 4, 8)).toEqual([0xf0, 0x7f, 0x2e, 255]);
  expect(canvases.pixel(art.glow.stand, 4, 8)).toEqual([0x9a, 0xf0, 0xff, 255]);
});

test("every pose and foe step is baked", () => {
  const art = bake();
  const all = [art.stand, art.run1, art.run2, art.jump, art.walker1, art.walker2, art.spiky1, art.spiky2, ...Object.values(art.glow)];
  for (const canvas of all) expect(canvas.height).toBeGreaterThan(10);
});

test("without a drawing context the sprites come back blank but sized", () => {
  canvases.restore();
  const art = bake();
  expect(art.walker1.width).toBe(16);
  canvases = standInCanvas();
});
