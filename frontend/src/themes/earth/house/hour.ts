// The light of an hour in the house: how high the user's own sun stands and from where it comes, and so
// how much there is of the sky, of the sun, and of the lamps.
import { sunOver, wayTo, type Spot } from "../where";

const DEGREES = Math.PI / 180;

/** The sun as the house has it: up from the horizon, and round from the garden's south toward the east, in radians. */
export type Sun = { up: number; round: number };

/** The house looks at the equator with its garden, so south of it the garden lies to the north. */
export function sunAt(home: Spot, now: Date): Sun {
  const sun = wayTo(sunOver(now));
  const overhead = wayTo(home);
  const north = wayTo({ longitude: home.longitude, latitude: home.latitude + 90 });
  const east = north.clone().cross(overhead);
  const side = home.latitude < 0 ? -1 : 1;
  return { up: Math.asin(sun.dot(overhead)), round: Math.atan2(sun.dot(east) * side, -sun.dot(north) * side) };
}

/** From which sides the light the sun throws back was worked out (rooms.ts): each by its way round. */
export const SIDES = [70, 4, -64].map((round) => round * DEGREES);

export type Hour = {
  /** 0 by day, 1 once the lamps are the light. */
  evening: number;
  /** How much of the day's sky there is, and of the sun. */
  sky: number;
  sun: number;
  /** How much of what the sun throws back comes from each side. */
  sides: number[];
  lamps: number;
};

export function smoothly(from: number, to: number, value: number): number {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
}

export function hourOf({ up, round }: Sun): Hour {
  const sky = smoothly(-6 * DEGREES, 12 * DEGREES, up);
  const sun = smoothly(0, 9 * DEGREES, up);
  const lamps = 1 - smoothly(-2 * DEGREES, 9 * DEGREES, up);
  const near = SIDES.map((side) => Math.max(0, Math.cos(round - side)) ** 4);
  const all = near.reduce((sum, one) => sum + one, 0);
  return { evening: lamps, sky, sun, sides: near.map((one) => (all > 0.02 ? (one / Math.max(all, 0.25)) * sun : 0)), lamps };
}
