// Where the user is on the Earth and where the sun is, near enough for day and night.
import { expect, test } from "bun:test";
import { homeOf, sunOver, wayTo } from "@/themes/earth/where";
import { standingOf } from "@/themes/earth/pose";

test("a time zone gives a place: its hours how far round, its continent how far up", () => {
  expect(homeOf("Europe/Berlin", 1)).toEqual({ longitude: 15, latitude: 47 });
  expect(homeOf("Asia/Kolkata", 5.5)).toEqual({ longitude: 82.5, latitude: 25 });
  expect(homeOf("Etc/UTC", 0)).toEqual({ longitude: 0, latitude: 30 });
});

test("the sun stands over Greenwich at noon, and over the far side at midnight", () => {
  expect(sunOver(new Date("2026-06-21T12:00:00Z")).longitude).toBeCloseTo(0);
  expect(sunOver(new Date("2026-06-21T00:00:00Z")).longitude).toBeCloseTo(180);
});

test("the sun is over the north in June and over the south in December", () => {
  expect(sunOver(new Date("2026-06-21T12:00:00Z")).latitude).toBeCloseTo(23.4, 0);
  expect(sunOver(new Date("2026-12-21T12:00:00Z")).latitude).toBeCloseTo(-23.4, 0);
});

test("with the sun straight over the place below you, the ground you see is lit", () => {
  const below = { longitude: 15, latitude: 20 };
  const pose = { wide: 1, dip: 0.1, below };
  const { sun, turned } = standingOf(pose, below);
  expect(sun.dot(wayTo(below).applyMatrix3(turned))).toBeCloseTo(1);
});
