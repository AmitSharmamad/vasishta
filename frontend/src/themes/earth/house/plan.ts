// The house as a plan, in metres: x goes east along the back wall, z toward the garden in the south,
// y up. The shapes themselves come from a file (rooms.ts); this says what the code has to know of them.
import type { Doing } from "../../scene";

export type Spot = { x: number; y: number; z: number };

export type RoomName = "study" | "living";
export const ROOM_NAMES: RoomName[] = ["study", "living"];

/** The inside of each room, from wall to wall. */
export const ROOMS: Record<RoomName, { low: Spot; high: Spot; middle: Spot }> = {
  study: { low: { x: 3.47, y: 0.12, z: -5.36 }, high: { x: 8.86, y: 2.7, z: 0.68 }, middle: { x: 6.1, y: 1.35, z: -2.1 } },
  living: { low: { x: -8.86, y: 0.12, z: -5.36 }, high: { x: 3.33, y: 2.7, z: 5.36 }, middle: { x: -2.4, y: 1.4, z: -0.4 } },
};
/** The middle of the wall between the rooms. */
const BETWEEN = 3.4;
export const roomAt = (x: number): RoomName => (x > BETWEEN ? "study" : "living");
/** No window is higher than this, so the sun's rays, which come down, never are. */
export const WINDOW_HEAD = 2.36;

/** A flat thing on a wall that faces the garden: its middle, and how large it is. */
export type Panel = { at: Spot; wide: number; high: number };

/** The screens in the study, from the left; each shows a desktop. */
export const SCREENS: Panel[] = [4.6, 6.3, 8].map((x) => ({ at: { x, y: 1.74, z: -5.304 }, wide: 1.6, high: 0.94 }));

/** The shelf: 27 boxes, nine across, from the top left. */
export const TILES: Panel[] = Array.from({ length: 27 }, (_, n) => ({
  at: { x: -3.2 + (n % 9) * 0.7, y: 2.38 - Math.floor(n / 9) * 0.62, z: -4.95 },
  wide: 0.46,
  high: 0.46,
}));
/** The lowest row of the shelf is the services'. */
export const APPS_MOST = 18;
export const SERVICES_MOST = 9;

/** The six frames on the wall of the living room, four across. */
export const FRAMES: Panel[] = Array.from({ length: 6 }, (_, n) => ({
  at: { x: -8.2 + (n % 4) * 1.1, y: 1.98 - Math.floor(n / 4) * 0.84, z: -5.27 },
  wide: 0.82,
  high: 0.54,
}));

/** A place of the house where a tool's work is done. */
export type Station = "cabinet" | "phone" | "globe" | "wall" | "clock" | "bell" | "bench" | "desk" | "shelf" | "table" | "rest";

/** Where the light hovers at each; its desk depends on the screen it works at, its box on the service. */
export const HOVERS: Record<Exclude<Station, "desk" | "shelf">, Spot> = {
  cabinet: { x: 2.55, y: 1.12, z: 0.45 },
  phone: { x: 2.86, y: 1.62, z: -4.86 },
  globe: { x: 2.1, y: 1.72, z: 2.5 },
  wall: { x: -6.55, y: 1.6, z: -4.8 },
  clock: { x: -3.9, y: 1.7, z: -4.75 },
  bell: { x: -8.3, y: 1.95, z: 2.85 },
  bench: { x: 8.24, y: 1.45, z: -0.96 },
  table: { x: -5.35, y: 1.34, z: 1.24 },
  rest: { x: 7.72, y: 1.24, z: -4.66 },
};
/** Over the keys before a screen. */
export const keysAt = (screen: number): Spot => ({ x: SCREENS[screen]!.at.x, y: 1.13, z: -4.36 });
/** Before a box on the shelf. */
export const boxAt = (tile: number): Spot => ({ ...TILES[tile]!.at, y: TILES[tile]!.at.y + 0.12, z: -4.5 });

/** Where you first stand when you step back from your desk, and how you look. */
export const FIRST_STAND = { x: 4.9, z: 0.3, turn: -0.42, nod: -0.11 };

/** Which screen shows which desktop: the first three, but always the one in view and those that need you. */
export function screensOf(spaces: { n: number; doing: Doing }[], space: number): number[] {
  const weight = ({ n, doing }: { n: number; doing: Doing }) => (n === space ? 0 : n === 1 ? 1 : doing === "waiting" ? 2 : doing === "working" ? 3 : 4);
  return [...spaces]
    .sort((a, b) => weight(a) - weight(b) || a.n - b.n)
    .slice(0, SCREENS.length)
    .map(({ n }) => n)
    .sort((a, b) => a - b);
}
