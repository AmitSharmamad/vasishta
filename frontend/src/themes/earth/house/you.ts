// You in the house: where you stand, where you look, and each on its way to where it is sent. You walk
// by the keys, by pressing the floor, or you are taken to a screen and from it.
import { MathUtils } from "three";
import { focalOf } from "../view";
import type { Size } from "../places";
import { stepped, wayTo, type Foot } from "./feet";
import { FIRST_STAND, SCREENS } from "./plan";
import { metresAPixel } from "./wall";

/** Your eyes over the floor's plan, and how fast you walk, in metres and seconds. */
const EYES = 1.72;
const PACE = 1.5;
/** So near a corner of the way, you turn to the next. */
const CORNER = 0.05;
const TURNING = 1.7;
/** How high you see, in degrees: in the house, and before a screen as the desktop itself is seen (view.ts). */
const WIDE = 60;
const AT_DESK = 36;
const UP_MOST = 1.1;
const DOWN_MOST = 1.2;
/** From a desk and back to it, in seconds: so long at least, and so much more a metre. */
const TRIP = { least: 1.15, metre: 0.13, most: 2.4 };

export type Stand = { x: number; y: number; z: number; turn: number; nod: number; wide: number };
export type Push = "ahead" | "back" | "left" | "right" | "aside-left" | "aside-right";

const smooth = (share: number) => share * share * share * (share * (share * 6 - 15) + 10);
/** The shorter way round from one direction to another. */
const nearer = (from: number, to: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Where you stand to see a screen exactly as the desktop fills the page. */
export function seatAt(screen: number, desk: Size): Stand {
  const panel = SCREENS[screen]!;
  return { x: panel.at.x, y: panel.at.y, z: panel.at.z + focalOf(desk.height) * metresAPixel(panel, desk), turn: 0, nod: 0, wide: AT_DESK };
}

type Trip = { from: Stand; to: Stand; went: number; takes: number };

export type You = {
  at: Stand;
  /** At a screen now, with nothing left to do. */
  seated: () => boolean;
  /** Puts you at a screen at once. */
  sit: (screen: number, desk: Size) => void;
  /** Takes you to a screen, or from it to where you last stood. */
  goToScreen: (screen: number, desk: Size) => void;
  standUp: () => void;
  walkTo: (to: Foot) => void;
  turnBy: (turn: number, nod: number) => void;
  push: (way: Push, on: boolean) => void;
  release: () => void;
  /** One step; true while anything is on its way. */
  step: (seconds: number, still: boolean) => boolean;
};

export function youIn(): You {
  const at: Stand = { ...FIRST_STAND, y: EYES, wide: WIDE };
  let last: Stand = { ...at };
  let looking = { turn: at.turn, nod: at.nod };
  let trip: Trip | null = null;
  let [way, speed, caught, sitting]: [Foot[], Foot, number, boolean] = [[], { x: 0, z: 0 }, 0, false];
  const pushed = new Set<Push>();

  const travel = (to: Stand) => {
    const far = Math.hypot(to.x - at.x, to.z - at.z);
    trip = { from: { ...at }, to: { ...to, turn: nearer(at.turn, to.turn) }, went: 0, takes: Math.min(TRIP.most, TRIP.least + far * TRIP.metre) };
    [way, speed] = [[], { x: 0, z: 0 }];
  };
  const onTrip = (seconds: number) => {
    if (!trip) return;
    trip.went = Math.min(1, trip.went + seconds / trip.takes);
    const share = smooth(trip.went);
    for (const side of ["x", "y", "z", "turn", "nod", "wide"] as const) at[side] = MathUtils.lerp(trip.from[side], trip.to[side], share);
    looking = { turn: at.turn, nod: at.nod };
    if (trip.went === 1) trip = null;
  };

  /** How fast you want to go, by the keys or toward the next corner of the way. */
  const wish = (): Foot => {
    const on = (one: Push) => (pushed.has(one) ? 1 : 0);
    const [ahead, aside] = [on("ahead") - on("back"), on("aside-right") - on("aside-left")];
    if (ahead || aside) {
      way = [];
      const long = Math.hypot(ahead, aside);
      const [sin, cos] = [Math.sin(at.turn), Math.cos(at.turn)];
      return { x: ((-sin * ahead + cos * aside) / long) * PACE, z: ((-cos * ahead - sin * aside) / long) * PACE };
    }
    const [next] = way;
    if (!next) return { x: 0, z: 0 };
    const far = Math.hypot(next.x - at.x, next.z - at.z);
    if (far < (way.length > 1 ? CORNER : 0.012)) {
      way = way.slice(1);
      return way.length ? speed : { x: 0, z: 0 };
    }
    // It slows down before it stands.
    const pace = way.length > 1 ? PACE : Math.min(PACE, far * 2.4 + 0.03);
    return { x: ((next.x - at.x) / far) * pace, z: ((next.z - at.z) / far) * pace };
  };
  const onFoot = (seconds: number) => {
    const wanted = wish();
    const ease = 1 - Math.exp(-7 * seconds);
    speed = { x: speed.x + (wanted.x - speed.x) * ease, z: speed.z + (wanted.z - speed.z) * ease };
    const next = stepped(at, speed.x * seconds, speed.z * seconds);
    const stopped = Math.hypot(next.x - at.x, next.z - at.z) < 0.1 * Math.hypot(wanted.x, wanted.z) * seconds;
    Object.assign(at, next);
    // Caught on a corner, you look for the way again from where you are.
    caught = way.length && stopped ? caught + seconds : 0;
    if (caught > 0.25) [way, caught] = [wayTo(at, way.at(-1)!), 0];
  };
  const look = (seconds: number) => {
    const turning = (pushed.has("left") ? 1 : 0) - (pushed.has("right") ? 1 : 0);
    looking.turn += turning * seconds * TURNING;
    const ease = 1 - Math.exp(-14 * seconds);
    at.turn += (looking.turn - at.turn) * ease;
    at.nod += (looking.nod - at.nod) * ease;
  };

  return {
    at,
    seated: () => sitting && trip === null,
    sit: (screen, desk) => {
      Object.assign(at, seatAt(screen, desk));
      looking = { turn: 0, nod: 0 };
      [trip, way, sitting] = [null, [], true];
    },
    goToScreen: (screen, desk) => {
      if (!sitting) last = { ...at, y: EYES, wide: WIDE };
      sitting = true;
      travel(seatAt(screen, desk));
    },
    standUp: () => {
      if (!sitting) return;
      sitting = false;
      travel(last);
    },
    walkTo: (to) => {
      if (!sitting) way = wayTo(at, to);
    },
    turnBy: (turn, nod) => {
      looking = { turn: looking.turn + turn, nod: MathUtils.clamp(looking.nod + nod, -DOWN_MOST, UP_MOST) };
    },
    push: (one, on) => (on ? pushed.add(one) : pushed.delete(one)),
    release: () => pushed.clear(),
    step: (seconds, still) => {
      if (trip) {
        onTrip(still ? Infinity : seconds);
        return true;
      }
      if (sitting) return false;
      onFoot(seconds);
      look(seconds);
      const quiet = Math.hypot(speed.x, speed.z) < 0.002 && Math.abs(looking.turn - at.turn) + Math.abs(looking.nod - at.nod) < 0.0002;
      return !quiet || way.length > 0 || pushed.size > 0;
    },
  };
}
