// Throttle's lettering: how wide a line stands, and letters baked once and stamped left, centred or right of x.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { ADVANCE, TALL, letter, measure } from "@/components/os/apps/throttle/font";
import { standInCanvas, type Canvases } from "../../../../stand-ins/canvas";

let canvases: Canvases;
let screen: CanvasRenderingContext2D;

beforeEach(() => {
  canvases = standInCanvas();
  screen = document.createElement("canvas").getContext("2d")!;
});

afterEach(() => {
  canvases.restore();
});

/** Where each letter landed on the screen, as [x, y]. */
function stamps() {
  return canvases
    .named("drawImage")
    .filter((call) => call.args.length === 3)
    .map((call) => [call.args[1], call.args[2]]);
}

test("a line is six squares a letter, less the gap after the last", () => {
  expect(ADVANCE).toBe(6);
  expect(measure("")).toBe(0);
  expect(measure("AB")).toBe(11);
  expect(measure("AB", 2)).toBe(22);
});

test("letters are stamped left to right with their foot on y", () => {
  letter(screen, "GO", 10, 20, "#ffffff");
  expect(stamps()).toEqual([[9, 20 - TALL - 1], [15, 20 - TALL - 1]]);
});

test("a line is centred on x, or set to its right, and a mark the face lacks leaves a gap", () => {
  letter(screen, "A", 50, 20, "#ffffff", "center");
  letter(screen, "A", 50, 20, "#ffffff", "right");
  letter(screen, "~A", 0, 20, "#ffffff");
  expect(stamps()).toEqual([[47, 12], [44, 12], [5, 12]]);
});

test("a letter in a colour and size is baked once and stamped again from then on", () => {
  letter(screen, "QQ", 0, 20, "#123456", "left", 2);
  const images = canvases.named("drawImage").filter((call) => call.args.length === 3).map((call) => call.args[0]);
  expect(images[0]).toBe(images[1]);
  expect((images[0] as HTMLCanvasElement).width).toBe(12);
});
