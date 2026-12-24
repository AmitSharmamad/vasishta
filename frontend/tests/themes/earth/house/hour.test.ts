// The light of an hour in the house: where the user's own sun stands, and what shines.
import { expect, test } from "bun:test";
import { hourOf, sunAt } from "@/themes/earth/house/hour";

const DEGREES = Math.PI / 180;
const BERLIN = { longitude: 15, latitude: 47 };
const SYDNEY = { longitude: 150, latitude: -27 };
const at = (time: string) => new Date(`2026-12-24T${time}:00Z`);

test("the sun rises on the study's side, stands before the garden at noon, and is low in winter", () => {
  const [morning, noon, evening] = ["08:00", "11:00", "14:00"].map((time) => sunAt(BERLIN, at(time)));
  expect(morning!.round).toBeGreaterThan(20 * DEGREES);
  expect(Math.abs(noon!.round)).toBeLessThan(5 * DEGREES);
  expect(evening!.round).toBeLessThan(-20 * DEGREES);
  expect(noon!.up / DEGREES).toBeCloseTo(90 - 47 - 23.4, 0);
});

test("south of the equator the garden looks north, so the noon sun still stands before it", () => {
  const noon = sunAt(SYDNEY, at("02:00"));
  expect(noon.up).toBeGreaterThan(80 * DEGREES);
  expect(Math.cos(noon.round)).toBeGreaterThan(0.5);
});

test("by day there is sky and sun and no lamp; by night only the lamps", () => {
  expect(hourOf({ up: 40 * DEGREES, round: 0 })).toMatchObject({ evening: 0, sky: 1, sun: 1, lamps: 0 });
  expect(hourOf({ up: -30 * DEGREES, round: 0 })).toEqual({ evening: 1, sky: 0, sun: 0, sides: [0, 0, 0], lamps: 1 });
});

test("what the sun throws back comes from the side it stands on, and from none behind the house", () => {
  const sidesAt = (round: number) => hourOf({ up: 40 * DEGREES, round: round * DEGREES }).sides;
  const [east, south, west] = [sidesAt(70), sidesAt(4), sidesAt(-64)];
  expect(east.indexOf(Math.max(...east))).toBe(0);
  expect(south.indexOf(Math.max(...south))).toBe(1);
  expect(west.indexOf(Math.max(...west))).toBe(2);
  expect(sidesAt(180)).toEqual([0, 0, 0]);
});
