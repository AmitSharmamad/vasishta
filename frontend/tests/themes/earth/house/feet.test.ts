// Walking in the house: from anywhere to anywhere, never through the furniture, never stuck.
import { expect, test } from "bun:test";
import { free, nearest } from "@/themes/earth/house/feet";
import { youIn } from "@/themes/earth/house/you";

/** Numbers between 0 and 1 that are the same on every run. */
function chances(seed: number) {
  let now = seed;
  return () => (now = (now * 16807) % 2147483647) / 2147483647;
}
const LONGEST_WALK = 40;
const FRAME = 1 / 30;

/** Walks as the page does, a frame at a time; where one ends up, and whether one was ever in the furniture. */
function walk(from: { x: number; z: number }, to: { x: number; z: number }) {
  const you = youIn();
  Object.assign(you.at, from);
  you.walkTo(to);
  let inside = false;
  for (let went = 0; went < LONGEST_WALK && you.step(FRAME, false); went += FRAME) inside ||= !free(you.at);
  return { at: { x: you.at.x, z: you.at.z }, inside };
}

test("from any place one comes to any other, round the furniture and through the door", () => {
  const chance = chances(7);
  const any = () => ({ x: -9 + chance() * 18, z: -5.5 + chance() * 11 });
  const lost: unknown[] = [];
  for (let n = 0; n < 400; n += 1) {
    const [from, wanted] = [nearest(any()), any()];
    const to = nearest(wanted);
    const { at, inside } = walk(from, wanted);
    if (inside || Math.hypot(at.x - to.x, at.z - to.z) > 0.1) lost.push({ from, to, at, inside });
  }
  expect(lost).toEqual([]);
});

test("a place in the hall is reached as itself, not taken for one in the study", () => {
  expect(nearest({ x: -1, z: -1 }).x).toBeCloseTo(-1, 1);
});

test("the doorway lets one through, by the keys and by a press on the floor, at any screen's pace", () => {
  const [STUDY, HALL] = [{ x: 5, z: -0.85 }, { x: 1, z: -0.85 }];
  for (const frame of [1 / 30, 1 / 60, 1 / 120]) {
    const you = youIn();
    // Looking west, at the hall.
    Object.assign(you.at, STUDY, { turn: Math.PI / 2 });
    you.turnBy(Math.PI / 2 - youIn().at.turn, 0);
    you.push("ahead", true);
    for (let went = 0; went < 4; went += frame) you.step(frame, false);
    expect(you.at.x).toBeLessThan(HALL.x);
    you.release();
    you.walkTo(STUDY);
    for (let went = 0; went < LONGEST_WALK && you.step(frame, false); went += frame);
    expect(you.at.x).toBeCloseTo(STUDY.x, 1);
  }
});

test("a place in the wall or on the table is taken for the nearest free one", () => {
  expect(free({ x: -6, z: 1.3 })).toBe(false);
  expect(free(nearest({ x: -6, z: 1.3 }))).toBe(true);
  expect(free(nearest({ x: 40, z: 40 }))).toBe(true);
});
