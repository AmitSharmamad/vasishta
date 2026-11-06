// The game's rules: a hero who runs and jumps through a level of tiles,
// breaks bricks and opens bonus blocks from below, gathers coins, stomps
// walkers (never spikies) and reaches the pole before the clock runs out.
// A charm from a charm block charges the scout: sparks to throw, and one
// hit taken without dying.
// One call of step() is one frame at sixty a second; nothing here draws.
import { LEVELS, ROWS, TILE, type Theme } from "./levels";

export const W = 256;
export const H = ROWS * TILE;

const WALK = 1.5;
const RUN = 2.5;
const WALK_PUSH = 0.1;
const RUN_PUSH = 0.16;
const SKID = 0.25;
const FRICTION = 0.12;
const GRAVITY = 0.34;
/** Gravity while jump is held on the way up: a held jump goes higher. */
const GRAVITY_HELD = 0.17;
const JUMP = -4.9;
const FALL = 5.5;
const STOMP_BOUNCE = -3.4;
/** Frames a jump is still allowed after walking off a ledge, and remembered before landing. */
const GRACE = 6;
/** Frames between ticks of the level clock. */
const CLOCK = 24;
/** How fast a thrown spark flies, how far it lasts, and how many may be out at once. */
const SPARK = 4;
const SPARK_LIFE = 45;
const SPARKS = 2;
/** Frames the scout can't be hurt after losing the charge. */
const SAFE = 90;

const SOLID = new Set(["#", "B", "*", "c", "u", "="]);

export type Keys = { left: boolean; right: boolean; jump: boolean; run: boolean; throw: boolean; jumped: boolean; thrown: boolean; start: boolean };
export type Held = "left" | "right" | "jump" | "run" | "throw";

type Body = { x: number; y: number; w: number; h: number; vx: number; vy: number };
export type Hero = Body & { facing: 1 | -1; ground: boolean; coyote: number; buffer: number; stride: number; hidden: boolean; charged: boolean; safe: number };
export type Foe = Body & { kind: "walker" | "spiky"; awake: boolean; squashed: number; flipped: boolean; stride: number };
export type Bit = { kind: "coin" | "debris" | "points"; x: number; y: number; vx: number; vy: number; life: number; text: string };
export type Bump = { col: number; row: number; t: number };
/** A charm out of its block: it rises, then hovers there until it is taken. */
export type Charm = { x: number; y: number; t: number };
export type Spark = { x: number; y: number; vx: number; life: number };

export type Phase = "title" | "card" | "play" | "dying" | "clear" | "over" | "won";
type Clear = "slide" | "walk" | "tally" | "done";

export type World = {
  phase: Phase;
  clear: Clear;
  level: number;
  theme: Theme;
  map: string[][];
  width: number;
  goal: number;
  camera: number;
  hero: Hero;
  foes: Foe[];
  bits: Bit[];
  bumps: Bump[];
  charms: Charm[];
  sparks: Spark[];
  score: number;
  coins: number;
  lives: number;
  time: number;
  tick: number;
  timer: number;
};

export function newWorld(): World {
  const world: World = {
    phase: "title",
    clear: "slide",
    level: 0,
    theme: LEVELS[0].theme,
    map: [],
    width: 0,
    goal: 0,
    camera: 0,
    hero: { x: 0, y: 0, w: 12, h: 15, vx: 0, vy: 0, facing: 1, ground: false, coyote: 0, buffer: 0, stride: 0, hidden: false, charged: false, safe: 0 },
    foes: [],
    bits: [],
    bumps: [],
    charms: [],
    sparks: [],
    score: 0,
    coins: 0,
    lives: 3,
    time: 0,
    tick: 0,
    timer: 0,
  };
  load(world, 0);
  return world;
}

/** Lays a level out afresh: its tiles, its foes, the hero at the start, the clock full. */
function load(world: World, index: number) {
  const level = LEVELS[index];
  world.level = index;
  world.theme = level.theme;
  world.map = level.rows.map((row) => [...row]);
  world.width = world.map[0].length * TILE;
  world.camera = 0;
  world.foes = [];
  world.bits = [];
  world.bumps = [];
  world.charms = [];
  world.sparks = [];
  world.time = level.time;
  world.clear = "slide";
  Object.assign(world.hero, { vx: 0, vy: 0, facing: 1, ground: false, coyote: 0, buffer: 0, stride: 0, hidden: false, safe: 0 });
  world.map.forEach((row, y) =>
    row.forEach((letter, x) => {
      if (letter === "@") {
        world.hero.x = x * TILE + 2;
        world.hero.y = y * TILE + 1;
        row[x] = ".";
      } else if (letter === "F") {
        world.goal = x * TILE + TILE / 2;
        row[x] = "=";
      } else if (letter === "e" || letter === "k") {
        world.foes.push({ kind: letter === "e" ? "walker" : "spiky", x: x * TILE + 1, y: y * TILE + 4, w: 14, h: 12, vx: -0.5, vy: 0, awake: false, squashed: 0, flipped: false, stride: 0 });
        row[x] = ".";
      }
    }),
  );
}

export function step(world: World, keys: Keys) {
  world.tick++;
  if (world.phase === "title") {
    if (keys.start) {
      Object.assign(world, { score: 0, coins: 0, lives: 3 });
      world.hero.charged = false;
      load(world, 0);
      card(world);
    }
  } else if (world.phase === "card") {
    if (--world.timer <= 0) world.phase = "play";
  } else if (world.phase === "play") {
    play(world, keys);
  } else if (world.phase === "dying") {
    world.hero.vy = Math.min(world.hero.vy + GRAVITY, FALL);
    world.hero.y += world.hero.vy;
    if (--world.timer <= 0) {
      world.lives--;
      if (world.lives > 0) {
        load(world, world.level);
        card(world);
      } else {
        world.phase = "over";
        world.timer = 60;
      }
    }
  } else if (world.phase === "clear") {
    finish(world);
  } else if (--world.timer <= 0 && keys.start) {
    world.phase = "title";
    load(world, 0);
  }
  drift(world);
  keys.jumped = false;
  keys.thrown = false;
  keys.start = false;
}

function card(world: World) {
  world.phase = "card";
  world.timer = 150;
}

function play(world: World, keys: Keys) {
  const hero = world.hero;
  if (world.tick % CLOCK === 0 && --world.time <= 0) return die(world);

  const way = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const top = keys.run ? RUN : WALK;
  if (way !== 0) {
    hero.facing = way > 0 ? 1 : -1;
    hero.vx += Math.sign(hero.vx) === -way ? way * SKID : way * (keys.run ? RUN_PUSH : WALK_PUSH);
    if (Math.abs(hero.vx) > top) hero.vx = Math.sign(hero.vx) * Math.max(top, Math.abs(hero.vx) - FRICTION);
  } else {
    hero.vx = Math.sign(hero.vx) * Math.max(0, Math.abs(hero.vx) - FRICTION);
  }

  hero.buffer = keys.jumped ? GRACE : hero.buffer - 1;
  hero.coyote = hero.ground ? GRACE : hero.coyote - 1;
  if (hero.buffer > 0 && hero.coyote > 0) {
    hero.vy = JUMP - Math.abs(hero.vx) * 0.25;
    hero.buffer = 0;
    hero.coyote = 0;
  }
  hero.vy = Math.min(hero.vy + (keys.jump && hero.vy < 0 ? GRAVITY_HELD : GRAVITY), FALL);

  moveX(world, hero);
  if (hero.x < world.camera) {
    hero.x = world.camera;
    hero.vx = Math.max(0, hero.vx);
  }
  const { landed, head } = moveY(world, hero);
  hero.ground = landed;
  if (head) hit(world, head.col, head.row);
  hero.stride += Math.abs(hero.vx) * 0.07;
  if (hero.y > H) return die(world);

  if (hero.safe > 0) hero.safe--;
  if (keys.thrown && hero.charged && world.sparks.length < SPARKS)
    world.sparks.push({ x: hero.x + (hero.facing > 0 ? hero.w : -4), y: hero.y + hero.h - 7, vx: hero.facing * SPARK + hero.vx * 0.5, life: SPARK_LIFE });

  gather(world);
  charms(world);
  sparks(world);
  foes(world, keys);
  if (world.phase !== "play") return;

  if (hero.x + hero.w >= world.goal - TILE / 2) {
    world.phase = "clear";
    world.clear = "slide";
    world.score += Math.max(100, Math.round((12 * TILE - hero.y) / TILE) * 400);
    hero.x = world.goal - hero.w;
    hero.vx = 0;
    hero.vy = 0;
  }
  world.camera = Math.min(Math.max(world.camera, hero.x + hero.w / 2 - W * 0.4), world.width - W);
}

function die(world: World) {
  world.phase = "dying";
  world.timer = 110;
  world.hero.charged = false;
  world.hero.safe = 0;
  world.hero.vx = 0;
  world.hero.vy = -5;
}

/** After the pole: slide down it, walk into the gate, count the clock into the score, then on. */
function finish(world: World) {
  const hero = world.hero;
  if (world.clear === "slide") {
    hero.y += 2;
    const foot = 12 * TILE - hero.h;
    if (hero.y >= foot) {
      hero.y = foot;
      world.clear = "walk";
    }
  } else if (world.clear === "walk") {
    hero.facing = 1;
    hero.vx = 1.2;
    hero.vy = Math.min(hero.vy + GRAVITY, FALL);
    moveX(world, hero);
    hero.ground = moveY(world, hero).landed;
    hero.stride += 0.09;
    if (hero.x > world.goal + 5 * TILE) {
      hero.hidden = true;
      world.clear = "tally";
    }
  } else if (world.clear === "tally") {
    if (world.time > 0) {
      const counted = Math.min(world.time, 2);
      world.time -= counted;
      world.score += counted * 50;
    } else {
      world.clear = "done";
      world.timer = 80;
    }
  } else if (--world.timer <= 0) {
    if (world.level + 1 < LEVELS.length) {
      load(world, world.level + 1);
      card(world);
    } else {
      world.phase = "won";
      world.timer = 60;
    }
  }
}

function solid(world: World, col: number, row: number) {
  if (col < 0 || col >= world.map[0].length) return true;
  if (row < 0 || row >= ROWS) return false;
  return SOLID.has(world.map[row][col]);
}

/** Moves a body along x and stops it at a wall; says whether it hit one. */
function moveX(world: World, body: Body) {
  body.x += body.vx;
  if (body.vx === 0) return false;
  const top = Math.floor(body.y / TILE);
  const bottom = Math.floor((body.y + body.h - 1) / TILE);
  const col = Math.floor((body.vx > 0 ? body.x + body.w - 1 : body.x) / TILE);
  for (let row = top; row <= bottom; row++) {
    if (!solid(world, col, row)) continue;
    body.x = body.vx > 0 ? col * TILE - body.w : (col + 1) * TILE;
    return true;
  }
  return false;
}

/** Moves a body along y: lands it on a floor, or stops it under a ceiling and names the tile its head struck. */
function moveY(world: World, body: Body): { landed: boolean; head: { col: number; row: number } | null } {
  body.y += body.vy;
  const left = Math.floor(body.x / TILE);
  const right = Math.floor((body.x + body.w - 1) / TILE);
  if (body.vy > 0) {
    const row = Math.floor((body.y + body.h - 1) / TILE);
    for (let col = left; col <= right; col++) {
      if (!solid(world, col, row)) continue;
      body.y = row * TILE - body.h;
      body.vy = 0;
      return { landed: true, head: null };
    }
  } else if (body.vy < 0) {
    const row = Math.floor(body.y / TILE);
    const middle = Math.floor((body.x + body.w / 2) / TILE);
    const struck = [middle, left, right].find((col) => solid(world, col, row));
    if (struck !== undefined) {
      body.y = (row + 1) * TILE;
      body.vy = 0;
      return { landed: false, head: { col: struck, row } };
    }
  }
  return { landed: false, head: null };
}

/** A tile struck from below: a bonus block pays a coin, a charm block lets out a charm, a brick breaks, and a foe standing on either is knocked off. */
function hit(world: World, col: number, row: number) {
  if (row < 0 || row >= ROWS || col < 0 || col >= world.map[0].length) return;
  const letter = world.map[row][col];
  const x = col * TILE;
  const y = row * TILE;
  if (letter === "*") {
    world.map[row][col] = "u";
    world.coins++;
    world.score += 200;
    world.bits.push({ kind: "coin", x: x + 4, y: y - 12, vx: 0, vy: -3.5, life: 26, text: "" });
    world.bumps.push({ col, row, t: 8 });
  } else if (letter === "c") {
    world.map[row][col] = "u";
    world.charms.push({ x: x + 3, y, t: 0 });
    world.bumps.push({ col, row, t: 8 });
  } else if (letter === "B") {
    world.map[row][col] = ".";
    world.score += 50;
    for (const [dx, dy] of [[-1, -4], [1, -4], [-1, -2.5], [1, -2.5]])
      world.bits.push({ kind: "debris", x: x + 6 + dx * 4, y: y + 6 + (dy < -3 ? -4 : 4), vx: dx * 1.1, vy: dy, life: 70, text: "" });
  } else {
    return;
  }
  for (const foe of world.foes) {
    if (foe.flipped || foe.squashed) continue;
    if (foe.x + foe.w > x && foe.x < x + TILE && Math.abs(foe.y + foe.h - y) < 4) knock(world, foe);
  }
}

function knock(world: World, foe: Foe) {
  foe.flipped = true;
  foe.vy = -3;
  foe.vx = 0.6 * Math.sign(foe.vx || 1);
  points(world, foe.x, foe.y, 100);
}

function points(world: World, x: number, y: number, score: number) {
  world.score += score;
  world.bits.push({ kind: "points", x, y, vx: 0, vy: -0.6, life: 40, text: String(score) });
}

function gather(world: World) {
  const hero = world.hero;
  const left = Math.floor(hero.x / TILE);
  const right = Math.floor((hero.x + hero.w - 1) / TILE);
  const top = Math.floor(hero.y / TILE);
  const bottom = Math.floor((hero.y + hero.h - 1) / TILE);
  for (let row = Math.max(0, top); row <= Math.min(ROWS - 1, bottom); row++)
    for (let col = left; col <= right; col++) {
      if (world.map[row]?.[col] !== "o") continue;
      world.map[row][col] = ".";
      world.coins++;
      world.score += 100;
    }
  if (world.coins >= 100) {
    world.coins -= 100;
    world.lives++;
  }
}

/** Charms rise a tile out of their block, then hover; touching one charges the scout. */
function charms(world: World) {
  const hero = world.hero;
  for (const charm of world.charms) {
    charm.t++;
    if (charm.t <= TILE) charm.y--;
  }
  const taken = world.charms.filter((charm) => charm.t > TILE / 2 && touching(hero, { x: charm.x, y: charm.y - 10, w: 10, h: 10, vx: 0, vy: 0 }));
  if (taken.length === 0) return;
  world.charms = world.charms.filter((charm) => !taken.includes(charm));
  hero.charged = true;
  points(world, hero.x, hero.y - 8, 1000);
}

/** Sparks fly straight until they hit a wall, run out, or strike a foe, any foe. */
function sparks(world: World) {
  for (const spark of world.sparks) {
    spark.x += spark.vx;
    spark.life--;
    if (solid(world, Math.floor((spark.x + 2) / TILE), Math.floor((spark.y + 2) / TILE))) spark.life = 0;
    const struck = world.foes.find((foe) => foe.awake && !foe.flipped && !foe.squashed && touching({ x: spark.x, y: spark.y, w: 4, h: 4, vx: 0, vy: 0 }, foe));
    if (struck) {
      knock(world, struck);
      spark.life = 0;
    }
  }
  world.sparks = world.sparks.filter((spark) => spark.life > 0 && spark.x > world.camera - TILE && spark.x < world.camera + W + TILE);
}

/** A foe touched the scout from the side: a charged scout loses the charge and blinks a while; otherwise the scout falls. */
function hurt(world: World) {
  const hero = world.hero;
  if (hero.safe > 0) return;
  if (!hero.charged) return die(world);
  hero.charged = false;
  hero.safe = SAFE;
}

function touching(a: Body, b: Body) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function foes(world: World, keys: Keys) {
  const hero = world.hero;
  for (const foe of world.foes) {
    if (!foe.awake && foe.x < world.camera + W + 8) foe.awake = true;
    if (!foe.awake) continue;
    if (foe.squashed > 0) {
      foe.squashed--;
      continue;
    }
    foe.vy = Math.min(foe.vy + GRAVITY, FALL);
    if (foe.flipped) {
      foe.x += foe.vx;
      foe.y += foe.vy;
      continue;
    }
    if (moveX(world, foe)) foe.vx = -foe.vx;
    moveY(world, foe);
    foe.stride += 0.08;
    if (world.phase !== "play" || !touching(hero, foe)) continue;
    const fromAbove = hero.vy > 0 && hero.y + hero.h - foe.y < 8;
    if (foe.kind === "walker" && fromAbove) {
      foe.squashed = 30;
      foe.vx = 0;
      hero.vy = keys.jump ? STOMP_BOUNCE * 1.5 : STOMP_BOUNCE;
      points(world, foe.x, foe.y - 8, 100);
    } else {
      hurt(world);
    }
  }
  world.foes = world.foes.filter((foe) => !(foe.squashed === 1 || foe.y > H || foe.x < world.camera - 4 * TILE));
}

/** What moves on its own between frames: coins and rubble falling, scores rising, blocks settling. */
function drift(world: World) {
  for (const bit of world.bits) {
    bit.x += bit.vx;
    bit.y += bit.vy;
    if (bit.kind !== "points") bit.vy += GRAVITY * (bit.kind === "coin" ? 0.75 : 1);
    bit.life--;
  }
  world.bits = world.bits.filter((bit) => bit.life > 0 && bit.y < H + TILE);
  for (const bump of world.bumps) bump.t--;
  world.bumps = world.bumps.filter((bump) => bump.t > 0);
}
