// Mario's drawing: the title, the cards, the score along the top, the pause banner, and a busy scene in every level's colours.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { draw } from "@/components/os/apps/mario/draw";
import { newWorld, type World } from "@/components/os/apps/mario/game";
import { LEVELS, TILE } from "@/components/os/apps/mario/levels";
import { bake, type Art } from "@/components/os/apps/mario/sprites";
import { standInCanvas, type Canvases } from "../../../../stand-ins/canvas";

let canvases: Canvases;
let screen: CanvasRenderingContext2D;
let art: Art;

beforeEach(() => {
  canvases = standInCanvas();
  art = bake();
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 240;
  screen = canvas.getContext("2d")!;
  canvases.calls.length = 0;
});

afterEach(() => {
  canvases.restore();
});

function written() {
  return canvases.named("fillText").map((call) => call.args[0]);
}

function drawn(world: World, focused = true) {
  canvases.calls.length = 0;
  draw(screen, world, art, focused);
  return written();
}

test("the title names the game and asks for Enter, and never says paused", () => {
  const world = newWorld();
  const words = drawn(world, false);
  expect(words).toContain("MARIO");
  expect(words).toContain("PRESS ENTER");
  expect(words).not.toContain("PAUSED");
});

test("the score along the top shows score, coins, level, time and lives", () => {
  const world = newWorld();
  Object.assign(world, { phase: "play", score: 1250, coins: 7, lives: 2, time: 42 });
  const words = drawn(world);
  expect(words).toContain("001250");
  expect(words).toContain("x07");
  expect(words).toContain("042");
  expect(words).toContain("2");
});

test("a game in play without the focus shows the pause banner", () => {
  const world = newWorld();
  world.phase = "play";
  const words = drawn(world, false);
  expect(words).toContain("PAUSED");
  expect(words).toContain("CLICK TO PLAY");
});

test("the card names the level and the lives left", () => {
  const world = newWorld();
  world.phase = "card";
  expect(drawn(world)).toEqual(expect.arrayContaining(["LEVEL 1", "MEADOW", "x 3"]));
});

test("game over asks for Enter once its pause is up", () => {
  const world = newWorld();
  Object.assign(world, { phase: "over", timer: 10 });
  expect(drawn(world)).not.toContain("PRESS ENTER");
  world.timer = 0;
  expect(drawn(world)).toEqual(expect.arrayContaining(["GAME OVER", "PRESS ENTER"]));
});

test("winning shows the final score", () => {
  const world = newWorld();
  Object.assign(world, { phase: "won", score: 9000, timer: 0 });
  expect(drawn(world)).toEqual(expect.arrayContaining(["YOU MADE IT", "SCORE 9000", "PRESS ENTER"]));
});

/** A world full of things to draw: every kind of tile, foes in each state, a charm, sparks and flying bits. */
function busy(level: number): World {
  const world = newWorld();
  const theme = LEVELS[level].theme;
  Object.assign(world, { phase: "clear", theme, tick: 5 });
  world.map[9].splice(2, 7, "#", "B", "*", "c", "u", "=", "o");
  world.bumps = [{ col: 3, row: 9, t: 4 }];
  world.foes = [
    { kind: "walker", x: 40, y: 190, w: 14, h: 12, vx: -0.5, vy: 0, awake: true, squashed: 10, flipped: false, stride: 0 },
    { kind: "spiky", x: 80, y: 190, w: 14, h: 12, vx: 0.5, vy: 0, awake: true, squashed: 0, flipped: true, stride: 1 },
    { kind: "walker", x: 120, y: 190, w: 14, h: 12, vx: -0.5, vy: 0, awake: false, squashed: 0, flipped: false, stride: 0 },
  ];
  world.charms = [{ x: 60, y: 100, t: 30 }];
  world.sparks = [{ x: 70, y: 150, vx: 4, life: 10 }];
  world.bits = [
    { kind: "coin", x: 30, y: 100, vx: 0, vy: -1, life: 10, text: "" },
    { kind: "debris", x: 34, y: 100, vx: 1, vy: -1, life: 10, text: "" },
    { kind: "points", x: 38, y: 100, vx: 0, vy: -1, life: 10, text: "100" },
  ];
  Object.assign(world.hero, { charged: true, vx: 2, ground: true, stride: 1 });
  return world;
}

test("a busy scene draws the two awake foes, the hero and the points that float up", () => {
  const world = busy(0);
  const words = drawn(world);
  expect(words).toContain("100");
  expect(canvases.named("drawImage")).toHaveLength(3);
});

test("every level's scene draws from the start to the pole", () => {
  for (let level = 0; level < LEVELS.length; level++) {
    const world = busy(level);
    for (const camera of [0, world.goal - 6 * TILE]) {
      world.camera = camera;
      canvases.calls.length = 0;
      draw(screen, world, art, true);
      expect(canvases.named("fillRect").length).toBeGreaterThan(50);
    }
  }
});

test("a hero blinking after a hit is left out on some frames, and a hidden one always", () => {
  const world = newWorld();
  world.phase = "play";
  world.hero.safe = 8;
  canvases.calls.length = 0;
  draw(screen, world, art, true);
  const blinking = canvases.named("drawImage").length;
  world.hero.safe = 0;
  canvases.calls.length = 0;
  draw(screen, world, art, true);
  expect(canvases.named("drawImage").length).toBe(blinking + 1);
  world.hero.hidden = true;
  world.phase = "dying";
  canvases.calls.length = 0;
  draw(screen, world, art, true);
  expect(canvases.named("drawImage").length).toBe(blinking);
});
