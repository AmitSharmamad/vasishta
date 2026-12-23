// A curve between two points of the picture, in pixels, bent toward the top.
import type { Point } from "./view";

/** From one point to another, each end leaving toward its own handle. */
export type Curve = { from: Point; leaving: Point; arriving: Point; to: Point };

/** The curve between two points, bent up by a share of how far apart they are. */
export function curveOf(from: Point, to: Point, bend: number): Curve {
  const rise = Math.hypot(to.x - from.x, to.y - from.y) * bend;
  const third = (share: number): Point => ({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share - rise });
  return { from, leaving: third(0.3), arriving: third(0.7), to };
}

/** Where a share of the way along it is. */
export function alongCurve({ from, leaving, arriving, to }: Curve, share: number): Point {
  const left = 1 - share;
  const [a, b, c, d] = [left ** 3, 3 * left ** 2 * share, 3 * left * share ** 2, share ** 3];
  return { x: a * from.x + b * leaving.x + c * arriving.x + d * to.x, y: a * from.y + b * leaving.y + c * arriving.y + d * to.y };
}
