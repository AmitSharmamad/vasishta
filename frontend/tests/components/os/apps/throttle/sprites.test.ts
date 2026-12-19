// Throttle's art: riders at every lean and blow, bodies, wrecks, cars, props and backdrops, each baked once and kept.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { BACK_H, BACK_W, CAR_SIZES, COP, LOOKS, PROPS, RIDER_H, RIDER_W, bake, type Backdrop, type PropKind } from "@/components/os/apps/throttle/sprites";
import { standInCanvas, type Canvases } from "../../../../stand-ins/canvas";

let canvases: Canvases;

beforeEach(() => {
  canvases = standInCanvas();
});

afterEach(() => {
  canvases.restore();
});

test("a rider is baked at every lean and every blow, for every look and the law", () => {
  const art = bake();
  for (const look of [0, 5, COP])
    for (const lean of [-2, -1, 0, 1, 2]) {
      const image = art.rider(look, lean, null, 1, "fist");
      expect([image.width, image.height]).toEqual([RIDER_W, RIDER_H]);
    }
  for (const move of ["wind", "hit", "kick"] as const)
    for (const weapon of ["fist", "club", "chain"] as const) expect(art.rider(1, 0, move, -1, weapon).width).toBe(RIDER_W);
  expect(art.rider(COP, 0, null, 1, "club", 2).width).toBe(RIDER_W);
  expect(LOOKS.length).toBeGreaterThan(COP);
});

test("a blow to the right is the blow to the left mirrored", () => {
  const art = bake();
  art.rider(2, 0, "hit", 1, "club");
  expect(canvases.named("scale").at(-1)?.args).toEqual([-1, 1]);
});

test("the same sprite asked twice is the same canvas", () => {
  const art = bake();
  expect(art.rider(0, 1, null, 1, "fist")).toBe(art.rider(0, 1, null, 1, "fist"));
  expect(art.body(0, 3)).toBe(art.body(0, 11));
  expect(art.wreck(0, 2)).toBe(art.wreck(0, 10));
  expect(art.runner(0, 0)).toBe(art.runner(0, 2));
  const image = art.car(0, 0, true);
  expect(art.white(image)).toBe(art.white(image));
});

test("bodies, a body lying, a runner and a wreck are baked for a look", () => {
  const art = bake();
  for (const frame of [0, 1, 2, 3]) {
    expect(art.body(3, frame).width).toBeGreaterThan(0);
    expect(art.wreck(3, frame).width).toBeGreaterThan(0);
  }
  expect(art.lying(3).width).toBeGreaterThan(0);
  expect(art.runner(3, 1).height).toBeGreaterThan(0);
});

test("every car shape is baked from behind and from the front at its size", () => {
  const art = bake();
  CAR_SIZES.forEach((size, kind) => {
    for (const front of [false, true]) {
      const image = art.car(kind, kind + 1, front);
      expect([image.width, image.height]).toEqual([size.w, size.h]);
    }
  });
});

test("every prop by the road is baked in each of its looks at its size", () => {
  const art = bake();
  for (const kind of Object.keys(PROPS) as PropKind[])
    for (const look of [0, 1, 2, 3, 4]) {
      const image = art.prop(kind, look);
      expect([image.width, image.height]).toEqual([PROPS[kind].w, PROPS[kind].h]);
    }
});

test("every backdrop and the cloud are baked", () => {
  const art = bake();
  for (const kind of ["coast", "forest", "desert", "city", "farm"] as Backdrop[]) {
    const image = art.backdrop(kind);
    expect([image.width, image.height]).toEqual([BACK_W, BACK_H]);
  }
  expect(art.cloud.width).toBeGreaterThan(0);
});
