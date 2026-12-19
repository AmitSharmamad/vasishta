// Fuse's rules, a frame at a time: walking the yard, bombs and their fire, crates, prizes, the hatch, critters, the clock and lives.
import { afterEach, expect, spyOn, test } from "bun:test";
import { COLS, ROWS, TILE, newWorld, step, type Dir, type Foe, type Keys, type Kind, type World } from "@/components/os/apps/fuse/game";

afterEach(() => {
  spyOn(Math, "random").mockRestore();
});

function keys(held: Dir[] = [], more: Partial<Keys> = {}): Keys {
  return { held, drop: false, start: false, ...more };
}

/** A yard in play with walls round it and pillars on the even squares, no crates, and the miner in the top left corner. */
function yard(): World {
  const world = newWorld();
  world.map = Array.from({ length: ROWS }, (_, row) =>
    Array.from({ length: COLS }, (_, col) => {
      const edge = row === 0 || col === 0 || row === ROWS - 1 || col === COLS - 1;
      return edge || (row % 2 === 0 && col % 2 === 0) ? "wall" : "floor";
    }),
  );
  world.hatch = { col: 9, row: 9 };
  world.phase = "play";
  world.tick = 1;
  return world;
}

function run(world: World, frames: number, held: Dir[] = []) {
  for (let i = 0; i < frames; i++) step(world, keys(held));
}

function critter(world: World, kind: Kind, col: number, row: number, dir: Dir): Foe {
  const foe: Foe = { kind, x: col * TILE, y: row * TILE, dir, dead: 0, stride: 0 };
  world.foes.push(foe);
  return foe;
}

function bomb(world: World, col: number, row: number, fuse: number, range: number) {
  world.bombs.push({ col, row, fuse, range, free: true });
}

function flamesAt(world: World) {
  return world.flames.map((flame) => `${flame.col},${flame.row} ${flame.arm}`).sort();
}

test("a new world waits on the title with three lives", () => {
  const world = newWorld();
  expect(world.phase).toBe("title");
  expect(world.lives).toBe(3);
  expect(world.stage).toBe(1);
});

test("Enter on the title lays out the first stage and shows its card", () => {
  const world = newWorld();
  step(world, keys([], { start: true }));
  expect(world.phase).toBe("card");
  expect(world.map).toHaveLength(ROWS);
  expect(world.map[0]).toHaveLength(COLS);
  expect(world.map[1][1]).toBe("floor");
  expect(world.map[world.hatch.row][world.hatch.col]).toBe("crate");
  expect(world.foes).toHaveLength(6);
  expect(world.foes.every((foe) => foe.kind === "blob" || foe.kind === "bat")).toBe(true);
  run(world, 120);
  expect(world.phase).toBe("play");
});

test("a bomb key on the title starts the game too", () => {
  const world = newWorld();
  step(world, keys([], { drop: true }));
  expect(world.phase).toBe("card");
});

test("the miner walks the way held last and stops against a wall", () => {
  const world = yard();
  run(world, 4, ["down", "right"]);
  expect(world.hero.x).toBe(TILE + 4);
  expect(world.hero.facing).toBe("right");
  expect(world.hero.moving).toBe(true);
  run(world, 4, ["up"]);
  expect(world.hero.y).toBe(TILE);
});

test("a miner nearly lined up with a gap slides round the corner", () => {
  const world = yard();
  world.hero.y = TILE + 4;
  step(world, keys(["right"]));
  expect(world.hero.y).toBe(TILE + 3);
  expect(world.hero.x).toBe(TILE);
});

test("a dropped bomb lies under the miner, one at a time, and blocks once stepped off", () => {
  const world = yard();
  step(world, keys([], { drop: true }));
  expect(world.bombs).toEqual([{ col: 1, row: 1, fuse: 149, range: 1, free: false }]);
  step(world, keys([], { drop: true }));
  expect(world.bombs).toHaveLength(1);
  run(world, 16, ["right"]);
  expect(world.bombs[0].free).toBe(true);
  run(world, 16, ["left"]);
  expect(world.hero.x).toBe(2 * TILE);
});

test("a bomb blows in a cross out to its range, stopped by walls", () => {
  const world = yard();
  bomb(world, 3, 1, 1, 1);
  step(world, keys());
  expect(world.bombs).toHaveLength(0);
  expect(flamesAt(world)).toEqual(["2,1 left", "3,1 core", "3,2 down", "4,1 right"]);
  expect(world.phase).toBe("play");
  run(world, 30);
  expect(world.flames).toHaveLength(0);
});

test("fire along a long arm burns the middle squares straight", () => {
  const world = yard();
  bomb(world, 5, 1, 1, 2);
  world.hero.y = 3 * TILE;
  step(world, keys());
  expect(flamesAt(world)).toContain("4,1 h");
  expect(flamesAt(world)).toContain("5,2 v");
});

test("fire breaks the first crate it meets, which burns down to floor", () => {
  const world = yard();
  world.map[1][4] = "crate";
  world.map[1][5] = "crate";
  bomb(world, 3, 1, 1, 3);
  step(world, keys());
  expect(world.burns).toEqual([{ col: 4, row: 1, t: 29 }]);
  run(world, 29);
  expect(world.map[1].slice(4, 6)).toEqual(["floor", "crate"]);
});

test("fire sets off another bomb in its way", () => {
  const world = yard();
  bomb(world, 3, 1, 1, 2);
  bomb(world, 5, 1, 100, 1);
  step(world, keys());
  expect(world.bombs).toHaveLength(0);
  expect(flamesAt(world)).toContain("6,1 right");
});

test("fire burns up a prize lying open", () => {
  const world = yard();
  world.prizes.set("4,1", "fire");
  bomb(world, 3, 1, 1, 2);
  step(world, keys());
  expect(world.prizes.size).toBe(0);
  expect(flamesAt(world)).toContain("4,1 right");
  expect(flamesAt(world)).not.toContain("5,1 right");
});

test("walking onto a prize takes it for a thousand points", () => {
  const world = yard();
  world.prizes.set("1,1", "bomb");
  world.prizes.set("1,2", "fire");
  world.prizes.set("1,3", "speed");
  step(world, keys());
  expect(world.hero.bombs).toBe(2);
  expect(world.score).toBe(1000);
  run(world, 16, ["down"]);
  expect(world.hero.fire).toBe(2);
  run(world, 16, ["down"]);
  expect(world.hero.speed).toBe(1.25);
});

test("fire on the open hatch lets out three critters", () => {
  const world = yard();
  world.hatch = { col: 4, row: 1 };
  bomb(world, 3, 1, 1, 1);
  step(world, keys());
  expect(world.foes.map((foe) => foe.kind)).toEqual(["blob", "blob", "blob"]);
});

test("a critter caught in fire dies for its worth in points", () => {
  const world = yard();
  const foe = critter(world, "hunter", 4, 1, "right");
  bomb(world, 3, 1, 1, 1);
  step(world, keys());
  expect(foe.dead).toBe(39);
  expect(world.score).toBe(400);
  run(world, 40);
  expect(world.foes).toHaveLength(0);
});

test("a critter that reaches the miner kills them", () => {
  const world = yard();
  critter(world, "blob", 1, 1, "down");
  step(world, keys());
  expect(world.phase).toBe("dying");
});

test("a critter keeps walking its lane, and turns back from a bomb ahead", () => {
  spyOn(Math, "random").mockReturnValue(0.5);
  const world = yard();
  const walker = critter(world, "blob", 9, 1, "right");
  step(world, keys());
  expect(walker.x).toBe(9 * TILE + 0.5);
  const turning = critter(world, "bat", 13, 3, "right");
  turning.x += 4;
  bomb(world, 14, 3, 100, 1);
  step(world, keys());
  expect(turning.dir).toBe("left");
  expect(turning.x).toBe(13 * TILE + 3.25);
});

test("a hunter near the miner heads toward them", () => {
  spyOn(Math, "random").mockReturnValue(0);
  const world = yard();
  const hunter = critter(world, "hunter", 5, 1, "right");
  step(world, keys());
  expect(hunter.dir).toBe("left");
});

test("a wisp walks through crates", () => {
  spyOn(Math, "random").mockReturnValue(0.9);
  const world = yard();
  world.map[1][10] = "crate";
  const wisp = critter(world, "wisp", 9, 1, "right");
  world.hero.y = 11 * TILE;
  world.hero.x = 29 * TILE;
  run(world, 40);
  expect(wisp.x).toBeGreaterThan(10 * TILE);
});

test("the open hatch with every critter gone clears the stage, and the clock counts into the score", () => {
  const world = yard();
  world.hatch = { col: 1, row: 1 };
  world.time = 4;
  step(world, keys());
  expect(world.phase).toBe("clear");
  run(world, 8);
  expect(world.time).toBe(0);
  expect(world.score).toBe(40);
  run(world, 120);
  expect(world.stage).toBe(2);
  expect(world.phase).toBe("card");
});

test("later stages send quicker critters: hunters by the third, wisps by the fifth", () => {
  const world = yard();
  Object.assign(world, { phase: "clear", timer: -59, time: 0, stage: 4 });
  step(world, keys());
  expect(world.stage).toBe(5);
  const kinds = world.foes.map((foe) => foe.kind);
  expect(kinds).toHaveLength(10);
  expect(kinds).toContain("wisp");
  expect(kinds).toContain("hunter");
});

test("the clock running out costs a life and starts the stage again", () => {
  const world = yard();
  world.time = 1;
  world.tick = 59;
  step(world, keys());
  expect(world.phase).toBe("dying");
  run(world, 100);
  expect(world.lives).toBe(2);
  expect(world.phase).toBe("card");
});

test("the last life lost ends the game, and Enter goes back to the title", () => {
  const world = yard();
  world.lives = 0;
  critter(world, "blob", 1, 1, "down");
  step(world, keys());
  run(world, 100);
  expect(world.phase).toBe("over");
  run(world, 70);
  step(world, keys([], { start: true }));
  expect(world.phase).toBe("title");
});

test("game over gives way to the title on its own", () => {
  const world = yard();
  Object.assign(world, { phase: "over", timer: 2 });
  run(world, 2);
  expect(world.phase).toBe("title");
});
