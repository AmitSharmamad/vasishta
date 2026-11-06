// The race's rules: your bike and the pack, the traffic both ways, fists,
// boots, clubs and pipes, crashes and the walk back to the bike, the law, the
// purse at the line and the bike shop after it. Advanced a sixtieth of a
// second at a time; draw.ts reads the world and never changes it.
import { PROPS, ROAD, SEGMENT, THEMES, WALL, build, segmentAt, type Track } from "./road";

/** The scene's own coordinates; the canvas behind it is as sharp as the screen allows. */
export const W = 640;
export const H = 480;
export const STEP = 1 / 60;
/** The first bike's top speed: a segment a frame. */
export const MAX = SEGMENT * 60;
export const CAM_H = 1000;
export const DEPTH = 1 / Math.tan((50 * Math.PI) / 180);
/** How far ahead of the camera the bike rides. */
export const PLAYER_Z = CAM_H * DEPTH;
/** World units per art unit: at the bike's distance an art unit shows two scene pixels wide. */
export const SPRITE = CAM_H / 160;
/** Riders and bikes stand this much bigger than their art. */
export const RIDER = 1.35;

const ACCEL = MAX / 5;
const BRAKE = -MAX;
const DECEL = -MAX / 5;
const OFF_DECEL = -MAX / 2;
const CENTRIFUGAL = 0.3;
const SWING = 16;
/** The frame of a swing on which the blow lands. */
const STRIKE = 10;
const PURSE = [1500, 1000, 700, 400, 250, 150, 100, 50];

/** How wide something of `px` art pixels stands, in road half-widths. */
export const span = (px: number, mult: number) => (px * mult * SPRITE) / ROAD;
export const BIKE = span(30, RIDER);

export type Weapon = "none" | "club" | "pipe";
export type Move = "hit" | "kick";
/** What each blow reaches, how hard it lands, and how far it shoves the one it hits. */
const BLOWS = {
  none: { reach: 0.34, blow: 9, shove: 0.9 },
  club: { reach: 0.44, blow: 16, shove: 1 },
  pipe: { reach: 0.48, blow: 22, shove: 1.1 },
  kick: { reach: 0.28, blow: 5, shove: 4.2 },
};
const blowOf = (move: Move, weapon: Weapon) => (move === "kick" ? BLOWS.kick : BLOWS[weapon]);

/** The bikes the shop sells: how fast, how quick off the mark, how much of a crash they shrug off. */
export const BIKES = [
  { name: "HORNET 250", price: 0, top: 1, accel: 1, tough: 1, look: 0 },
  { name: "BRUTE 600", price: 3000, top: 1.08, accel: 1.15, tough: 0.8, look: 9 },
  { name: "VANDAL 900", price: 8000, top: 1.16, accel: 1.3, tough: 0.65, look: 10 },
];

export const CARS = [
  { w: 72, h: 40, mult: 1.5 },
  { w: 68, h: 52, mult: 1.55 },
  { w: 80, h: 64, mult: 1.75 },
];
export const CAR_COLORS = ["#d8d8d4", "#b3262a", "#2a5aa8", "#2f2f33", "#d6b33a", "#3f7a4a", "#8a8f96"];
const carSpan = (kind: number) => span(CARS[kind].w, CARS[kind].mult);

const RIVALS: { name: string; look: number; top: number; mean: number; weapon: Weapon; line: string }[] = [
  { name: "VEX", look: 1, top: 0.92, mean: 0.9, weapon: "club", line: "STAY OUT OF MY MIRROR." },
  { name: "KIRA", look: 2, top: 0.9, mean: 0.6, weapon: "none", line: "TRY TO KEEP UP, ROOKIE." },
  { name: "DUTCH", look: 3, top: 0.89, mean: 0.8, weapon: "pipe", line: "THIS ROAD HAS A TOLL. ME." },
  { name: "MOSS", look: 4, top: 0.86, mean: 0.5, weapon: "none", line: "I JUST LIKE THE WIND." },
  { name: "SABLE", look: 5, top: 0.88, mean: 0.75, weapon: "none", line: "NOTHING PERSONAL." },
  { name: "ROOK", look: 6, top: 0.85, mean: 0.55, weapon: "club", line: "SEE YOU IN THE GUTTER." },
  { name: "JINX", look: 7, top: 0.87, mean: 1, weapon: "pipe", line: "I BITE." },
];
export const COP_LOOK = 8;

export type Pose = "ride" | "leanL" | "leanR" | "punchL" | "punchR" | "clubL" | "clubR" | "pipeL" | "pipeR" | "kickL" | "kickR";
export type Keys = {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  hitL: boolean;
  hitR: boolean;
  kickL: boolean;
  kickR: boolean;
  start: boolean;
  /** A fresh press of left or right, for the shop. */
  tapL: boolean;
  tapR: boolean;
};

export type Rider = {
  name: string;
  look: number;
  cop: boolean;
  line: string;
  z: number;
  x: number;
  speed: number;
  top: number;
  mean: number;
  vx: number;
  lean: number;
  stamina: number;
  full: number;
  weapon: Weapon;
  swing: number;
  side: -1 | 1;
  move: Move;
  cool: number;
  lane: number;
  think: number;
  hurt: number;
  /** Frames left on the ground; while down, the body tumbles at tz and the bike slides at z. */
  down: number;
  tz: number;
  tx: number;
  tv: number;
  th: number;
  tvh: number;
  bv: number;
  done: number | null;
};

export type Car = { z: number; x: number; speed: number; dir: 1 | -1; kind: number; look: number; honked: boolean };

/** A spill: the bike slides on at the player's z; the rider flies to z here, then runs back to it. */
export type Crash = { phase: "fly" | "run"; t: number; z: number; x: number; v: number; h: number; vh: number; bv: number; busted: boolean };

export type Player = {
  z: number;
  x: number;
  speed: number;
  vx: number;
  lean: number;
  stamina: number;
  damage: number;
  weapon: Weapon;
  swing: number;
  side: -1 | 1;
  move: Move;
  hurt: number;
  crash: Crash | null;
  done: number | null;
};

/** A burst of stars where a blow lands, or sparks off a sliding bike. */
export type Spark = { z: number; x: number; h: number; t: number; big: boolean };

export type Result = { kind: "placed" | "busted" | "wrecked"; place: number; prize: number; cost: number; advance: boolean; champion: boolean };

export type World = {
  phase: "title" | "grid" | "race" | "finish" | "result" | "shop";
  t: number;
  level: number;
  round: number;
  cash: number;
  bike: number;
  owned: number;
  pick: number;
  track: Track;
  player: Player;
  riders: Rider[];
  cars: Car[];
  sparks: Spark[];
  time: number;
  message: { text: string; t: number } | null;
  taunt: string | null;
  sounds: string[];
  sky: number;
  shake: number;
  result: Result | null;
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const bikeOf = (world: World) => BIKES[world.bike];

export function newWorld(): World {
  const world: World = {
    phase: "title",
    t: 0,
    level: 0,
    round: 0,
    cash: 0,
    bike: 0,
    owned: 0,
    pick: 0,
    track: build(0, 0),
    player: freshPlayer(0),
    riders: [],
    cars: [],
    sparks: [],
    time: 0,
    message: null,
    taunt: null,
    sounds: [],
    sky: 0,
    shake: 0,
    result: null,
  };
  line(world);
  return world;
}

function freshPlayer(z: number): Player {
  return { z, x: 0.7, speed: 0, vx: 0, lean: 0, stamina: 100, damage: 0, weapon: "none", swing: 0, side: 1, move: "hit", hurt: 0, crash: null, done: null };
}

/** The grid: two abreast behind the start line, you on the back row so the pack is ahead of you, the law (after the first race) a way back. */
function line(world: World) {
  const { track } = world;
  const slot = (i: number) => ({ z: track.startZ - 300 - Math.floor(i / 2) * 420, x: i % 2 ? 0.7 : 0.3 });
  world.player = freshPlayer(slot(6).z);
  world.player.x = slot(6).x;
  const boost = world.level * 0.015 + world.round * 0.04;
  world.riders = RIVALS.map((r, i) => {
    const at = slot(i < 6 ? i : i + 1);
    return rider(r.name, r.look, false, r.line, at.z, at.x, Math.min(1.05, r.top + boost), r.mean, 40 + world.level * 8 + world.round * 15, r.weapon);
  });
  if (world.level > 0 || world.round > 0)
    world.riders.push(rider("THE LAW", COP_LOOK, true, "PULL OVER.", track.startZ - 15000, 0.5, 0.95 + boost, 1, 90, "club"));
  world.cars = [];
  world.sparks = [];
  for (let i = 0; i < track.theme.traffic; i++) {
    const car: Car = { z: 0, x: 0, speed: 0, dir: 1, kind: 0, look: 0, honked: false };
    respawn(world, car, 4000, 55000);
    world.cars.push(car);
  }
}

function rider(name: string, look: number, cop: boolean, line: string, z: number, x: number, top: number, mean: number, full: number, weapon: Weapon): Rider {
  return {
    name, look, cop, line, z, x, speed: 0, top, mean, vx: 0, lean: 0, stamina: full, full, weapon,
    swing: 0, side: 1, move: "hit", cool: 60, lane: x, think: 120 + Math.random() * 200, hurt: 0,
    down: 0, tz: 0, tx: 0, tv: 0, th: 0, tvh: 0, bv: 0, done: null,
  };
}

function respawn(world: World, car: Car, near: number, far: number) {
  const oncoming = Math.random() < 0.45;
  const roll = Math.random();
  car.kind = roll < 0.6 ? 0 : roll < 0.85 ? 1 : 2;
  car.look = Math.floor(Math.random() * CAR_COLORS.length);
  car.dir = oncoming ? -1 : 1;
  car.x = (oncoming ? -1 : 1) * (Math.random() < 0.5 ? 0.27 : 0.73);
  car.speed = MAX * (0.28 + Math.random() * 0.17);
  car.honked = false;
  const end = world.track.segments.length * SEGMENT - 4000;
  car.z = Math.min(world.player.z + near + Math.random() * (far - near), end);
}

function say(world: World, text: string, t = 120) {
  world.message = { text, t };
}

function spark(world: World, z: number, x: number, h: number, big: boolean) {
  world.sparks.push({ z, x, h, t: big ? 14 : 8, big });
}

export function ordinal(n: number) {
  return `${n}${n === 1 ? "ST" : n === 2 ? "ND" : n === 3 ? "RD" : "TH"}`;
}

/** Your place in the race: one plus everyone ahead on the road or over the line before you. */
export function place(world: World) {
  const p = world.player;
  let ahead = 0;
  for (const r of world.riders) {
    if (r.cop) continue;
    if (p.done !== null) {
      if (r.done !== null && r.done < p.done) ahead++;
    } else if (r.done !== null || r.z > p.z) ahead++;
  }
  return ahead + 1;
}

export function racers(world: World) {
  return world.riders.filter((r) => !r.cop).length + 1;
}

export function step(world: World, keys: Keys) {
  world.t++;
  if (world.message && --world.message.t <= 0) world.message = null;
  if (world.shake > 0) world.shake--;
  for (const s of world.sparks) s.t--;
  world.sparks = world.sparks.filter((s) => s.t > 0);
  const { start, hitL, hitR, kickL, kickR, tapL, tapR } = keys;
  keys.start = keys.hitL = keys.hitR = keys.kickL = keys.kickR = keys.tapL = keys.tapR = false;
  const p = world.player;

  if (world.phase === "title") {
    if (start) {
      Object.assign(world, { level: 0, round: 0, cash: 0, bike: 0, owned: 0 });
      begin(world);
      return;
    }
    p.speed += (MAX * 0.85 - p.speed) * 0.02;
    p.x += (0.5 - p.x) * 0.02;
    p.z += p.speed * STEP;
    if (p.z > world.track.finishZ) {
      world.track = build(Math.floor(Math.random() * THEMES.length), 0);
      line(world);
    }
    rivals(world, false);
    traffic(world);
  } else if (world.phase === "grid") {
    if (world.t === 1 || world.t === 60 || world.t === 120) world.sounds.push("beep");
    if (world.t >= 180) {
      world.phase = "race";
      world.t = 0;
      world.taunt = null;
      world.sounds.push("go");
    }
    traffic(world);
  } else if (world.phase === "race") {
    world.time += STEP;
    drive(world, keys, hitL ? -1 : hitR ? 1 : 0, kickL ? -1 : kickR ? 1 : 0);
    if (world.phase !== "race") return;
    rivals(world, true);
    traffic(world);
    if (p.z >= world.track.finishZ && p.done === null && !p.crash) {
      p.done = world.time;
      world.phase = "finish";
      world.t = 0;
      say(world, `${ordinal(place(world))} PLACE`, 150);
      world.sounds.push("finish");
    }
  } else if (world.phase === "finish") {
    p.speed = Math.max(0, p.speed + DECEL * 1.5 * STEP);
    p.x += (0.5 - p.x) * 0.02;
    p.z += p.speed * STEP;
    rivals(world, false);
    traffic(world);
    if (world.t > 150) settle(world, "placed");
  } else if (world.phase === "result") {
    if (start) {
      world.phase = "shop";
      world.t = 0;
      world.pick = world.bike;
    }
    return;
  } else if (world.phase === "shop") {
    shop(world, start, tapL, tapR);
    return;
  }

  const seg = segmentAt(world.track, p.z);
  world.sky += seg.curve * (p.speed / MAX) * 1.2;
}

function begin(world: World) {
  world.track = build(world.level, world.round);
  line(world);
  world.phase = "grid";
  world.t = 0;
  world.time = 0;
  world.result = null;
  const loud = world.riders.filter((r) => !r.cop);
  const who = loud[Math.floor(Math.random() * loud.length)];
  world.taunt = `${who.name}: "${who.line}"`;
  say(world, world.track.theme.name, 170);
}

/** The shop: left and right to look, Enter to buy what you can afford or ride what you own. */
function shop(world: World, start: boolean, tapL: boolean, tapR: boolean) {
  if (tapL) world.pick = (world.pick + BIKES.length - 1) % BIKES.length;
  if (tapR) world.pick = (world.pick + 1) % BIKES.length;
  if (tapL || tapR) world.sounds.push("tick");
  if (!start) return;
  const bike = BIKES[world.pick];
  if (world.pick > world.owned) {
    if (world.cash < bike.price) {
      say(world, "NOT ENOUGH CASH", 90);
      world.sounds.push("nope");
      return;
    }
    world.cash -= bike.price;
    world.owned = world.pick;
    world.sounds.push("buy");
  }
  world.bike = world.pick;
  if (world.result?.advance) {
    world.level++;
    if (world.level >= THEMES.length) {
      world.level = 0;
      world.round++;
    }
  }
  begin(world);
}

function settle(world: World, kind: Result["kind"]) {
  const n = place(world);
  const scale = 1 + world.level * 0.25 + world.round * 0.5;
  const prize = kind === "placed" ? Math.round((PURSE[n - 1] * scale) / 10) * 10 : 0;
  const cost = kind === "busted" ? 1000 + 250 * world.level : kind === "wrecked" ? 1500 + 300 * world.level : 0;
  const advance = kind === "placed" && n <= 3;
  world.cash = Math.max(0, world.cash + prize - cost);
  world.result = { kind, place: n, prize, cost, advance, champion: advance && world.level === THEMES.length - 1 };
  world.phase = "result";
  world.t = 0;
}

function drive(world: World, keys: Keys, hit: number, kick: number) {
  const p = world.player;
  const track = world.track;
  const bike = bikeOf(world);
  if (p.hurt > 0) p.hurt--;
  if (p.crash) {
    tumble(world);
    return;
  }
  const seg = segmentAt(track, p.z);
  const sp = p.speed / MAX;
  const steer = STEP * 2 * Math.min(sp, 1);
  const turn = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  p.x += turn * steer;
  p.x -= steer * sp * seg.curve * CENTRIFUGAL;
  p.x += p.vx * STEP;
  p.vx *= 0.88;
  p.lean += (turn - p.lean) * 0.15;

  const top = MAX * bike.top;
  if (keys.up) p.speed += ACCEL * bike.accel * STEP;
  else if (keys.down) p.speed += BRAKE * STEP;
  else p.speed += DECEL * STEP;
  if (Math.abs(p.x) > 1 && p.speed > MAX * track.theme.offroad) p.speed += OFF_DECEL * STEP;
  p.speed = clamp(p.speed, 0, top);
  p.z += p.speed * STEP;

  const wall = p.x < 0 ? seg.left : seg.right;
  if (wall && Math.abs(p.x) > WALL - 0.1) {
    if (p.speed > MAX * 0.3) return crash(world);
    p.x = Math.sign(p.x) * (WALL - 0.1);
    p.speed *= 0.8;
  }
  p.x = clamp(p.x, -3, 3);
  if (hitsProp(world, p.z, p.x) || carAt(world, p.z, p.x)) return crash(world);

  if ((hit || kick) && p.swing === 0) {
    p.swing = SWING;
    p.side = (hit || kick) as -1 | 1;
    p.move = kick ? "kick" : "hit";
    world.sounds.push("swish");
  }
  if (p.swing > 0 && --p.swing === STRIKE) playerStrike(world);
}

function hitsProp(world: World, z: number, x: number) {
  const track = world.track;
  for (const s of [segmentAt(track, z), segmentAt(track, z + SEGMENT)])
    for (const prop of s.props) {
      const kind = PROPS[prop.kind];
      if (kind.solid && Math.abs(x - prop.offset) < span(kind.solid, kind.mult) / 2 + BIKE / 2) return true;
    }
  return false;
}

/** The car a bike at z and x is touching: just behind it to just past its bumper (a
 *  frame's closing speed head-on is under the window, so nothing slips through). */
function carAt(world: World, z: number, x: number) {
  for (const car of world.cars) {
    const dz = car.z - z;
    if (dz > -120 && dz < 180 && Math.abs(car.x - x) < carSpan(car.kind) / 2 + BIKE * 0.3) return car;
  }
  return null;
}

function crash(world: World) {
  const p = world.player;
  const cop = world.riders.find((r) => r.cop && r.down === 0 && Math.abs(r.z - p.z) < 1200);
  p.crash = { phase: "fly", t: 0, z: p.z, x: p.x, v: p.speed * 0.8, h: 0, vh: 2600, bv: p.speed * 0.5, busted: !!cop };
  p.damage = Math.min(100, p.damage + (5 + 9 * (p.speed / MAX)) * bikeOf(world).tough);
  p.speed = 0;
  p.swing = 0;
  p.vx = 0;
  p.weapon = "none";
  world.shake = 14;
  world.sounds.push("crash");
}

function tumble(world: World) {
  const p = world.player;
  const c = p.crash!;
  c.t++;
  p.z += c.bv * STEP;
  if (c.bv > MAX * 0.1 && c.t % 3 === 0) spark(world, p.z, p.x + (Math.random() - 0.5) * 0.1, 20, false);
  c.bv = Math.max(0, c.bv - MAX * 0.9 * STEP);
  if (c.phase === "fly") {
    c.z += c.v * STEP;
    c.v = Math.max(0, c.v - MAX * 1.3 * STEP);
    c.h += c.vh * STEP;
    c.vh -= 7000 * STEP;
    if (c.h < 0) {
      c.h = 0;
      if (Math.abs(c.vh) > 500) world.sounds.push("thud");
      c.vh = Math.abs(c.vh) > 500 ? -c.vh * 0.4 : 0;
    }
    if (c.busted && c.t === 30) {
      say(world, "BUSTED!", 200);
      world.sounds.push("siren");
    }
    if (c.t > 70 && c.v === 0 && c.bv === 0 && c.h === 0) {
      if (c.busted) return settle(world, "busted");
      if (p.damage >= 100) return settle(world, "wrecked");
      c.phase = "run";
    }
    return;
  }
  const dz = p.z - c.z;
  const run = 2600 * STEP;
  c.z += clamp(dz, -run, run);
  c.x += clamp(p.x - c.x, -0.03, 0.03);
  if (Math.abs(p.z - c.z) < 1 && Math.abs(p.x - c.x) < 0.04) {
    p.crash = null;
    p.stamina = 100;
    p.x = clamp(p.x, -WALL + 0.15, WALL - 0.15);
  }
}

function playerStrike(world: World) {
  const p = world.player;
  const { reach, blow, shove } = blowOf(p.move, p.weapon);
  let target: Rider | null = null;
  for (const r of world.riders) {
    if (r.down > 0) continue;
    const dz = Math.abs(r.z - p.z);
    const dx = (r.x - p.x) * p.side;
    if (dz < 320 && dx > 0.02 && dx < reach && (!target || dz < Math.abs(target.z - p.z))) target = r;
  }
  if (!target) return;
  target.stamina -= blow + Math.random() * 5;
  target.vx += p.side * shove;
  target.hurt = 12;
  target.mean = Math.min(1, target.mean + 0.15);
  world.shake = p.move === "kick" ? 5 : 4;
  spark(world, target.z, (target.x + p.x) / 2, 260, p.weapon !== "none" && p.move === "hit");
  world.sounds.push(p.move === "kick" ? "kick" : p.weapon === "none" ? "punch" : "club");
  if (target.stamina > 0) return;
  knockDown(world, target);
  if (target.weapon !== "none" && p.weapon === "none") {
    p.weapon = target.weapon;
    target.weapon = "none";
    say(world, `YOU TOOK ${target.name}'S ${p.weapon.toUpperCase()}`);
  } else say(world, target.cop ? "YOU DROPPED THE LAW" : `${target.name} IS DOWN`);
}

function riderStrike(world: World, r: Rider) {
  const p = world.player;
  if (p.crash) return;
  const { reach, blow, shove } = blowOf(r.move, r.weapon);
  const dz = Math.abs(r.z - p.z);
  const dx = (p.x - r.x) * r.side;
  if (dz > 320 || dx < 0.02 || dx > reach) return;
  p.stamina -= blow * 0.75 + Math.random() * 4;
  p.vx += r.side * shove * 0.8;
  p.hurt = 12;
  world.shake = 7;
  spark(world, p.z, (p.x + r.x) / 2, 260, r.weapon !== "none" && r.move === "hit");
  world.sounds.push(r.move === "kick" ? "kick" : r.weapon === "none" ? "punch" : "club", "hurt");
  if (p.stamina <= 0) {
    p.stamina = 0;
    say(world, `${r.name} KNOCKED YOU OFF`);
    crash(world);
  }
}

function knockDown(world: World, r: Rider) {
  r.down = 160;
  r.tz = r.z;
  r.tx = r.x;
  r.tv = r.speed * 0.8;
  r.th = 0;
  r.tvh = 2400;
  r.bv = r.speed * 0.5;
  r.speed = 0;
  r.swing = 0;
  if (Math.abs(r.z - world.player.z) < 4000) world.sounds.push("crash");
}

function rivals(world: World, fight: boolean) {
  const p = world.player;
  const track = world.track;
  const racing = world.phase === "race";
  const cap = MAX * (1.03 + world.level * 0.02 + world.round * 0.05);
  for (const r of world.riders) {
    if (r.hurt > 0) r.hurt--;
    if (r.down > 0) {
      r.z += r.bv * STEP;
      if (r.bv > MAX * 0.1 && r.down % 3 === 0 && Math.abs(r.z - p.z) < 6000) spark(world, r.z, r.x, 20, false);
      r.bv = Math.max(0, r.bv - MAX * 0.9 * STEP);
      r.tz += r.tv * STEP;
      r.tv = Math.max(0, r.tv - MAX * 1.3 * STEP);
      r.th += r.tvh * STEP;
      r.tvh -= 7000 * STEP;
      if (r.th < 0) {
        r.th = 0;
        r.tvh = Math.abs(r.tvh) > 500 ? -r.tvh * 0.4 : 0;
      }
      if (--r.down === 0) {
        r.stamina = r.full * 0.8;
        r.x = clamp(r.x, -0.9, 0.9);
        r.vx = 0;
        r.lane = 0.5;
      }
      continue;
    }

    const gap = r.z - p.z;
    const close = fight && !p.crash && p.speed > MAX * 0.4 && r.mean > 0.35;
    let top = r.top * MAX;
    if (r.cop) {
      if (gap < -6000) top = MAX * 0.98;
    } else if (gap > 5000) top *= 0.9;
    else if (gap < -5000) top = Math.min(cap, top * 1.12);
    if (close && Math.abs(gap) < 700) top = clamp(p.speed - gap * 0.6, 0, cap);
    if (r.done !== null) top = MAX * 0.4;
    if (Math.abs(r.x) > 1) top = Math.min(top, MAX * track.theme.offroad);

    if (--r.think <= 0) {
      r.think = 120 + Math.random() * 240;
      r.lane = Math.random() < 0.1 ? -0.3 - Math.random() * 0.5 : 0.1 + Math.random() * 0.8;
    }
    let lane = r.lane;
    if (close && Math.abs(gap) < 1800) lane = p.x + (r.x < p.x ? -0.2 : 0.2);
    for (const car of world.cars) {
      const ahead = car.z - r.z;
      if (ahead < -150 || ahead > 2500) continue;
      const half = carSpan(car.kind) / 2 + BIKE;
      if (Math.abs(car.x - lane) < half || Math.abs(car.x - r.x) < half) {
        lane = car.x + (r.x < car.x ? -half - 0.06 : half + 0.06);
        if (car.dir === 1 && ahead < 800) top = Math.min(top, car.speed);
      }
    }
    lane = clamp(lane, -0.92, 0.92);
    const move = clamp(lane - r.x, -STEP * 1.4, STEP * 1.4);
    r.x += move + r.vx * STEP;
    r.vx *= 0.9;
    r.lean += ((Math.abs(move) > STEP * 0.3 ? Math.sign(move) : 0) - r.lean) * 0.15;

    if (world.phase === "grid") top = 0;
    r.speed = r.speed > top ? Math.max(top, r.speed + DECEL * 1.5 * STEP) : Math.min(top, r.speed + ACCEL * STEP);
    r.z += r.speed * STEP;
    if (racing && r.done === null && !r.cop && r.z >= track.finishZ) r.done = world.time;

    // Shoved into a car, a wall or a lamp post, a rider goes down like you do.
    const seg = segmentAt(track, r.z);
    const wall = r.x < 0 ? seg.left : seg.right;
    if (carAt(world, r.z, r.x) || (wall && Math.abs(r.x) > WALL - 0.1) || hitsProp(world, r.z, r.x)) {
      if (Math.abs(r.z - p.z) < 3000 && fight) say(world, `${r.name} ATE IT`, 90);
      knockDown(world, r);
      continue;
    }

    if (r.cool > 0) r.cool--;
    if (r.swing > 0) {
      if (--r.swing === STRIKE && fight) riderStrike(world, r);
    } else if (fight && r.cool === 0 && !p.crash) {
      const dx = p.x - r.x;
      const kick = r.weapon === "none" && Math.abs(dx) < BLOWS.kick.reach && Math.random() < 0.4;
      const reach = kick ? BLOWS.kick.reach : BLOWS[r.weapon].reach;
      if (Math.abs(gap) < 280 && Math.abs(dx) > 0.03 && Math.abs(dx) < reach && Math.random() < 0.06 * r.mean) {
        r.swing = SWING;
        r.side = dx > 0 ? 1 : -1;
        r.move = kick ? "kick" : "hit";
        r.cool = 35 + Math.floor(Math.random() * 45);
      }
    }
    // Shoulder to shoulder, the bikes bump apart.
    if (fight && !p.crash && Math.abs(gap) < 160 && Math.abs(p.x - r.x) < BIKE) {
      const s = p.x > r.x ? 1 : -1;
      p.vx = s * Math.max(Math.abs(p.vx), 0.5);
      r.vx = -s * Math.max(Math.abs(r.vx), 0.5);
    }
  }
}

function traffic(world: World) {
  const p = world.player;
  for (const car of world.cars) {
    let v = car.speed;
    // A car closing on you from behind slows rather than running you down.
    if (car.dir === 1) {
      const gap = p.z - car.z;
      if (gap > 0 && gap < 1200 && Math.abs(car.x - p.x) < carSpan(car.kind) / 2 + BIKE) v = Math.min(v, p.speed * 0.9);
    }
    car.z += car.dir * v * STEP;
    if (car.z < p.z - 3000 || car.z > p.z + 70000) respawn(world, car, 35000, 55000);
    if (car.dir === -1 && !car.honked && car.z > p.z && car.z - p.z < 3000 && Math.abs(car.x - p.x) < 0.45) {
      car.honked = true;
      if (world.phase === "race") world.sounds.push("horn");
    }
  }
}

export function pose(swing: number, side: number, move: Move, weapon: Weapon, lean: number): Pose {
  if (swing > 3) {
    const s = side < 0 ? "L" : "R";
    if (move === "kick") return `kick${s}`;
    return weapon === "club" ? `club${s}` : weapon === "pipe" ? `pipe${s}` : `punch${s}`;
  }
  return lean < -0.35 ? "leanL" : lean > 0.35 ? "leanR" : "ride";
}
