// Throttle's drawing: the menus, the shop and the results, the road and all on it, the dashboard, the strip along the top and the pause.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { H, W, draw } from "@/components/os/apps/throttle/draw";
import { BIKES, MAX, fresh, newWorld, step, type Keys, type Rider, type World } from "@/components/os/apps/throttle/game";
import { COURSES } from "@/components/os/apps/throttle/road";
import { bake, type Art } from "@/components/os/apps/throttle/sprites";
import { standInCanvas, type Call, type Canvases } from "../../../../stand-ins/canvas";

let canvases: Canvases;
let screen: CanvasRenderingContext2D;
let art: Art;

beforeEach(() => {
  canvases = standInCanvas();
  art = bake();
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  screen = canvas.getContext("2d")!;
});

afterEach(() => {
  canvases.restore();
});

function keys(held: Partial<Keys> = {}): Keys {
  return {
    left: false, right: false, up: false, down: false, hitL: false, hitR: false, kickL: false, kickR: false,
    enter: false, back: false, tapL: false, tapR: false, tapU: false, tapD: false, ...held,
  };
}

function painted(world: World, focused = true): Call[] {
  canvases.calls.length = 0;
  draw(screen, world, art, focused);
  return canvases.calls;
}

function rects(calls: Call[]) {
  return calls.filter((call) => call.name === "fillRect").map((call) => call.args);
}

function racing(): World {
  const world = newWorld(fresh());
  step(world, keys({ enter: true }));
  step(world, keys({ enter: true }));
  for (let i = 0; i < 200; i++) step(world, keys({ up: true }));
  return world;
}

const PAUSE = [0, H / 2 - 24, W, 40];

test("the title dims the road under its words and shows the dashboard", () => {
  const world = newWorld(fresh());
  const calls = painted(world);
  expect(calls.find((call) => call.name === "fillRect" && call.fill === "rgba(6,6,12,0.45)")?.args).toEqual([0, 0, W, H]);
  expect(rects(calls)).not.toContainEqual(PAUSE);
});

test("without the focus every screen is overlaid with the pause", () => {
  const world = newWorld(fresh());
  expect(rects(painted(world, false))).toContainEqual(PAUSE);
  const race = racing();
  expect(rects(painted(race, false))).toContainEqual(PAUSE);
  expect(rects(painted(race, true))).not.toContainEqual(PAUSE);
});

test("the menu lights the row the arrows are on", () => {
  const world = newWorld(fresh());
  Object.assign(world, { phase: "select", pick: 2 });
  world.save.qualified[1] = true;
  const calls = painted(world);
  expect(calls.find((call) => call.fill === "rgba(255,210,63,0.18)")?.args).toEqual([24, 66 + 2 * 22 - 15, W - 48, 20]);
});

test("the shop frames the bike being looked at in gold, and says when cash is short", () => {
  const world = newWorld({ ...fresh(), cash: 5000 });
  Object.assign(world, { phase: "shop", pick: 2, message: { text: "NOT ENOUGH CASH", t: 10 } });
  const calls = painted(world);
  expect(calls.filter((call) => call.fill === "#ffd23f" && call.name === "fillRect").map((call) => call.args[0])).toContain(6 + 2 * 78);
  const plain = calls.filter((call) => call.name === "fillRect" && call.fill === "rgba(255,255,255,0.05)" && call.args[1] === 54);
  expect(plain).toHaveLength(BIKES.length - 1);
  world.pick = 1;
  painted(world);
  world.pick = 0;
  painted(world);
});

test("the results list every racer with a square in their helmet colour", () => {
  const world = newWorld(fresh());
  const standings = [
    { name: "VEX", look: 1, time: 100, you: false },
    { name: "YOU", look: 0, time: null, you: true },
  ];
  for (const kind of ["placed", "busted", "wrecked"] as const) {
    world.phase = "result";
    world.result = { kind, place: 2, prize: 1000, cost: 1000, qualified: kind === "placed", standings, levelUp: false };
    const squares = rects(painted(world)).filter((args) => args[0] === 78 && args[2] === 5);
    expect(squares).toHaveLength(2);
  }
  world.result = { kind: "placed", place: 1, prize: 1500, cost: 0, qualified: true, standings, levelUp: true };
  world.t = 30;
  painted(world);
});

test("in the race the strip along the top marks you in gold at your progress", () => {
  const world = racing();
  world.player.z = world.track.startZ;
  const marker = painted(world).find((call) => call.name === "fillRect" && call.fill === "#ffd23f" && call.args[3] === 8);
  expect(marker?.args).toEqual([7, 3, 3, 8]);
});

test("a riders' stamina bar runs out from green through yellow to red", () => {
  const world = racing();
  world.riders = [];
  world.player.stamina = 40;
  expect(painted(world).filter((call) => call.fill === "#f2c418" && call.args[1] === 210)).toHaveLength(5);
  world.player.stamina = 10;
  expect(painted(world).filter((call) => call.fill === "#ff4a3a" && call.args[1] === 210)).toHaveLength(2);
});

test("riders coming up behind show small in the mirror", () => {
  const world = racing();
  const behind: Rider = { ...world.riders[0], z: world.player.z - 1000, down: 0 };
  const law: Rider = { ...world.riders[9], z: world.player.z - 3000, down: 0 };
  world.riders = [behind, law];
  const scaled = painted(world).filter((call) => call.name === "drawImage" && call.args.length === 5);
  expect(scaled).toHaveLength(2);
});

test("the grid counts down three, two, one with the taunt, and the race says go", () => {
  const world = newWorld(fresh());
  step(world, keys({ enter: true }));
  step(world, keys({ enter: true }));
  for (const t of [10, 70, 130]) {
    world.t = t;
    expect(painted(world).length).toBeGreaterThan(100);
  }
  world.phase = "race";
  world.t = 10;
  painted(world);
});

test("a busy road draws cars, fallen riders, a crash in each phase, sparks, a hurt rider and a shaking screen", () => {
  const world = racing();
  const [standing, fallen, still, hurt] = world.riders;
  Object.assign(standing, { z: world.player.z + 800, swing: 12, move: "hit", hurt: 10 });
  Object.assign(fallen, { z: world.player.z + 1500, down: 100, bv: MAX, tz: world.player.z + 1600, tv: 100, th: 50 });
  Object.assign(still, { z: world.player.z + 2500, down: 60, bv: 0, tz: world.player.z + 2600, tv: 0, th: 0 });
  Object.assign(hurt, { z: world.player.z + 3000 });
  world.cars = [{ z: world.player.z + 2000, x: 0.5, speed: 0, dir: -1, kind: 3, color: 1, honked: false }];
  world.sparks = [{ z: world.player.z + 900, x: 0.2, h: 300, t: 10, big: true }, { z: world.player.z + 950, x: 0.1, h: 30, t: 6, big: false }];
  world.shake = 6;
  Object.assign(world.player, { hurt: 10, air: true, y: world.player.y + 400 });
  const drawn = painted(world);
  expect(drawn.some((call) => call.name === "translate")).toBe(true);
  for (const phase of ["fly", "lie", "run"] as const) {
    world.player.crash = { phase, t: 7, z: world.player.z + 400, x: 0.3, v: 0, h: 20, vh: 0, bv: phase === "fly" ? MAX : 0, busted: false };
    expect(painted(world).filter((call) => call.name === "drawImage").length).toBeGreaterThan(5);
  }
});

test("every course's road draws from the grid to the flag", () => {
  COURSES.forEach((_, course) => {
    const world = newWorld(fresh());
    Object.assign(world, { phase: "select", pick: course });
    step(world, keys({ enter: true }));
    world.phase = "race";
    for (const z of [world.track.startZ, (world.track.startZ + world.track.finishZ) / 2, world.track.finishZ - 1000]) {
      world.player.z = z;
      expect(rects(painted(world)).length).toBeGreaterThan(100);
    }
  });
});
