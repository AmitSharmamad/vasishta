// Mario's rules, a frame at a time: running and jumping, blocks struck from below, coins, charms, sparks, foes, the clock and the pole.
import { expect, test } from "bun:test";
import { H, newWorld, step, type Keys, type World } from "@/components/os/apps/mario/game";
import { LEVELS, ROWS, TILE } from "@/components/os/apps/mario/levels";

/** The hero's feet on the ground row of a stage built by `stage`. */
const STANDING = 13 * TILE - 15;
const WIDE = 40;

function keys(held: Partial<Keys> = {}): Keys {
  return { left: false, right: false, jump: false, run: false, throw: false, jumped: false, thrown: false, start: false, ...held };
}

/** A world in play on a flat stage: ground on the last two rows and the given tiles placed at [column, row]. */
function stage(tiles: [number, number, string][] = []): World {
  const world = newWorld();
  const rows = Array.from({ length: ROWS }, (_, row) => (row >= 13 ? "#" : ".").repeat(WIDE));
  world.map = rows.map((row) => [...row]);
  for (const [column, row, letter] of tiles) world.map[row][column] = letter;
  world.width = WIDE * TILE;
  world.goal = (WIDE - 1) * TILE;
  world.foes = [];
  world.phase = "play";
  world.tick = 1;
  Object.assign(world.hero, { x: 34, y: STANDING, vx: 0, vy: 0, ground: true });
  return world;
}

function run(world: World, frames: number, held: Partial<Keys> = {}) {
  for (let i = 0; i < frames; i++) step(world, keys(held));
}

function walker(world: World, x: number, y: number, kind: "walker" | "spiky" = "walker") {
  world.foes.push({ kind, x, y, w: 14, h: 12, vx: -0.5, vy: 0, awake: true, squashed: 0, flipped: false, stride: 0 });
  return world.foes[world.foes.length - 1];
}

/** Jumps from the ground and steps until the hero stands again, giving the highest point reached. */
function jumpPeak(world: World, held: boolean) {
  step(world, keys({ jumped: true, jump: held }));
  let top = world.hero.y;
  for (let i = 0; i < 120 && !world.hero.ground; i++) {
    step(world, keys({ jump: held }));
    top = Math.min(top, world.hero.y);
  }
  return top;
}

test("a new world waits on the title with the first level laid out", () => {
  const world = newWorld();
  expect(world.phase).toBe("title");
  expect(world.lives).toBe(3);
  expect(world.time).toBe(LEVELS[0].time);
  expect(world.foes.length).toBeGreaterThan(0);
  expect(world.map.flat()).not.toContain("@");
  expect(world.goal).toBeGreaterThan(0);
});

test("Enter on the title shows the level card, which gives way to play", () => {
  const world = newWorld();
  run(world, 3);
  expect(world.phase).toBe("title");
  step(world, keys({ start: true }));
  expect(world.phase).toBe("card");
  run(world, 150);
  expect(world.phase).toBe("play");
});

test("held right walks up to walking speed, and run goes faster", () => {
  const walking = stage();
  run(walking, 40, { right: true });
  expect(walking.hero.vx).toBeCloseTo(1.5);
  expect(walking.hero.facing).toBe(1);
  const running = stage();
  run(running, 16, { right: true, run: true });
  expect(running.hero.vx).toBeGreaterThan(2.4);
});

test("letting go slows the hero to a stop, and turning skids", () => {
  const world = stage();
  run(world, 20, { right: true });
  step(world, keys({ left: true }));
  expect(world.hero.facing).toBe(-1);
  run(world, 40);
  expect(world.hero.vx).toBe(0);
});

test("a wall stops the hero", () => {
  const world = stage([[4, 12, "="]]);
  run(world, 60, { right: true });
  expect(world.hero.x).toBe(4 * TILE - world.hero.w);
});

test("the hero cannot walk back past the left edge of the view", () => {
  const world = stage();
  world.camera = 20;
  Object.assign(world.hero, { x: 21, vx: -1.5 });
  step(world, keys({ left: true }));
  expect(world.hero.x).toBe(20);
});

test("a held jump goes higher than a tapped one", () => {
  const tapped = jumpPeak(stage(), false);
  const held = jumpPeak(stage(), true);
  expect(tapped).toBeLessThan(STANDING);
  expect(held).toBeLessThan(tapped);
});

test("a bonus block struck from below pays a coin and is spent", () => {
  const world = stage([[2, 10, "*"]]);
  jumpPeak(world, true);
  expect(world.map[10][2]).toBe("u");
  expect(world.coins).toBe(1);
  expect(world.score).toBe(200);
});

test("a brick struck from below breaks into rubble", () => {
  const world = stage([[2, 10, "B"]]);
  step(world, keys({ jumped: true, jump: true }));
  run(world, 10, { jump: true });
  expect(world.map[10][2]).toBe(".");
  expect(world.score).toBe(50);
  expect(world.bits.filter((bit) => bit.kind === "debris")).toHaveLength(4);
});

test("ground struck from below stays as it was", () => {
  const world = stage([[2, 10, "#"]]);
  jumpPeak(world, true);
  expect(world.map[10][2]).toBe("#");
  expect(world.score).toBe(0);
});

test("a charm block lets out a charm, and touching a charm charges the hero", () => {
  const world = stage([[2, 10, "c"]]);
  step(world, keys({ jumped: true, jump: true }));
  run(world, 10, { jump: true });
  expect(world.map[10][2]).toBe("u");
  expect(world.charms).toHaveLength(1);

  const taking = stage();
  taking.charms = [{ x: taking.hero.x, y: taking.hero.y + 10, t: 20 }];
  step(taking, keys());
  expect(taking.hero.charged).toBe(true);
  expect(taking.charms).toHaveLength(0);
  expect(taking.score).toBe(1000);
});

test("a foe standing on a struck block is knocked off", () => {
  const world = stage([[2, 10, "*"]]);
  const foe = walker(world, 32, 10 * TILE - 12);
  foe.awake = false;
  world.camera = 0;
  step(world, keys({ jumped: true, jump: true }));
  run(world, 10, { jump: true });
  expect(foe.flipped).toBe(true);
});

test("a coin touched is gathered, and the hundredth gives a life", () => {
  const world = stage([[2, 12, "o"]]);
  world.coins = 99;
  step(world, keys());
  expect(world.map[12][2]).toBe(".");
  expect(world.coins).toBe(0);
  expect(world.lives).toBe(4);
  expect(world.score).toBe(100);
});

test("landing on a walker squashes it and bounces the hero", () => {
  const world = stage();
  const foe = walker(world, 33, 13 * TILE - 12);
  Object.assign(world.hero, { y: foe.y - 12, vy: 2, ground: false });
  step(world, keys());
  expect(foe.squashed).toBe(30);
  expect(world.hero.vy).toBeLessThan(0);
  expect(world.score).toBe(100);
  run(world, 30);
  expect(world.foes).toHaveLength(0);
});

test("touching a spiky, even from above, kills an uncharged hero", () => {
  const world = stage();
  const foe = walker(world, 33, 13 * TILE - 12, "spiky");
  Object.assign(world.hero, { y: foe.y - 12, vy: 2, ground: false });
  step(world, keys());
  expect(world.phase).toBe("dying");
});

test("a charged hero hit from the side loses the charge and blinks a while", () => {
  const world = stage();
  world.hero.charged = true;
  walker(world, 40, 13 * TILE - 12);
  step(world, keys());
  expect(world.phase).toBe("play");
  expect(world.hero.charged).toBe(false);
  expect(world.hero.safe).toBeGreaterThan(80);
  step(world, keys());
  expect(world.phase).toBe("play");
});

test("a charged hero throws a spark that knocks a foe over", () => {
  const world = stage();
  world.hero.charged = true;
  const foe = walker(world, 50, 13 * TILE - 12);
  step(world, keys({ thrown: true }));
  expect(foe.flipped).toBe(true);
  expect(world.score).toBe(100);
  expect(world.sparks).toHaveLength(0);
});

test("a spark flies until a wall stops it", () => {
  const world = stage([[6, 12, "="]]);
  world.hero.charged = true;
  step(world, keys({ thrown: true }));
  expect(world.sparks).toHaveLength(1);
  run(world, 20);
  expect(world.sparks).toHaveLength(0);
});

test("falling below the screen loses a life and shows the card again", () => {
  const world = stage();
  Object.assign(world.hero, { y: H - 2, vy: 5, ground: false });
  world.map.forEach((row) => row.fill("."));
  step(world, keys());
  expect(world.phase).toBe("dying");
  run(world, 110);
  expect(world.lives).toBe(2);
  expect(world.phase).toBe("card");
});

test("the last life lost ends the game, and Enter goes back to the title", () => {
  const world = stage();
  world.lives = 1;
  world.time = 1;
  world.tick = 23;
  step(world, keys());
  expect(world.phase).toBe("dying");
  run(world, 110);
  expect(world.phase).toBe("over");
  run(world, 60);
  expect(world.phase).toBe("over");
  step(world, keys({ start: true }));
  expect(world.phase).toBe("title");
});

test("reaching the pole slides down, walks in, counts the clock and goes on", () => {
  const world = newWorld();
  Object.assign(world, { phase: "play" });
  Object.assign(world.hero, { x: world.goal - 20, y: 6 * TILE, vy: 0 });
  step(world, keys());
  expect(world.phase).toBe("clear");
  const before = world.score;
  for (let i = 0; i < 2000 && world.phase === "clear"; i++) step(world, keys());
  expect(world.phase).toBe("card");
  expect(world.level).toBe(1);
  expect(world.score).toBeGreaterThan(before);
});

test("the pole of the last level wins the game", () => {
  const world = newWorld();
  Object.assign(world, { phase: "play", level: LEVELS.length - 1 });
  Object.assign(world.hero, { x: world.goal - 20, y: 6 * TILE, vy: 0 });
  for (let i = 0; i < 2000 && world.phase !== "won"; i++) step(world, keys());
  expect(world.phase).toBe("won");
});
