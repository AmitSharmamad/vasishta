// What moves by itself in the house while a call is at work there, and only then. The clock alone goes
// on, since it shows the time.
import { MathUtils, type Mesh } from "three";
import type { Station } from "./plan";
import type { Room } from "./rooms";

/** How far each thing goes: metres and radians. */
const DRAWN_OUT = 0.3;
const KEY_DOWN = 0.007;
const BOX_OUT = 0.13;
const KEYS = 27;
const DRAWERS = 5;

/** What is at work now: the place, the screen whose keys go down, and the box taken from the shelf. */
export type Work = { stations: Set<Station>; screen: number | null; box: number | null };
export const NOTHING: Work = { stations: new Set(), screen: null, box: null };

/** One thing: its pieces, and where they stand at rest. */
type Thing = { meshes: Mesh[]; rest: { x: number; y: number; z: number; tilt: number; yaw: number; roll: number }[] };

export type Moving = { draw: (seconds: number, work: Work, now: Date) => boolean };

export function movingIn(rooms: Room[]): Moving {
  const things = new Map<string, Thing>();
  for (const { pieces } of rooms) {
    for (const { mesh, moves } of pieces) {
      if (!moves) continue;
      const thing = things.get(moves) ?? { meshes: [], rest: [] };
      thing.meshes.push(mesh);
      thing.rest.push({ x: mesh.position.x, y: mesh.position.y, z: mesh.position.z, tilt: mesh.rotation.x, yaw: mesh.rotation.y, roll: mesh.rotation.z });
      things.set(moves, thing);
    }
  }
  /** Moves a thing from where it rests. */
  const shift = (name: string, by: Partial<Record<"x" | "y" | "z" | "tilt" | "yaw" | "roll", number>>) => {
    const thing = things.get(name);
    thing?.meshes.forEach((mesh, n) => {
      const rest = thing.rest[n]!;
      mesh.position.set(rest.x + (by.x ?? 0), rest.y + (by.y ?? 0), rest.z + (by.z ?? 0));
      mesh.rotation.set(rest.tilt + (by.tilt ?? 0), rest.yaw + (by.yaw ?? 0), rest.roll + (by.roll ?? 0));
    });
  };

  const busy: Partial<Record<Station, number>> = {};
  const keys = Array.from({ length: KEYS }, () => 0);
  const boxes = new Map<number, number>();
  let [beat, wheels, spun, drawer, typed, struck, screen] = [0, 0, 0, 0, 0, 0, 1];

  /** How much a place is at work, from 0 to 1, slowly there and slowly back. */
  const share = (station: Station, seconds: number, on: boolean) => {
    const was = busy[station] ?? 0;
    const next = was + ((on ? 1 : 0) - was) * (1 - Math.exp(-5 * seconds));
    busy[station] = next < 0.002 && !on ? 0 : next;
    return busy[station]!;
  };

  const type = (seconds: number, on: boolean, at: number | null) => {
    if (at !== null) screen = at;
    if (on) typed += seconds * 11;
    while (struck < Math.floor(typed)) {
      struck += 1;
      keys[(struck * 11 + (struck % 5) * 3) % KEYS] = 1;
    }
    keys.forEach((down, n) => {
      if (down === 0) return;
      keys[n] = Math.max(0, down - seconds * 7);
      shift(`key${screen + 1}-${n}`, { y: -MathUtils.smoothstep(keys[n]!, 0, 1) * KEY_DOWN });
    });
  };
  const takeBox = (seconds: number, box: number | null) => {
    if (box !== null && !boxes.has(box)) boxes.set(box, 0);
    for (const [n, out] of boxes) {
      const next = out + ((n === box ? 1 : 0) - out) * (1 - Math.exp(-6 * seconds));
      shift(`tile${n}`, { z: next * BOX_OUT });
      if (n !== box && next < 0.004) boxes.delete(n);
      else boxes.set(n, next);
    }
  };
  /** The hour hand and the minute hand; what is timed runs them ahead and back. */
  const tell = (now: Date, setting: number) => {
    const hours = (now.getHours() % 12) + now.getMinutes() / 60 + now.getSeconds() / 3600 + setting * 2.2 * (0.5 - 0.5 * Math.cos(beat * 2.2));
    shift("hand0", { roll: -(hours / 12) * Math.PI * 2 });
    shift("hand1", { roll: -hours * Math.PI * 2 });
    shift("pendulum", { roll: Math.sin(beat * Math.PI) * (0.1 + 0.09 * setting) });
  };

  return {
    draw: (seconds, { stations, screen: at, box }, now) => {
      beat += seconds;
      const of = (station: Station) => share(station, seconds, stations.has(station));
      const cabinet = of("cabinet");
      if (cabinet === 0) drawer = Math.floor(beat) % DRAWERS;
      // The cabinet stands with its back to the study, so its drawers come out toward the west.
      shift(`drawer${drawer}`, { x: -cabinet * DRAWN_OUT });
      const phone = of("phone");
      shift("ear", { x: phone * 0.05, y: phone * 0.2, z: phone * 0.24, roll: phone * 0.5 });
      for (const n of [0, 1]) shift(`ring${n}`, { x: Math.sin(beat * 70 + n) * 0.006 * phone });
      wheels += seconds * of("bench") * 5.5;
      shift("wheel0", { tilt: wheels });
      // The small wheel is driven by the large one, so it turns the other way and faster.
      shift("wheel1", { tilt: -wheels * 1.67 });
      spun += seconds * of("globe") * 2.4;
      shift("world", { yaw: spun });
      // The newest memory comes forward from the wall.
      shift("frame0", { z: of("wall") * 0.06 });
      shift("bell", { tilt: Math.sin(beat * 11) * 0.55 * of("bell") });
      type(seconds, stations.has("desk"), at);
      takeBox(seconds, box);
      tell(now, of("clock"));
      return Object.values(busy).some((one) => one > 0) || boxes.size > 0 || keys.some((down) => down > 0);
    },
  };
}
