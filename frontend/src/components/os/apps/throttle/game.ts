// The race's rules: your bike and the pack, crests that throw you in the air,
// the traffic both ways, fists, boots, clubs and chains, the crash and the
// run back to the bike, the law, the purse at the line, the season of five
// courses and the bike shop. Advanced a sixtieth of a second at a time;
// draw.ts reads the world and never changes it.
import { COURSES, SEGMENT, build, heightAt, segmentAt, solidOf, span, type Track } from "./road";
import { CAR_SIZES, COP, PROPS, type Move, type Weapon } from "./sprites";

export const STEP = 1 / 60;
/** The first bike's top speed: a segment a frame. */
export const MAX = SEGMENT * 60;
export const CAM_H = 1000;
/** Pull of the ground on a bike in the air. */
const GRAVITY = 34000;
/** The fastest a crest throws a bike upward. */
const LAUNCH = 5000;
const ACCEL = MAX / 4.5;
const BRAKE = -MAX * 1.1;
const DECEL = -MAX / 6;
const CENTRIFUGAL = 0.28;
/** How many rivals ride with you to fight at once; the rest race their own race. */
const BRAWLERS = 2;
/** How much faster than its own pace a rival rides to stay at your side. */
const PUSH = 1.06;
const SWING = 16;
/** The frame of a swing on which the blow lands. */
const STRIKE = 9;
/** The width of a bike that can hit something: its tyre, fairing and pegs. */
export const BIKE = span(20);
const PURSE = [1500, 1000, 750, 500, 300, 200, 120, 60, 0, 0];

/** The bikes the shop sells: how fast, how quick off the mark, how much of a crash they shrug off, and the look you wear on each. */
export const BIKES = [
  { name: "RATTLER 250", price: 0, top: 1, accel: 1, tough: 1, look: 0 },
  { name: "BRUISER 600", price: 4000, top: 1.08, accel: 1.15, tough: 0.85, look: 11 },
  { name: "WIDOW 750", price: 9000, top: 1.16, accel: 1.28, tough: 0.75, look: 12 },
  { name: "VOLTAGE 1000", price: 16000, top: 1.25, accel: 1.42, tough: 0.65, look: 13 },
];

/** What each blow reaches across the road, how hard it lands and how far it shoves. */
const BLOWS: Record<Weapon | "kick", { reach: number; blow: number; shove: number }> = {
  fist: { reach: 0.45, blow: 9, shove: 1 },
  club: { reach: 0.55, blow: 16, shove: 1.1 },
  chain: { reach: 0.62, blow: 20, shove: 1.2 },
  kick: { reach: 0.36, blow: 5, shove: 4.5 },
};

const RIVALS: { name: string; top: number; mean: number; weapon: Weapon; line: string }[] = [
  { name: "VEX", top: 0.93, mean: 0.9, weapon: "club", line: "STAY OUT OF MY MIRROR." },
  { name: "KIRA", top: 0.92, mean: 0.5, weapon: "fist", line: "TRY TO KEEP UP, ROOKIE." },
  { name: "DUTCH", top: 0.9, mean: 0.8, weapon: "chain", line: "THIS ROAD HAS A TOLL. ME." },
  { name: "MOSS", top: 0.86, mean: 0.4, weapon: "fist", line: "I JUST LIKE THE WIND." },
  { name: "SABLE", top: 0.9, mean: 0.75, weapon: "fist", line: "NOTHING PERSONAL." },
  { name: "ROOK", top: 0.87, mean: 0.6, weapon: "club", line: "SEE YOU IN THE DITCH." },
  { name: "JINX", top: 0.89, mean: 1, weapon: "chain", line: "I BITE." },
  { name: "NAILS", top: 0.88, mean: 0.7, weapon: "fist", line: "YOUR BIKE IS UGLY." },
  { name: "BRICK", top: 0.85, mean: 0.85, weapon: "club", line: "MOVE." },
];

export type Keys = {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  hitL: boolean;
  hitR: boolean;
  kickL: boolean;
  kickR: boolean;
  enter: boolean;
  back: boolean;
  /** A fresh press of an arrow, for the menus. */
  tapL: boolean;
  tapR: boolean;
  tapU: boolean;
  tapD: boolean;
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
  accel: number;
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
  /** Frames left on the ground; while down the body flies at tz and the bike slides at z. */
  down: number;
  tz: number;
  tx: number;
  tv: number;
  th: number;
  tvh: number;
  bv: number;
  done: number | null;
};

export type Car = { z: number; x: number; speed: number; dir: 1 | -1; kind: number; color: number; honked: boolean };

/** A spill: the bike slides on at the player's z; the rider flies to z here, lies a moment, then runs back. */
export type Crash = { phase: "fly" | "lie" | "run"; t: number; z: number; x: number; v: number; h: number; vh: number; bv: number; busted: boolean };

export type Player = {
  z: number;
  x: number;
  /** Height in the world; above the road while in the air. */
  y: number;
  vy: number;
  air: boolean;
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

export type Spark = { z: number; x: number; h: number; t: number; big: boolean };

export type Standing = { name: string; look: number; time: number | null; you: boolean };
export type Result = { kind: "placed" | "busted" | "wrecked"; place: number; prize: number; cost: number; qualified: boolean; standings: Standing[]; levelUp: boolean };

/** What carries over between visits. */
export type Save = { level: number; cash: number; bike: number; owned: number; qualified: boolean[] };

export type World = {
  phase: "title" | "select" | "shop" | "grid" | "race" | "finish" | "result";
  t: number;
  save: Save;
  course: number;
  /** The menu row or the bike in the shop the arrows are on. */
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
export const bikeOf = (world: World) => BIKES[world.save.bike];
const carHalf = (kind: number) => span(CAR_SIZES[kind].w) / 2;

export function fresh(): Save {
  return { level: 0, cash: 0, bike: 0, owned: 0, qualified: COURSES.map(() => false) };
}

export function newWorld(save: Save): World {
  const world: World = {
    phase: "title",
    t: 0,
    save,
    course: 0,
    pick: 0,
    track: build(0, 0),
    player: player(0),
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

function player(z: number): Player {
  return { z, x: 0.5, y: 0, vy: 0, air: false, speed: 0, vx: 0, lean: 0, stamina: 100, damage: 0, weapon: "fist", swing: 0, side: 1, move: "hit", hurt: 0, crash: null, done: null };
}

/** The grid: two abreast behind the start line, you mid-pack, the law a way back. */
function line(world: World) {
  const { track, save } = world;
  const slot = (i: number) => ({ z: track.startZ - 300 - Math.floor(i / 2) * 400, x: i % 2 ? 0.7 : 0.3 });
  const you = 6;
  world.player = player(slot(you).z);
  world.player.x = slot(you).x;
  world.player.y = heightAt(track, world.player.z);
  const boost = save.level * 0.04;
  world.riders = RIVALS.map((r, i) => {
    const at = slot(i < you ? i : i + 1);
    return rider(r.name, i + 1, false, r.line, at.z, at.x, Math.min(1.1, r.top + boost), r.mean, 45 + save.level * 12, r.weapon);
  });
  world.riders.push(rider("THE LAW", COP, true, "PULL OVER.", track.startZ - 9000, 0.5, 0.94 + boost, 1, 90, "club"));
  world.cars = [];
  world.sparks = [];
  for (let i = 0; i < track.course.traffic; i++) {
    const car: Car = { z: 0, x: 0, speed: 0, dir: 1, kind: 0, color: 0, honked: false };
    respawn(world, car, 5000, 60000);
    world.cars.push(car);
  }
}

function rider(name: string, look: number, cop: boolean, line: string, z: number, x: number, top: number, mean: number, full: number, weapon: Weapon): Rider {
  return {
    name, look, cop, line, z, x, speed: 0, top, accel: 0.8 + Math.random() * 0.3, mean, vx: 0, lean: 0, stamina: full, full, weapon,
    swing: 0, side: 1, move: "hit", cool: 60, lane: x, think: 120 + Math.random() * 200, hurt: 0,
    down: 0, tz: 0, tx: 0, tv: 0, th: 0, tvh: 0, bv: 0, done: null,
  };
}

/** A lane's centre across the road, by direction and which of its lanes. */
function laneX(world: World, dir: number) {
  const lanes = world.track.course.lanes;
  const at = lanes === 1 ? 0.5 : Math.random() < 0.5 ? 0.25 : 0.75;
  return dir * (at + (Math.random() - 0.5) * 0.12);
}

function respawn(world: World, car: Car, near: number, far: number) {
  const roll = Math.random();
  car.dir = Math.random() < 0.45 ? -1 : 1;
  car.kind = roll < 0.5 ? 0 : roll < 0.72 ? 1 : roll < 0.9 ? 2 : 3;
  car.color = Math.floor(Math.random() * 8);
  car.x = laneX(world, car.dir);
  car.speed = MAX * (0.3 + Math.random() * 0.18) * (car.kind === 3 ? 0.8 : 1);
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

/** Your place: one plus everyone ahead on the road or over the line before you. */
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

/** The engine's gear (1 to 5) and how far round the rev counter it is (0 to 1), from the speed. */
export function gearOf(world: World) {
  const share = clamp(world.player.speed / (MAX * bikeOf(world).top), 0, 1);
  const tops = [0.18, 0.36, 0.56, 0.78, 1.01];
  const gear = tops.findIndex((t) => share < t);
  const lo = gear ? tops[gear - 1] : 0;
  return { gear: gear + 1, rev: 0.3 + 0.7 * ((share - lo) / (tops[gear] - lo)) };
}

export function step(world: World, keys: Keys) {
  world.t++;
  if (world.message && --world.message.t <= 0) world.message = null;
  if (world.shake > 0) world.shake--;
  for (const s of world.sparks) s.t--;
  world.sparks = world.sparks.filter((s) => s.t > 0);
  const { enter, back, hitL, hitR, kickL, kickR, tapL, tapR, tapU, tapD } = keys;
  keys.enter = keys.back = keys.hitL = keys.hitR = keys.kickL = keys.kickR = keys.tapL = keys.tapR = keys.tapU = keys.tapD = false;
  const p = world.player;

  if (world.phase === "title") {
    if (enter) return menu(world);
    attract(world);
  } else if (world.phase === "select") {
    return select(world, enter, tapU, tapD);
  } else if (world.phase === "shop") {
    return shop(world, enter, back, tapL, tapR);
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
    ride(world, keys, hitL ? -1 : hitR ? 1 : 0, kickL ? -1 : kickR ? 1 : 0);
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
    p.speed = Math.max(0, p.speed + DECEL * 2 * STEP);
    p.x += (0.5 - p.x) * 0.02;
    p.z += p.speed * STEP;
    p.y = heightAt(world.track, p.z);
    rivals(world, false);
    traffic(world);
    if (world.t > 150) settle(world, "placed");
  } else if (world.phase === "result") {
    if (enter) menu(world);
    return;
  }
  const seg = segmentAt(world.track, p.z);
  world.sky += seg.curve * (p.speed / MAX) * 1.1;
}

/** The title runs the pack round a course behind its words, you among them on your own. */
function attract(world: World) {
  const p = world.player;
  p.speed += (MAX * 0.9 - p.speed) * 0.02;
  const car = world.cars.find((c) => c.z - p.z > 0 && c.z - p.z < 4000 && Math.abs(c.x - p.x) < 0.4);
  const want = car ? (car.x > 0 ? car.x - 0.45 : car.x + 0.45) : 0.5;
  p.x += clamp(want - p.x, -0.025, 0.025);
  p.lean += (clamp((want - p.x) * 8, -1, 1) - p.lean) * 0.1;
  p.z += p.speed * STEP;
  p.y = heightAt(world.track, p.z);
  if (p.z > world.track.finishZ - 20000) {
    world.course = (world.course + 1) % COURSES.length;
    world.track = build(world.course, 0);
    line(world);
    p.speed = MAX * 0.9;
  }
  rivals(world, false);
  traffic(world);
}

function menu(world: World) {
  world.phase = "select";
  world.t = 0;
  world.pick = world.course;
  world.result = null;
}

/** The season's courses, then the bike shop: up and down to choose, Enter to go. */
function select(world: World, enter: boolean, up: boolean, down: boolean) {
  const rows = COURSES.length + 1;
  if (up) world.pick = (world.pick + rows - 1) % rows;
  if (down) world.pick = (world.pick + 1) % rows;
  if (up || down) world.sounds.push("tick");
  if (!enter) return;
  if (world.pick === COURSES.length) {
    world.phase = "shop";
    world.pick = world.save.bike;
    world.sounds.push("tick");
    return;
  }
  world.course = world.pick;
  begin(world);
}

/** The shop: left and right to look, Enter to buy what you can afford or ride what you own, Esc to leave. */
function shop(world: World, enter: boolean, back: boolean, left: boolean, right: boolean) {
  if (left) world.pick = (world.pick + BIKES.length - 1) % BIKES.length;
  if (right) world.pick = (world.pick + 1) % BIKES.length;
  if (left || right) world.sounds.push("tick");
  const leave = () => {
    world.phase = "select";
    world.pick = COURSES.length;
  };
  if (back) return leave();
  if (!enter) return;
  const bike = BIKES[world.pick];
  const save = world.save;
  if (world.pick > save.owned) {
    if (save.cash < bike.price) {
      say(world, "NOT ENOUGH CASH", 90);
      world.sounds.push("nope");
      return;
    }
    save.cash -= bike.price;
    save.owned = world.pick;
    world.sounds.push("buy");
  }
  save.bike = world.pick;
  leave();
}

function begin(world: World) {
  world.track = build(world.course, world.save.level);
  line(world);
  world.phase = "grid";
  world.t = 0;
  world.time = 0;
  world.result = null;
  const loud = world.riders.filter((r) => !r.cop);
  const who = loud[Math.floor(Math.random() * loud.length)];
  world.taunt = `${who.name}: "${who.line}"`;
  say(world, world.track.course.name, 170);
}

function settle(world: World, kind: Result["kind"]) {
  const save = world.save;
  const n = place(world);
  const scale = 1 + save.level * 0.6;
  const prize = kind === "placed" ? Math.round((PURSE[n - 1] * scale) / 10) * 10 : 0;
  const cost = kind === "busted" ? 1000 + 400 * save.level : kind === "wrecked" ? 1200 + 500 * save.level : 0;
  const qualified = kind === "placed" && n <= 3;
  save.cash = Math.max(0, save.cash + prize - cost);
  if (qualified) save.qualified[world.course] = true;
  const levelUp = qualified && save.qualified.every(Boolean);
  if (levelUp) {
    save.level++;
    save.qualified = COURSES.map(() => false);
  }
  const p = world.player;
  const standings: Standing[] = [
    ...world.riders.filter((r) => !r.cop).map((r) => ({ name: r.name, look: r.look, time: r.done, you: false, z: r.z })),
    { name: "YOU", look: bikeOf(world).look, time: p.done, you: true, z: p.z },
  ]
    .sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity) || b.z - a.z)
    .map(({ name, look, time, you }) => ({ name, look, time, you }));
  world.result = { kind, place: n, prize, cost, qualified, standings, levelUp };
  world.phase = "result";
  world.t = 0;
}

function ride(world: World, keys: Keys, hit: number, kick: number) {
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
  const turn = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  // The bike turns as far as it leans, and the lean takes a moment to come in and go out; in the air it holds its line.
  p.lean += (turn - p.lean) * 0.12;
  if (!p.air) {
    const steer = STEP * 2 * Math.min(sp, 1);
    p.x += p.lean * steer;
    p.x -= steer * sp * seg.curve * CENTRIFUGAL;
  }
  p.x += p.vx * STEP;
  p.vx *= 0.88;

  const top = MAX * bike.top;
  const rough = Math.abs(p.x) > 1 && !p.air;
  if (p.air) p.speed += DECEL * 0.3 * STEP;
  else if (keys.up) p.speed += ACCEL * bike.accel * (1 - 0.6 * (p.speed / top) ** 2) * STEP;
  else if (keys.down) p.speed += BRAKE * STEP;
  else p.speed += DECEL * STEP;
  if (rough && p.speed > MAX * track.course.rough) p.speed += -MAX * 0.8 * STEP;
  if (rough && p.speed > MAX * 0.2 && world.t % 4 === 0) world.shake = Math.max(world.shake, 2);
  p.speed = clamp(p.speed, 0, top);
  p.z += p.speed * STEP;
  fly(world);

  p.x = clamp(p.x, -4, 4);
  if (!p.air && (hitsProp(world, p.z, p.x) || carAt(world, p.z, p.x))) return crash(world);

  if ((hit || kick) && p.swing === 0) {
    p.swing = SWING;
    p.side = (hit || kick) as -1 | 1;
    p.move = kick ? "kick" : "hit";
    world.sounds.push("swish");
  }
  if (p.swing > 0 && --p.swing === STRIKE) playerStrike(world);
}

/** The bike's height: it follows the road until a crest falls away faster than the ground can pull it down. */
function fly(world: World) {
  const p = world.player;
  const ground = heightAt(world.track, p.z);
  if (!p.air) {
    const road = (ground - p.y) / STEP;
    if (road < p.vy - GRAVITY * STEP * 1.5 && p.speed > MAX * 0.45) {
      p.air = true;
      p.vy = Math.min(p.vy, LAUNCH) - GRAVITY * STEP;
      p.y += p.vy * STEP;
      return;
    }
    p.vy = road;
    p.y = ground;
    return;
  }
  p.vy -= GRAVITY * STEP;
  p.y += p.vy * STEP;
  if (p.y > ground) return;
  const hard = -p.vy > 2200;
  p.air = false;
  p.y = ground;
  p.vy = 0;
  world.shake = Math.max(world.shake, hard ? 8 : 4);
  world.sounds.push("land");
  if (hard && p.speed > MAX * 0.6) p.damage = Math.min(100, p.damage + 1);
}

function hitsProp(world: World, z: number, x: number) {
  const track = world.track;
  for (const s of [segmentAt(track, z), segmentAt(track, z + SEGMENT)])
    for (const prop of s.props) {
      if (!PROPS[prop.kind].solid) continue;
      if (Math.abs(x - prop.offset) < solidOf(prop.kind) / 2 + BIKE / 2) return true;
    }
  return false;
}

/** The car a bike at z and x is touching, its tail to its nose (a frame's closing speed head on is shorter, so nothing slips through). */
function carAt(world: World, z: number, x: number) {
  for (const car of world.cars) {
    const dz = car.z - z;
    if (dz > -140 && dz < 200 && Math.abs(car.x - x) < carHalf(car.kind) + BIKE / 2) return car;
  }
  return null;
}

function crash(world: World) {
  const p = world.player;
  const cop = world.riders.find((r) => r.cop && r.down === 0 && Math.abs(r.z - p.z) < 1500);
  p.crash = { phase: "fly", t: 0, z: p.z, x: p.x, v: p.speed * 0.8, h: 0, vh: 2200 + p.speed * 0.1, bv: p.speed * 0.5, busted: !!cop };
  p.damage = Math.min(100, p.damage + (5 + 10 * (p.speed / MAX)) * bikeOf(world).tough);
  p.speed = 0;
  p.swing = 0;
  p.vx = 0;
  p.lean = 0;
  p.air = false;
  p.weapon = "fist";
  world.shake = 14;
  world.sounds.push("crash");
}

function tumble(world: World) {
  const p = world.player;
  const c = p.crash!;
  c.t++;
  p.z += c.bv * STEP;
  p.y = heightAt(world.track, p.z);
  if (c.bv > MAX * 0.1 && c.t % 3 === 0) spark(world, p.z, p.x + (Math.random() - 0.5) * 0.1, 30, false);
  c.bv = Math.max(0, c.bv - MAX * 0.9 * STEP);
  if (c.phase === "fly") {
    c.z += c.v * STEP;
    c.v = Math.max(0, c.v - MAX * 1.2 * STEP);
    c.h += c.vh * STEP;
    c.vh -= 7000 * STEP;
    if (c.h < 0) {
      c.h = 0;
      if (Math.abs(c.vh) > 500) world.sounds.push("thud");
      c.vh = Math.abs(c.vh) > 500 ? -c.vh * 0.35 : 0;
    }
    if (c.busted && c.t === 30) {
      say(world, "BUSTED!", 200);
      world.sounds.push("siren");
    }
    if (c.v === 0 && c.bv === 0 && c.h === 0) {
      c.phase = "lie";
      c.t = 0;
    }
    return;
  }
  if (c.phase === "lie") {
    if (c.t < 40) return;
    if (c.busted) return settle(world, "busted");
    if (p.damage >= 100) return settle(world, "wrecked");
    c.phase = "run";
    return;
  }
  const run = 2600 * STEP;
  c.z += clamp(p.z - c.z, -run, run);
  c.x += clamp(p.x - c.x, -0.03, 0.03);
  if (Math.abs(p.z - c.z) < 1 && Math.abs(p.x - c.x) < 0.04) {
    // Off the tarmac, walk the bike back onto it first, so it never starts on a post or a tree.
    const road = clamp(p.x, -0.9, 0.9);
    if (p.x !== road) {
      p.x += clamp(road - p.x, -0.025, 0.025);
      c.x = p.x;
      return;
    }
    p.crash = null;
    p.stamina = 100;
  }
}

function playerStrike(world: World) {
  const p = world.player;
  const { reach, blow, shove } = BLOWS[p.move === "kick" ? "kick" : p.weapon];
  let target: Rider | null = null;
  for (const r of world.riders) {
    if (r.down > 0) continue;
    const dz = Math.abs(r.z - p.z);
    const dx = (r.x - p.x) * p.side;
    if (dz < 300 && dx > 0.02 && dx < reach && (!target || dz < Math.abs(target.z - p.z))) target = r;
  }
  if (!target) return;
  target.stamina -= blow + Math.random() * 5;
  target.vx += p.side * shove;
  target.hurt = 12;
  target.mean = Math.min(1, target.mean + 0.15);
  world.shake = p.move === "kick" ? 5 : 4;
  spark(world, target.z, (target.x + p.x) / 2, 300, p.weapon !== "fist" && p.move === "hit");
  world.sounds.push(p.move === "kick" ? "kick" : p.weapon === "fist" ? "punch" : p.weapon);
  if (target.stamina > 0) return;
  knockDown(world, target);
  if (target.weapon !== "fist" && p.weapon === "fist") {
    p.weapon = target.weapon;
    target.weapon = "fist";
    say(world, `YOU TOOK ${target.name}'S ${p.weapon.toUpperCase()}`);
  } else say(world, target.cop ? "YOU DROPPED THE LAW" : `${target.name} IS DOWN`);
}

function riderStrike(world: World, r: Rider) {
  const p = world.player;
  if (p.crash || p.air) return;
  const { reach, blow, shove } = BLOWS[r.move === "kick" ? "kick" : r.weapon];
  const dz = Math.abs(r.z - p.z);
  const dx = (p.x - r.x) * r.side;
  if (dz > 300 || dx < 0.02 || dx > reach) return;
  p.stamina -= blow * 0.75 + Math.random() * 4;
  p.vx += r.side * shove * 0.8;
  p.hurt = 12;
  world.shake = 7;
  spark(world, p.z, (p.x + r.x) / 2, 300, r.weapon !== "fist" && r.move === "hit");
  world.sounds.push(r.move === "kick" ? "kick" : r.weapon === "fist" ? "punch" : r.weapon, "hurt");
  if (p.stamina > 0) return;
  p.stamina = 0;
  say(world, `${r.name} KNOCKED YOU OFF`);
  crash(world);
}

function knockDown(world: World, r: Rider) {
  r.down = 170;
  r.tz = r.z;
  r.tx = r.x;
  r.tv = r.speed * 0.8;
  r.th = 0;
  r.tvh = 2200;
  r.bv = r.speed * 0.5;
  r.speed = 0;
  r.swing = 0;
  if (Math.abs(r.z - world.player.z) < 5000) world.sounds.push("crash");
}

function rivals(world: World, fight: boolean) {
  const p = world.player;
  const track = world.track;
  const racing = world.phase === "race";
  const cap = MAX * (1.04 + world.save.level * 0.04);
  // The mean ones nearest you ride with you to fight; never the whole pack at once.
  const brawlers = world.riders
    .filter((r) => r.down === 0 && r.done === null && r.mean > 0.35 && Math.abs(r.z - p.z) < 1800)
    .sort((a, b) => Math.abs(a.z - p.z) - Math.abs(b.z - p.z))
    .slice(0, BRAWLERS);
  for (const r of world.riders) {
    if (r.hurt > 0) r.hurt--;
    if (r.down > 0) {
      fallen(world, r);
      continue;
    }
    const gap = r.z - p.z;
    const close = fight && !p.crash && p.speed > MAX * 0.4 && brawlers.includes(r);
    let top = r.top * MAX;
    if (r.cop) {
      // The law closes on a rider who stops or falls; a clean one at full throttle stays ahead of it.
      if (gap < -5000) top = MAX * (0.96 + world.save.level * 0.04);
    } else if (gap > 6000) top *= 0.9;
    else if (gap < -6000) top = Math.min(cap, top * 1.12);
    // A rival holds your side only as fast as its bike can be pushed, so a faster ride gets away.
    if (close && Math.abs(gap) < 700) top = clamp(p.speed - gap * 0.6, 0, Math.min(cap, top * PUSH));
    if (r.done !== null) top = MAX * 0.4;
    if (Math.abs(r.x) > 1) top = Math.min(top, MAX * track.course.rough);

    if (--r.think <= 0) {
      r.think = 120 + Math.random() * 240;
      r.lane = Math.random() < 0.15 ? -0.2 - Math.random() * 0.5 : 0.15 + Math.random() * 0.7;
    }
    let lane = r.lane;
    if (close && Math.abs(gap) < 1800) lane = p.x + (r.x < p.x ? -0.28 : 0.28);
    for (const car of world.cars) {
      const ahead = car.z - r.z;
      if (ahead < -150 || ahead > 2600) continue;
      const half = carHalf(car.kind) + BIKE;
      if (Math.abs(car.x - lane) < half || Math.abs(car.x - r.x) < half) {
        lane = car.x + (r.x < car.x ? -half - 0.08 : half + 0.08);
        if (car.dir === 1 && ahead < 900) top = Math.min(top, car.speed);
      }
    }
    lane = clamp(lane, -0.92, 0.92);
    const move = clamp(lane - r.x, -STEP * 1.5, STEP * 1.5);
    r.x += move + r.vx * STEP;
    r.vx *= 0.9;
    r.lean += ((Math.abs(move) > STEP * 0.3 ? Math.sign(move) : 0) - r.lean) * 0.15;

    if (world.phase === "grid") top = 0;
    r.speed = r.speed > top ? Math.max(top, r.speed + DECEL * 1.5 * STEP) : Math.min(top, r.speed + ACCEL * r.accel * STEP);
    r.z += r.speed * STEP;
    if (racing && r.done === null && !r.cop && r.z >= track.finishZ) r.done = world.time;

    // Shoved into a car or a post, a rider goes down as you do.
    if (carAt(world, r.z, r.x) || hitsProp(world, r.z, r.x)) {
      if (Math.abs(r.z - p.z) < 3000 && fight) say(world, `${r.name} ATE IT`, 90);
      knockDown(world, r);
      continue;
    }
    swingAt(world, r, close, gap);
    // Shoulder to shoulder, the bikes bump apart.
    if (fight && !p.crash && !p.air && Math.abs(gap) < 160 && Math.abs(p.x - r.x) < BIKE * 1.4) {
      const s = p.x > r.x ? 1 : -1;
      p.vx = s * Math.max(Math.abs(p.vx), 0.5);
      r.vx = -s * Math.max(Math.abs(r.vx), 0.5);
    }
  }
}

/** A rider down: the bike slides on throwing sparks, the body flies and lands, and after a while it is back on and riding. */
function fallen(world: World, r: Rider) {
  const p = world.player;
  r.z += r.bv * STEP;
  if (r.bv > MAX * 0.1 && r.down % 3 === 0 && Math.abs(r.z - p.z) < 6000) spark(world, r.z, r.x, 30, false);
  r.bv = Math.max(0, r.bv - MAX * 0.9 * STEP);
  r.tz += r.tv * STEP;
  r.tv = Math.max(0, r.tv - MAX * 1.2 * STEP);
  r.th += r.tvh * STEP;
  r.tvh -= 7000 * STEP;
  if (r.th < 0) {
    r.th = 0;
    r.tvh = Math.abs(r.tvh) > 500 ? -r.tvh * 0.35 : 0;
  }
  if (--r.down > 0) return;
  r.stamina = r.full * 0.8;
  r.x = clamp(r.x, -0.9, 0.9);
  r.vx = 0;
  r.lane = 0.5;
}

/** A brawler alongside you winds up now and then, and the blow lands as it comes round. */
function swingAt(world: World, r: Rider, close: boolean, gap: number) {
  const p = world.player;
  if (r.cool > 0) r.cool--;
  if (r.swing > 0) {
    if (--r.swing === STRIKE && close) riderStrike(world, r);
    return;
  }
  if (!close || r.cool > 0) return;
  const dx = p.x - r.x;
  const kick = r.weapon === "fist" && Math.abs(dx) < BLOWS.kick.reach && Math.random() < 0.4;
  const reach = kick ? BLOWS.kick.reach : BLOWS[r.weapon].reach;
  if (Math.abs(gap) < 280 && Math.abs(dx) > 0.03 && Math.abs(dx) < reach && Math.random() < 0.03 * r.mean) {
    r.swing = SWING;
    r.side = dx > 0 ? 1 : -1;
    r.move = kick ? "kick" : "hit";
    r.cool = 50 + Math.floor(Math.random() * 60);
  }
}

function traffic(world: World) {
  const p = world.player;
  for (const car of world.cars) {
    let v = car.speed;
    // A car closing on you from behind slows rather than running you down.
    if (car.dir === 1) {
      const gap = p.z - car.z;
      if (gap > 0 && gap < 1200 && Math.abs(car.x - p.x) < carHalf(car.kind) + BIKE) v = Math.min(v, p.speed * 0.9);
    }
    car.z += car.dir * v * STEP;
    if (car.z < p.z - 3000 || car.z > p.z + 75000) respawn(world, car, 40000, 60000);
    if (car.dir === -1 && !car.honked && car.z > p.z && car.z - p.z < 3500 && Math.abs(car.x - p.x) < 0.5) {
      car.honked = true;
      if (world.phase === "race") world.sounds.push("horn");
    }
  }
}

/** The pose a rider or you are drawn in: lean in five steps, or the move of a swing, and which side it is on. */
export function pose(swing: number, move: Move, lean: number): { lean: number; move: Move | null } {
  if (swing > 2) return { lean: 0, move: move === "kick" ? "kick" : swing > STRIKE ? "wind" : "hit" };
  return { lean: Math.round(clamp(lean, -1, 1) * 2), move: null };
}

/** Where on the course a z lies, from the start line to the flag, 0 to 1. */
export function progress(track: Track, z: number) {
  return clamp((z - track.startZ) / (track.finishZ - track.startZ), 0, 1);
}

