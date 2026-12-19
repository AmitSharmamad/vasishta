// Throttle's rules, a frame at a time: the menus and the shop, the grid, riding, crests, crashes, blows, the law, traffic and the purse.
import { afterEach, expect, spyOn, test } from "bun:test";
import {
  BIKES,
  MAX,
  bikeOf,
  fresh,
  gearOf,
  newWorld,
  ordinal,
  place,
  pose,
  progress,
  racers,
  step,
  type Car,
  type Keys,
  type Rider,
  type World,
} from "@/components/os/apps/throttle/game";
import { COURSES, heightAt } from "@/components/os/apps/throttle/road";

afterEach(() => {
  spyOn(Math, "random").mockRestore();
});

function keys(held: Partial<Keys> = {}): Keys {
  return {
    left: false, right: false, up: false, down: false, hitL: false, hitR: false, kickL: false, kickR: false,
    enter: false, back: false, tapL: false, tapR: false, tapU: false, tapD: false, ...held,
  };
}

function run(world: World, frames: number, held: Partial<Keys> = {}) {
  for (let i = 0; i < frames; i++) step(world, keys(held));
}

/** A world past the grid with the race begun on the first course. */
function racing(): World {
  const world = newWorld(fresh());
  step(world, keys({ enter: true }));
  step(world, keys({ enter: true }));
  run(world, 180);
  return world;
}

/** A race with nobody else on the road, the player riding at the given share of top speed. */
function alone(share: number): World {
  const world = racing();
  world.riders = [];
  world.cars = [];
  world.player.speed = MAX * share;
  return world;
}

function rivalOf(world: World, at: Partial<Rider>): Rider {
  const rival = newWorld(fresh()).riders[0];
  Object.assign(rival, { z: world.player.z, x: world.player.x + 0.3, speed: world.player.speed, cool: 999, think: 999, lane: world.player.x + 0.3 }, at);
  world.riders.push(rival);
  return rival;
}

function car(world: World, at: Partial<Car>): Car {
  const made: Car = { z: world.player.z + 60, x: world.player.x, speed: 0, dir: 1, kind: 0, color: 0, honked: false, ...at };
  world.cars.push(made);
  return made;
}

test("a fresh season starts with no cash, the first bike and no course qualified", () => {
  expect(fresh()).toEqual({ level: 0, cash: 0, bike: 0, owned: 0, qualified: COURSES.map(() => false) });
});

test("a new world sits on the title with the pack and the law on the grid", () => {
  const world = newWorld(fresh());
  expect(world.phase).toBe("title");
  expect(world.riders).toHaveLength(10);
  expect(world.riders.filter((rider) => rider.cop)).toHaveLength(1);
  expect(world.cars).toHaveLength(COURSES[0].traffic);
  expect(world.player.z).toBeLessThan(world.track.startZ);
  expect(racers(world)).toBe(10);
  expect(bikeOf(world)).toBe(BIKES[0]);
});

test("places read as ordinals", () => {
  expect([1, 2, 3, 4, 11].map(ordinal)).toEqual(["1ST", "2ND", "3RD", "4TH", "11TH"]);
});

test("the title rides the pack round behind its words", () => {
  const world = newWorld(fresh());
  const from = world.player.z;
  run(world, 30);
  expect(world.player.z).toBeGreaterThan(from);
  expect(world.phase).toBe("title");
});

test("the title moves on to the next course once its run nears the flag", () => {
  const world = newWorld(fresh());
  world.player.z = world.track.finishZ - 20001;
  step(world, keys());
  expect(world.course).toBe(1);
  expect(world.track.course.name).toBe(COURSES[1].name);
});

test("Enter on the title opens the menu, where the arrows wrap round the courses and the shop", () => {
  const world = newWorld(fresh());
  step(world, keys({ enter: true }));
  expect(world.phase).toBe("select");
  expect(world.pick).toBe(0);
  step(world, keys({ tapU: true }));
  expect(world.pick).toBe(COURSES.length);
  step(world, keys({ tapD: true }));
  expect(world.pick).toBe(0);
  expect(world.sounds).toEqual(["tick", "tick"]);
});

test("in the shop a bike you cannot afford is refused", () => {
  const world = newWorld(fresh());
  step(world, keys({ enter: true }));
  step(world, keys({ tapU: true }));
  step(world, keys({ enter: true }));
  expect(world.phase).toBe("shop");
  step(world, keys({ tapR: true }));
  step(world, keys({ enter: true }));
  expect(world.message?.text).toBe("NOT ENOUGH CASH");
  expect(world.sounds).toContain("nope");
  expect(world.phase).toBe("shop");
});

test("a bike you can afford is bought and ridden, and Esc leaves the shop", () => {
  const world = newWorld({ ...fresh(), cash: 5000 });
  Object.assign(world, { phase: "shop", pick: 0 });
  step(world, keys({ tapL: true }));
  expect(world.pick).toBe(BIKES.length - 1);
  step(world, keys({ tapR: true }));
  step(world, keys({ tapR: true }));
  step(world, keys({ enter: true }));
  expect(world.save).toMatchObject({ cash: 1000, owned: 1, bike: 1 });
  expect(world.sounds).toContain("buy");
  expect(world.phase).toBe("select");
  expect(world.pick).toBe(COURSES.length);
  Object.assign(world, { phase: "shop", pick: 0 });
  step(world, keys({ enter: true }));
  expect(world.save.bike).toBe(0);
  Object.assign(world, { phase: "shop" });
  step(world, keys({ back: true }));
  expect(world.phase).toBe("select");
});

test("a course picked lines the pack up on the grid with a taunt, and the count gives way to the race", () => {
  const world = newWorld(fresh());
  step(world, keys({ enter: true }));
  step(world, keys({ tapD: true }));
  step(world, keys({ enter: true }));
  expect(world.phase).toBe("grid");
  expect(world.course).toBe(1);
  expect(world.message?.text).toBe(COURSES[1].name);
  expect(world.taunt).toMatch(/^[A-Z]+: ".+"$/);
  run(world, 180);
  expect(world.sounds.filter((sound) => sound === "beep")).toHaveLength(3);
  expect(world.sounds).toContain("go");
  expect(world.phase).toBe("race");
  expect(world.taunt).toBeNull();
});

test("the throttle speeds the bike up through the gears and the brake slows it", () => {
  const world = alone(0);
  expect(gearOf(world)).toEqual({ gear: 1, rev: 0.3 });
  run(world, 120, { up: true });
  expect(world.player.speed).toBeGreaterThan(MAX * 0.4);
  expect(gearOf(world).gear).toBeGreaterThan(2);
  expect(world.time).toBeGreaterThan(1.9);
  const fast = world.player.speed;
  run(world, 20, { down: true });
  expect(world.player.speed).toBeLessThan(fast);
});

test("steering leans the bike and carries it across the road", () => {
  const world = alone(0.6);
  const from = world.player.x;
  run(world, 30, { left: true });
  expect(world.player.lean).toBeLessThan(-0.9);
  expect(world.player.x).toBeLessThan(from);
});

test("off the tarmac the ground shakes the bike and slows it", () => {
  const world = alone(0.9);
  world.player.x = 1.5;
  world.t = 3;
  step(world, keys({ up: true }));
  expect(world.shake).toBeGreaterThan(0);
  expect(world.player.speed).toBeLessThan(MAX * 0.9);
});

test("a bike thrown up off a crest flies, then lands hard enough to shake", () => {
  const world = alone(0.8);
  const p = world.player;
  p.y = heightAt(world.track, p.z);
  p.vy = 4000;
  step(world, keys({ up: true }));
  expect(p.air).toBe(true);
  for (let i = 0; i < 120 && p.air; i++) step(world, keys());
  expect(p.air).toBe(false);
  expect(world.sounds).toContain("land");
  expect(world.shake).toBeGreaterThan(0);
});

test("riding into a car crashes the bike, and the rider runs back and rides on", () => {
  const world = alone(0.8);
  car(world, {});
  step(world, keys());
  const p = world.player;
  expect(p.crash?.phase).toBe("fly");
  expect(p.speed).toBe(0);
  expect(p.damage).toBeGreaterThan(5);
  expect(world.sounds).toContain("crash");
  world.cars = [];
  for (let i = 0; i < 600 && p.crash; i++) step(world, keys());
  expect(p.crash).toBeNull();
  expect(p.stamina).toBe(100);
});

test("a crash beside the law is a bust that costs a fine", () => {
  const world = alone(0.8);
  world.save.cash = 5000;
  const law = newWorld(fresh()).riders.find((rider) => rider.cop);
  if (!law) throw new Error("no law on the grid");
  Object.assign(law, { z: world.player.z - 500, x: -0.5, speed: 0 });
  world.riders.push(law);
  car(world, {});
  step(world, keys());
  expect(world.player.crash?.busted).toBe(true);
  world.cars = [];
  for (let i = 0; i < 600 && world.phase === "race"; i++) step(world, keys());
  expect(world.message?.text).toBe("BUSTED!");
  expect(world.phase).toBe("result");
  expect(world.result).toMatchObject({ kind: "busted", cost: 1000, prize: 0 });
  expect(world.save.cash).toBe(4000);
});

test("a crash that wrecks the bike ends the race with the repair bill", () => {
  const world = alone(0.8);
  world.player.damage = 99;
  car(world, {});
  step(world, keys());
  world.cars = [];
  for (let i = 0; i < 600 && world.phase === "race"; i++) step(world, keys());
  expect(world.result).toMatchObject({ kind: "wrecked", cost: 1200 });
});

test("crossing the line in front wins the purse and qualifies the course", () => {
  const world = alone(0.8);
  world.player.z = world.track.finishZ - 1;
  step(world, keys({ up: true }));
  expect(world.phase).toBe("finish");
  expect(world.message?.text).toBe("1ST PLACE");
  expect(world.sounds).toContain("finish");
  run(world, 151);
  expect(world.phase).toBe("result");
  expect(world.result).toMatchObject({ kind: "placed", place: 1, prize: 1500, qualified: true, levelUp: false });
  expect(world.result?.standings).toEqual([{ name: "YOU", look: 0, time: world.player.done, you: true }]);
  expect(world.save.qualified[0]).toBe(true);
  step(world, keys({ enter: true }));
  expect(world.phase).toBe("select");
});

test("qualifying on the last course left raises the level and starts the season again", () => {
  const world = alone(0.8);
  world.save.qualified = COURSES.map((_, course) => course !== 0);
  world.player.z = world.track.finishZ - 1;
  run(world, 152);
  expect(world.result?.levelUp).toBe(true);
  expect(world.save.level).toBe(1);
  expect(world.save.qualified.every((done) => !done)).toBe(true);
});

test("your place counts everyone ahead on the road, or over the line before you", () => {
  const world = alone(0.5);
  rivalOf(world, { z: world.player.z + 1000 });
  rivalOf(world, { z: world.player.z - 1000 });
  rivalOf(world, { z: world.player.z - 1000, done: 50 });
  expect(place(world)).toBe(3);
  world.player.done = 60;
  expect(place(world)).toBe(2);
});

test("a punch lands on a rival beside you as the swing comes round", () => {
  const world = alone(0.6);
  const rival = rivalOf(world, {});
  step(world, keys({ hitR: true, up: true }));
  expect(world.player.swing).toBe(15);
  expect(world.sounds).toContain("swish");
  run(world, 7, { up: true });
  expect(rival.hurt).toBeGreaterThan(0);
  expect(rival.stamina).toBeLessThan(rival.full);
  expect(world.sounds).toContain("punch");
});

test("a rival knocked down drops a club, which you take", () => {
  const world = alone(0.6);
  const rival = rivalOf(world, { stamina: 1, weapon: "club" });
  step(world, keys({ hitR: true, up: true }));
  run(world, 7, { up: true });
  expect(rival.down).toBeGreaterThan(0);
  expect(world.player.weapon).toBe("club");
  expect(world.message?.text).toBe(`YOU TOOK ${rival.name}'S CLUB`);
  run(world, 180, { up: true });
  expect(rival.down).toBe(0);
});

test("a kick shoves a rival hard, and dropping the law is said so", () => {
  const world = alone(0.6);
  const law = rivalOf(world, { cop: true, name: "THE LAW", weapon: "fist", stamina: 1, x: world.player.x - 0.3, lane: world.player.x - 0.3 });
  step(world, keys({ kickL: true, up: true }));
  run(world, 7, { up: true });
  expect(world.player.move).toBe("kick");
  expect(world.sounds).toContain("kick");
  expect(law.down).toBeGreaterThan(0);
  expect(world.message?.text).toBe("YOU DROPPED THE LAW");
});

test("a mean rival alongside swings back, and enough blows knock you off", () => {
  spyOn(Math, "random").mockReturnValue(0);
  const world = alone(0.6);
  world.player.stamina = 1;
  const rival = rivalOf(world, { cool: 0, mean: 1, weapon: "fist", x: world.player.x + 0.2, lane: world.player.x + 0.2 });
  for (let i = 0; i < 20 && !world.player.crash; i++) step(world, keys({ up: true }));
  expect(rival.move).toBe("kick");
  expect(world.player.crash).not.toBeNull();
  expect(world.message?.text).toBe(`${rival.name} KNOCKED YOU OFF`);
});

test("a rival shoved into a car goes down", () => {
  const world = alone(0.6);
  const rival = rivalOf(world, { z: world.player.z + 2000, x: 0.5, lane: 0.5 });
  car(world, { z: rival.z + 100, x: 0.5, speed: 0 });
  step(world, keys({ up: true }));
  expect(rival.down).toBeGreaterThan(0);
  expect(world.message?.text).toBe(`${rival.name} ATE IT`);
});

test("rivals far behind ride harder and the law closes on a rider who stops", () => {
  const world = alone(0);
  const behind = rivalOf(world, { z: world.player.z - 60000, x: 0.5, lane: 0.5 });
  behind.speed = MAX * behind.top;
  const law = rivalOf(world, { cop: true, z: world.player.z - 60000, x: -0.5, lane: -0.5, top: 0.9, speed: MAX * 0.9 });
  run(world, 30);
  expect(behind.speed).toBeGreaterThan(MAX * behind.top);
  expect(law.speed).toBeGreaterThan(MAX * 0.94);
});

test("an oncoming car honks once as it nears you", () => {
  const world = alone(0.5);
  const oncoming = car(world, { z: world.player.z + 3000, dir: -1, speed: MAX * 0.3 });
  step(world, keys());
  expect(oncoming.honked).toBe(true);
  expect(world.sounds).toContain("horn");
});

test("a car closing on you from behind slows to your pace", () => {
  const world = alone(0.2);
  const behind = car(world, { z: world.player.z - 500, speed: MAX });
  const from = behind.z;
  step(world, keys());
  expect(behind.z - from).toBeLessThan(MAX / 60);
});

test("a rider is drawn leaning in five steps, or winding up, striking or kicking", () => {
  expect(pose(0, "hit", 0.6)).toEqual({ lean: 1, move: null });
  expect(pose(0, "hit", -3)).toEqual({ lean: -2, move: null });
  expect(pose(12, "hit", 0)).toEqual({ lean: 0, move: "wind" });
  expect(pose(5, "hit", 0)).toEqual({ lean: 0, move: "hit" });
  expect(pose(5, "kick", 0)).toEqual({ lean: 0, move: "kick" });
});

test("progress runs from nothing at the start line to all at the flag", () => {
  const track = newWorld(fresh()).track;
  expect(progress(track, 0)).toBe(0);
  expect(progress(track, (track.startZ + track.finishZ) / 2)).toBeCloseTo(0.5);
  expect(progress(track, track.finishZ * 2)).toBe(1);
});
