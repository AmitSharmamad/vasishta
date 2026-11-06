// The game's rules: a miner in a walled yard of stone pillars and crates
// lays bombs that blow in a cross, breaks crates for power-ups, clears the
// yard of critters and walks out through the hatch hidden under a crate.
// One call of step() is one frame at sixty a second; nothing here draws.

export const TILE = 16;
export const COLS = 31;
export const ROWS = 13;
/** The strip along the top that holds the clock, the score and the lives. */
export const TOP = 24;
/** The yard is wider than the screen, which follows the miner along it. */
export const FIELD = COLS * TILE;
export const W = 256;
export const H = ROWS * TILE + TOP;

/** Frames a bomb burns before it blows, and a blast stays alight. */
const FUSE = 150;
const BLAST = 30;
const SPEED = 1;
const SPEED_UP = 0.25;
const MAX_SPEED = 2;
/** Seconds on a stage's clock, and frames to a second. */
const CLOCK = 200;
const SECOND = 60;

export type Cell = "floor" | "wall" | "crate";
export type Dir = "up" | "down" | "left" | "right";
export type Prize = "bomb" | "fire" | "speed";
export type Kind = "blob" | "bat" | "hunter" | "wisp";

export type Keys = { held: Dir[]; drop: boolean; start: boolean };

export type Hero = { x: number; y: number; facing: Dir; stride: number; moving: boolean; bombs: number; fire: number; speed: number };
export type Bomb = { col: number; row: number; fuse: number; range: number; free: boolean };
export type Flame = { col: number; row: number; t: number; arm: "core" | "h" | "v" | Dir };
export type Foe = { kind: Kind; x: number; y: number; dir: Dir; dead: number; stride: number };
export type Burn = { col: number; row: number; t: number };
export type Points = { x: number; y: number; t: number; text: string };

export type Phase = "title" | "card" | "play" | "dying" | "clear" | "over";

export type World = {
  phase: Phase;
  stage: number;
  map: Cell[][];
  prizes: Map<string, Prize>;
  hatch: { col: number; row: number };
  hero: Hero;
  bombs: Bomb[];
  flames: Flame[];
  burns: Burn[];
  foes: Foe[];
  points: Points[];
  score: number;
  lives: number;
  time: number;
  tick: number;
  timer: number;
};

const STEP: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const DIRS: Dir[] = ["up", "down", "left", "right"];
const BACK: Record<Dir, Dir> = { up: "down", down: "up", left: "right", right: "left" };

/** How each critter moves: its speed, how often it turns at a crossing, whether it hunts, whether crates stop it. */
const FOES: Record<Kind, { speed: number; turn: number; hunts: boolean; ghost: boolean; worth: number }> = {
  blob: { speed: 0.5, turn: 0.15, hunts: false, ghost: false, worth: 100 },
  bat: { speed: 0.75, turn: 0.45, hunts: false, ghost: false, worth: 200 },
  hunter: { speed: 1, turn: 0.3, hunts: true, ghost: false, worth: 400 },
  wisp: { speed: 0.5, turn: 0.3, hunts: true, ghost: true, worth: 800 },
};

const key = (col: number, row: number) => `${col},${row}`;

export function newWorld(): World {
  return {
    phase: "title",
    stage: 1,
    map: [],
    prizes: new Map(),
    hatch: { col: 0, row: 0 },
    hero: freshHero(),
    bombs: [],
    flames: [],
    burns: [],
    foes: [],
    points: [],
    score: 0,
    lives: 3,
    time: CLOCK,
    tick: 0,
    timer: 0,
  };
}

function freshHero(): Hero {
  return { x: TILE, y: TILE, facing: "down", stride: 0, moving: false, bombs: 1, fire: 1, speed: SPEED };
}

/** The critters on a stage: more of them, and quicker kinds, the further in. */
function roster(stage: number): Kind[] {
  const kinds: Kind[] = [];
  const count = Math.min(5 + stage, 12);
  for (let i = 0; i < count; i++) {
    const roll = (i * 7 + stage * 3) % 10;
    if (stage >= 5 && roll < 2) kinds.push("wisp");
    else if (stage >= 3 && roll < 5) kinds.push("hunter");
    else if (stage >= 2 && roll < 8) kinds.push("bat");
    else kinds.push("blob");
  }
  return kinds;
}

/** Lays out a stage: pillars on the even squares, crates scattered, the start corner kept clear. */
function build(world: World) {
  const map: Cell[][] = [];
  for (let row = 0; row < ROWS; row++) {
    map.push([]);
    for (let col = 0; col < COLS; col++) {
      const edge = row === 0 || col === 0 || row === ROWS - 1 || col === COLS - 1;
      const pillar = row % 2 === 0 && col % 2 === 0;
      const start = row + col <= 3;
      map[row].push(edge || pillar ? "wall" : !start && Math.random() < 0.42 ? "crate" : "floor");
    }
  }
  const crates: [number, number][] = [];
  map.forEach((line, row) => line.forEach((cell, col) => cell === "crate" && crates.push([col, row])));
  shuffle(crates);
  const [hc, hr] = crates.pop()!;
  world.hatch = { col: hc, row: hr };
  world.prizes = new Map();
  const prizes: Prize[] = [(["bomb", "fire", "speed"] as Prize[])[(world.stage - 1) % 3], Math.random() < 0.5 ? "bomb" : "fire"];
  for (const prize of prizes) {
    const spot = crates.pop();
    if (spot) world.prizes.set(key(...spot), prize);
  }
  world.map = map;

  const open: [number, number][] = [];
  map.forEach((line, row) => line.forEach((cell, col) => cell === "floor" && row + col > 6 && open.push([col, row])));
  shuffle(open);
  world.foes = roster(world.stage).map((kind, i) => {
    const [col, row] = open[i % open.length];
    return { kind, x: col * TILE, y: row * TILE, dir: DIRS[i % 4], dead: 0, stride: 0 };
  });
}

function shuffle<T>(list: T[]) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
}

function begin(world: World) {
  build(world);
  const kept = world.hero;
  world.hero = { ...freshHero(), bombs: kept.bombs, fire: kept.fire, speed: kept.speed };
  world.bombs = [];
  world.flames = [];
  world.burns = [];
  world.points = [];
  world.time = CLOCK;
  world.tick = 0;
  world.phase = "card";
  world.timer = 120;
}

export function step(world: World, keys: Keys) {
  world.tick++;
  if (world.phase === "title") {
    if (keys.start || keys.drop) {
      Object.assign(world, { ...newWorld(), phase: "card" });
      begin(world);
    }
  } else if (world.phase === "card") {
    if (--world.timer <= 0) world.phase = "play";
  } else if (world.phase === "play") {
    play(world, keys);
  } else if (world.phase === "dying") {
    burnDown(world);
    if (--world.timer <= 0) {
      if (--world.lives < 0) {
        world.phase = "over";
        world.timer = 240;
      } else begin(world);
    }
  } else if (world.phase === "clear") {
    if (world.timer > 0 && world.time > 0 && world.tick % 2 === 0) {
      world.time--;
      world.score += 10;
    } else if (--world.timer <= -60) {
      world.stage++;
      begin(world);
    }
  } else if (world.phase === "over") {
    if (--world.timer <= 0 || (world.timer < 180 && keys.start)) Object.assign(world, newWorld());
  }
  keys.drop = false;
  keys.start = false;
}

function play(world: World, keys: Keys) {
  const hero = world.hero;
  if (world.tick % SECOND === 0 && --world.time <= 0) return die(world);

  const dir = keys.held[keys.held.length - 1];
  hero.moving = !!dir;
  if (dir) {
    hero.facing = dir;
    walk(world, dir);
    hero.stride++;
  }
  if (keys.drop) drop(world);

  for (const bomb of world.bombs) {
    if (!bomb.free && !overlaps(hero.x, hero.y, bomb.col, bomb.row)) bomb.free = true;
    if (bomb.fuse > 0 && --bomb.fuse <= 0) blow(world, bomb);
  }
  world.bombs = world.bombs.filter((b) => b.fuse > 0);
  burnDown(world);

  const here = { col: Math.round(hero.x / TILE), row: Math.round(hero.y / TILE) };
  const prize = world.map[here.row][here.col] === "floor" ? world.prizes.get(key(here.col, here.row)) : undefined;
  if (prize) {
    world.prizes.delete(key(here.col, here.row));
    if (prize === "bomb") hero.bombs = Math.min(hero.bombs + 1, 8);
    if (prize === "fire") hero.fire = Math.min(hero.fire + 1, 8);
    if (prize === "speed") hero.speed = Math.min(hero.speed + SPEED_UP, MAX_SPEED);
    world.score += 1000;
    world.points.push({ x: here.col * TILE + 8, y: here.row * TILE, t: 45, text: "1000" });
  }

  for (const foe of world.foes) roam(world, foe);
  world.foes = world.foes.filter((f) => f.dead === 0 || --f.dead > 0);
  for (const point of world.points) point.t--;
  world.points = world.points.filter((p) => p.t > 0);

  if (inFlame(world, hero.x, hero.y, 5)) return die(world);
  if (world.foes.some((f) => f.dead === 0 && Math.abs(f.x - hero.x) < 11 && Math.abs(f.y - hero.y) < 11)) return die(world);

  const { col, row } = world.hatch;
  const open = world.map[row][col] === "floor" && world.foes.length === 0;
  if (open && Math.abs(hero.x - col * TILE) < 4 && Math.abs(hero.y - row * TILE) < 4) {
    world.phase = "clear";
    world.timer = 60;
  }
}

function die(world: World) {
  world.hero.moving = false;
  world.phase = "dying";
  world.timer = 100;
}

function burnDown(world: World) {
  for (const flame of world.flames) flame.t--;
  world.flames = world.flames.filter((f) => f.t > 0);
  for (const burn of world.burns) if (--burn.t <= 0) world.map[burn.row][burn.col] = "floor";
  world.burns = world.burns.filter((b) => b.t > 0);
}

/** Whether a square stops whoever is walking: walls, crates, and bombs (unless the walker stands on it still). */
function blocked(world: World, col: number, row: number, ghost = false, hero = false): boolean {
  const cell = world.map[row]?.[col];
  if (cell === undefined || cell === "wall") return true;
  if (cell === "crate" && !ghost) return true;
  const bomb = world.bombs.find((b) => b.col === col && b.row === row);
  return !!bomb && !(hero && !bomb.free);
}

function overlaps(x: number, y: number, col: number, row: number) {
  return Math.abs(x - col * TILE) < TILE && Math.abs(y - row * TILE) < TILE;
}

/** Whether the hero's box at x, y would touch a blocked square. */
function hits(world: World, x: number, y: number) {
  const left = Math.floor(x / TILE);
  const right = Math.floor((x + TILE - 0.001) / TILE);
  const top = Math.floor(y / TILE);
  const bottom = Math.floor((y + TILE - 0.001) / TILE);
  for (let row = top; row <= bottom; row++)
    for (let col = left; col <= right; col++) if (blocked(world, col, row, false, true)) return true;
  return false;
}

/** Moves the hero a frame's worth, sliding round a corner when they are nearly lined up with a gap. */
function walk(world: World, dir: Dir) {
  const hero = world.hero;
  const [dx, dy] = STEP[dir];
  const v = hero.speed;
  const nx = hero.x + dx * v;
  const ny = hero.y + dy * v;
  if (!hits(world, nx, ny)) {
    hero.x = nx;
    hero.y = ny;
    return;
  }
  // Across the way they walk, how far off the nearest lane they are.
  const across = dx !== 0 ? hero.y : hero.x;
  const lane = Math.round(across / TILE);
  const off = across - lane * TILE;
  if (off !== 0) {
    const col = dx !== 0 ? Math.round(hero.x / TILE) + dx : lane;
    const row = dx !== 0 ? lane : Math.round(hero.y / TILE) + dy;
    if (!blocked(world, col, row, false, true)) {
      const nudge = Math.min(v, Math.abs(off)) * Math.sign(off);
      if (dx !== 0) hero.y -= nudge;
      else hero.x -= nudge;
      return;
    }
  }
  // Up against it: close the gap to the wall exactly.
  if (dx > 0) hero.x = Math.floor((nx + TILE - 0.001) / TILE) * TILE - TILE;
  if (dx < 0) hero.x = (Math.floor(nx / TILE) + 1) * TILE;
  if (dy > 0) hero.y = Math.floor((ny + TILE - 0.001) / TILE) * TILE - TILE;
  if (dy < 0) hero.y = (Math.floor(ny / TILE) + 1) * TILE;
}

function drop(world: World) {
  const hero = world.hero;
  const col = Math.round(hero.x / TILE);
  const row = Math.round(hero.y / TILE);
  if (world.bombs.length >= hero.bombs) return;
  if (world.bombs.some((b) => b.col === col && b.row === row)) return;
  if (world.map[row][col] !== "floor") return;
  world.bombs.push({ col, row, fuse: FUSE, range: hero.fire, free: false });
}

/** A bomb goes off: a cross of fire out to its range, stopped by walls, breaking the first crate, setting off other bombs. */
function blow(world: World, bomb: Bomb) {
  bomb.fuse = 0;
  world.flames.push({ col: bomb.col, row: bomb.row, t: BLAST, arm: "core" });
  for (const dir of DIRS) {
    const [dx, dy] = STEP[dir];
    for (let i = 1; i <= bomb.range; i++) {
      const col = bomb.col + dx * i;
      const row = bomb.row + dy * i;
      const cell = world.map[row][col];
      if (cell === "wall") break;
      if (cell === "crate") {
        if (!world.burns.some((b) => b.col === col && b.row === row)) world.burns.push({ col, row, t: BLAST });
        break;
      }
      const other = world.bombs.find((b) => b.col === col && b.row === row && b.fuse > 0);
      if (other) {
        blow(world, other);
        break;
      }
      const spot = key(col, row);
      if (world.prizes.has(spot)) {
        world.prizes.delete(spot);
        world.flames.push({ col, row, t: BLAST, arm: dir });
        break;
      }
      if (col === world.hatch.col && row === world.hatch.row) swarm(world);
      world.flames.push({ col, row, t: BLAST, arm: i === bomb.range ? dir : dx !== 0 ? "h" : "v" });
    }
  }
}

/** Fire on an open hatch wakes a few critters out of it, as a penalty. */
function swarm(world: World) {
  const { col, row } = world.hatch;
  if (world.flames.some((f) => f.col === col && f.row === row)) return;
  const kind: Kind = world.stage >= 3 ? "bat" : "blob";
  for (let i = 0; i < 3; i++) world.foes.push({ kind, x: col * TILE, y: row * TILE, dir: DIRS[i], dead: 0, stride: 0 });
}

function inFlame(world: World, x: number, y: number, inset: number) {
  return world.flames.some(
    (f) => Math.abs(x - f.col * TILE) < TILE - inset && Math.abs(y - f.row * TILE) < TILE - inset,
  );
}

/** A critter walks its lane, choosing a way at each square: hunters head for the hero when they can. */
function roam(world: World, foe: Foe) {
  if (foe.dead > 0) return;
  const rules = FOES[foe.kind];
  if (inFlame(world, foe.x, foe.y, 4)) {
    foe.dead = 40;
    world.score += rules.worth;
    world.points.push({ x: foe.x + 8, y: foe.y, t: 45, text: String(rules.worth) });
    return;
  }
  foe.stride++;
  let left = rules.speed;
  let turned = false;
  while (left > 0) {
    if (foe.x % TILE === 0 && foe.y % TILE === 0) {
      choose(world, foe);
      const [cx, cy] = STEP[foe.dir];
      if (blocked(world, foe.x / TILE + cx, foe.y / TILE + cy, rules.ghost)) return;
    }
    const [dx, dy] = STEP[foe.dir];
    const along = dx !== 0 ? foe.x : foe.y;
    const sign = dx + dy;
    // The next square along the way it walks; a bomb laid there turns it back.
    const next = sign > 0 ? (Math.floor(along / TILE) + 1) * TILE : (Math.ceil(along / TILE) - 1) * TILE;
    const col = dx !== 0 ? next / TILE : foe.x / TILE;
    const row = dx !== 0 ? foe.y / TILE : next / TILE;
    if (world.bombs.some((b) => b.col === col && b.row === row)) {
      if (turned) return;
      foe.dir = BACK[foe.dir];
      turned = true;
      continue;
    }
    const move = Math.min(left, Math.abs(next - along));
    if (dx !== 0) foe.x += dx * move;
    else foe.y += dy * move;
    left -= move;
  }
}

function choose(world: World, foe: Foe) {
  const rules = FOES[foe.kind];
  const col = foe.x / TILE;
  const row = foe.y / TILE;
  const open = DIRS.filter((d) => !blocked(world, col + STEP[d][0], row + STEP[d][1], rules.ghost));
  if (open.length === 0) return;
  if (rules.hunts) {
    const hero = world.hero;
    const hc = Math.round(hero.x / TILE);
    const hr = Math.round(hero.y / TILE);
    const near = Math.abs(hc - col) + Math.abs(hr - row) <= 6;
    if (near) {
      const want: Dir[] = [];
      if (hc < col) want.push("left");
      if (hc > col) want.push("right");
      if (hr < row) want.push("up");
      if (hr > row) want.push("down");
      const way = want.filter((d) => open.includes(d));
      if (way.length > 0 && Math.random() < 0.8) {
        foe.dir = way[Math.floor(Math.random() * way.length)];
        return;
      }
    }
  }
  const ahead = open.includes(foe.dir);
  if (ahead && Math.random() > rules.turn) return;
  const turns = open.filter((d) => d !== BACK[foe.dir]);
  const pick = turns.length > 0 ? turns : open;
  foe.dir = pick[Math.floor(Math.random() * pick.length)];
}
