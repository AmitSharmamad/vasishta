// Throttle's courses: a track built from a course and a level, the road's height and bends along it, and what is solid beside it.
import { expect, test } from "bun:test";
import { COURSES, GRID, ROAD, SEGMENT, build, heightAt, lengthOf, seeded, segmentAt, solidOf, span } from "@/components/os/apps/throttle/road";

test("a race grows longer each level", () => {
  expect(lengthOf(0)).toBe(5400);
  expect(lengthOf(2)).toBe(7200);
});

test("a track runs from the grid through the race to a tail past the flag", () => {
  const track = build(0, 0);
  expect(track.course.name).toBe("SUNSET COAST");
  expect(track.segments).toHaveLength(GRID + 5400 + 300);
  expect(track.startZ).toBe(GRID * SEGMENT);
  expect(track.finishZ).toBe((GRID + 5400) * SEGMENT);
  expect(track.segments[GRID].props).toContainEqual({ kind: "arch", offset: 0, look: 0 });
  expect(track.segments[GRID + 5400].props).toContainEqual({ kind: "arch", offset: 0, look: 1 });
});

test("the grid and the run up from it are flat and straight", () => {
  const track = build(1, 0);
  for (const segment of track.segments.slice(0, GRID + 40)) {
    expect(segment.curve).toBe(0);
    expect(segment.y2).toBe(0);
  }
});

test("the same course and level always build the same road", () => {
  const first = build(2, 1);
  const again = build(2, 1);
  expect(again.segments.map((segment) => segment.curve)).toEqual(first.segments.map((segment) => segment.curve));
  expect(build(2, 0).segments.length).toBeLessThan(first.segments.length);
});

test("every course builds, its hills three in ten at most, steeper only where they ease in and out", () => {
  COURSES.forEach((_, course) => {
    const track = build(course, 0);
    for (const segment of track.segments) expect(Math.abs(segment.y2 - segment.y1)).toBeLessThanOrEqual((0.3 * SEGMENT * Math.PI) / 2);
  });
});

test("a warning sign points the way the road bends thirty segments on", () => {
  const track = build(0, 0);
  track.segments.forEach((segment, index) => {
    for (const prop of segment.props) {
      if (prop.kind !== "sign") continue;
      const ahead = track.segments[Math.min(track.segments.length - 1, index + 30)].curve;
      expect(prop.look).toBe(ahead > 0 ? 1 : 0);
    }
  });
});

test("the segment under a z is found, and a z off either end gives the end", () => {
  const track = build(0, 0);
  expect(segmentAt(track, 450).index).toBe(2);
  expect(segmentAt(track, -100).index).toBe(0);
  expect(segmentAt(track, 1e12).index).toBe(track.segments.length - 1);
});

test("the road's height runs straight between a segment's two ends", () => {
  const track = build(0, 0);
  const segment = track.segments.find((s) => s.y1 !== s.y2);
  if (!segment) throw new Error("a flat course");
  expect(heightAt(track, segment.z)).toBe(segment.y1);
  expect(heightAt(track, segment.z + SEGMENT / 2)).toBeCloseTo((segment.y1 + segment.y2) / 2);
});

test("a seeded roll repeats its numbers and keeps them between zero and one", () => {
  const one = seeded(42);
  const two = seeded(42);
  const rolls = [one(), one(), one()];
  expect([two(), two(), two()]).toEqual(rolls);
  for (const roll of rolls) {
    expect(roll).toBeGreaterThanOrEqual(0);
    expect(roll).toBeLessThan(1);
  }
});

test("art pixels stand across the road in half-widths, and a bush is no obstacle", () => {
  expect(ROAD).toBe(1000);
  expect(span(16)).toBeCloseTo(0.1);
  expect(solidOf("rock")).toBeCloseTo(span(36));
  expect(solidOf("bush")).toBe(0);
});
