// Where the user is on the Earth, and where the sun is. The browser tells no place, only a time
// zone: its hours from Greenwich give how far round the Earth, its continent roughly how far up.
import { Vector3 } from "three";

/** A place on the Earth, in degrees. */
export type Spot = { longitude: number; latitude: number };

const LATITUDES: Record<string, number> = { Europe: 47, Asia: 25, America: 37, Africa: 8, Australia: -27, Pacific: -20, Atlantic: 35, Indian: -10 };
const DEGREES_AN_HOUR = 15;
const DAY = 24 * 60 * 60 * 1000;
const RADIANS = Math.PI / 180;

/** Hours from Greenwich without summer time: the smaller of the year's two. */
function hoursEast(year: number): number {
  const at = (month: number) => -new Date(year, month, 1).getTimezoneOffset() / 60;
  return Math.min(at(0), at(6));
}

export function homeOf(zone: string, hours: number): Spot {
  return { longitude: hours * DEGREES_AN_HOUR, latitude: LATITUDES[zone.split("/")[0]!] ?? 30 };
}

export const homeNow = (now: Date): Spot => homeOf(Intl.DateTimeFormat().resolvedOptions().timeZone, hoursEast(now.getFullYear()));

/** The place the sun stands straight over at this moment, near enough to see day and night by. */
export function sunOver(now: Date): Spot {
  const days = (now.getTime() - Date.UTC(now.getUTCFullYear(), 0, 1)) / DAY;
  const hours = now.getUTCHours() + now.getUTCMinutes() / 60;
  return { longitude: (12 - hours) * DEGREES_AN_HOUR, latitude: -23.44 * Math.cos(((days + 10) / 365.25) * 2 * Math.PI) };
}

/** The direction of a place from the Earth's middle. */
export function wayTo({ longitude, latitude }: Spot): Vector3 {
  const [east, north] = [longitude * RADIANS, latitude * RADIANS];
  return new Vector3(Math.cos(north) * Math.sin(east), Math.sin(north), Math.cos(north) * Math.cos(east));
}
