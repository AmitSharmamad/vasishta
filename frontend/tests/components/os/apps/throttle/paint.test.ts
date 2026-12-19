// Throttle's pixel painter: hard-edged shapes a row at a time, turning about a pivot, the black outline, and flipped or white copies.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { Paint, mirrored, shade, whiteOf } from "@/components/os/apps/throttle/paint";
import { standInCanvas, type Canvases } from "../../../../stand-ins/canvas";

let canvases: Canvases;

beforeEach(() => {
  canvases = standInCanvas();
});

afterEach(() => {
  canvases.restore();
});

const RED = [255, 0, 0, 255];
const NONE = [0, 0, 0, 0];

test("a colour is lightened above one and darkened below, never past white or black", () => {
  expect(shade("#808080", 0.5)).toBe("#404040");
  expect(shade("#808080", 2)).toBe("#ffffff");
  expect(shade("#102030", 1)).toBe("#102030");
});

test("a rectangle fills exactly the pixels inside it", () => {
  const paint = new Paint(6, 5).rect(1, 1, 3, 2, "#ff0000");
  expect(canvases.pixel(paint.canvas, 1, 1)).toEqual(RED);
  expect(canvases.pixel(paint.canvas, 3, 2)).toEqual(RED);
  expect(canvases.pixel(paint.canvas, 4, 1)).toEqual(NONE);
  expect(canvases.pixel(paint.canvas, 1, 3)).toEqual(NONE);
});

test("after a turn, shapes are painted turned about the pivot", () => {
  const paint = new Paint(6, 6).turn(2, 2, Math.PI).rect(2, 2, 2, 1, "#ff0000");
  expect(canvases.pixel(paint.canvas, 0, 1)).toEqual(RED);
  expect(canvases.pixel(paint.canvas, 1, 1)).toEqual(RED);
  expect(canvases.pixel(paint.canvas, 2, 2)).toEqual(NONE);
});

test("an oval and a thick line cover their middles", () => {
  const paint = new Paint(12, 12).oval(6, 6, 3, 2, "#ff0000");
  expect(canvases.pixel(paint.canvas, 6, 6)).toEqual(RED);
  expect(canvases.pixel(paint.canvas, 0, 0)).toEqual(NONE);
  const line = new Paint(12, 12).line([[2, 6], [10, 6], [10, 6]], 2, "#ff0000");
  expect(canvases.pixel(line.canvas, 6, 6)).toEqual(RED);
  expect(canvases.pixel(line.canvas, 6, 9)).toEqual(NONE);
});

test("the outline rings what was painted on its four sides, not its corners", () => {
  const paint = new Paint(6, 5).rect(1, 1, 3, 2, "#ff0000").outline();
  expect(canvases.pixel(paint.canvas, 0, 1)).toEqual([0x0c, 0x0a, 0x10, 255]);
  expect(canvases.pixel(paint.canvas, 2, 3)).toEqual([0x0c, 0x0a, 0x10, 255]);
  expect(canvases.pixel(paint.canvas, 0, 0)).toEqual(NONE);
  expect(canvases.pixel(paint.canvas, 2, 2)).toEqual(RED);
});

test("a mirrored copy is drawn flipped across its width", () => {
  const source = new Paint(8, 4).canvas;
  const copy = mirrored(source);
  expect([copy.width, copy.height]).toEqual([8, 4]);
  expect(canvases.named("translate").at(-1)?.args).toEqual([8, 0]);
  expect(canvases.named("scale").at(-1)?.args).toEqual([-1, 1]);
  expect(canvases.named("drawImage").at(-1)?.args[0]).toBe(source);
});

test("a white copy keeps the shape and paints it over in white", () => {
  const source = new Paint(8, 4).canvas;
  const copy = whiteOf(source);
  const context = copy.getContext("2d")!;
  expect(context.globalCompositeOperation).toBe("source-in");
  expect(context.fillStyle).toBe("#ffffff");
  expect(canvases.named("fillRect").at(-1)?.args).toEqual([0, 0, 8, 4]);
});
