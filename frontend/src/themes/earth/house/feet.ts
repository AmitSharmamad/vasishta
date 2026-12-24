// Where one can stand in the house, and the way from one place to another.
import { ROOMS } from "./plan";

/** A place on the floor. */
export type Foot = { x: number; z: number };
/** What stands on the floor, or the floor itself: left, right, back, front. */
type Ground = readonly [number, number, number, number];

const BODY = 0.24;
/** A way is planned with a little more room than a step needs, so that no corner is touched. */
const ROOMY = 0.26;
/** The plan is looked at in squares this wide. */
const SQUARE = 0.1;

const { study, living } = ROOMS;
const FLOORS: Ground[] = [
  [study.low.x, study.high.x, study.low.z, study.high.z],
  [living.low.x, living.high.x, living.low.z, living.high.z],
  // The doorway reaches so far into both rooms that a body in it stands in one of them before it has left the other.
  [2.6, 4.2, -1.4, -0.3],
];
const THINGS: Ground[] = [
  /* The study: the desk, two chairs, the workbench, the plant. */
  [3.47, 8.86, -5.36, -4.38], [4.36, 4.84, -3.98, -3.5], [6.06, 6.54, -3.98, -3.5], [8.16, 8.86, -2.55, -0.55], [3.6, 4.3, -0.18, 0.24],
  /* The back of the living room: the shelf, the clock, the kitchen. */
  [-3.75, 2.95, -5.36, -4.92], [-4.24, -3.68, -5.36, -4.98], [-8.86, -8.12, -3.72, -0.08],
  /* The table and its chairs. */
  [-7.15, -4.85, 0.82, 1.88], [-6.24, -5.76, 0.36, 0.84], [-7.7, -7.2, 1.1, 1.6], [-6.64, -6.16, 1.88, 2.36], [-5.54, -5.06, 1.88, 2.36],
  /* The sofa, the low table, the wing chair, the globe, the lamp, the card cabinet, the gramophone, the plant. */
  [-1.75, 0.95, 2.72, 3.72], [-0.08, 0.78, 1.02, 1.88], [1.02, 1.98, -2.98, -2.02], [2.05, 2.95, 2.45, 3.35], [1.55, 1.95, 3.35, 3.75], [2.8, 3.33, -0.24, 1.18], [2.3, 3.2, 4.48, 5.02], [-8.7, -8, 4.65, 5.35],
];

/** Whether a body fits here. */
export function free({ x, z }: Foot, body = BODY): boolean {
  const inside = FLOORS.some(([left, right, back, front]) => x >= left + body && x <= right - body && z >= back + body && z <= front - body);
  if (!inside) return false;
  return THINGS.every(([left, right, back, front]) => {
    const across = Math.max(left - x, 0, x - right);
    const along = Math.max(back - z, 0, z - front);
    return Math.hypot(across, along) >= body;
  });
}

/** A step that slides along what is in its way. */
export function stepped(from: Foot, across: number, along: number): Foot {
  const ways = [{ x: from.x + across, z: from.z + along }, { x: from.x + across, z: from.z }, { x: from.x, z: from.z + along }];
  return ways.find((one) => free(one)) ?? from;
}

/** Whether one can walk straight from here to there. */
function clear(from: Foot, to: Foot): boolean {
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.04);
  for (let n = 1; n <= steps; n += 1) {
    const share = n / steps;
    if (!free({ x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share }, ROOMY)) return false;
  }
  return true;
}

type Square = readonly [number, number];
const footOf = ([i, j]: Square): Foot => ({ x: living.low.x + i * SQUARE, z: living.low.z + j * SQUARE });
const nameOf = ([i, j]: Square) => `${i},${j}`;

const NEXT: Square[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Every square one can walk to, found once from the middle of the study: the furniture never moves. What
 *  no way leads to, as between a chair and its table, is not among them. */
const REACHED = new Map<string, Square>();
function reach(): void {
  const start: Square = [Math.round((6 - living.low.x) / SQUARE), Math.round((-1.5 - living.low.z) / SQUARE)];
  const line = [start];
  REACHED.set(nameOf(start), start);
  // The line grows while it is walked, so each square is looked at once.
  for (const [i, j] of line) {
    for (const [a, b] of NEXT) {
      const next: Square = [i + a, j + b];
      if (REACHED.has(nameOf(next)) || !free(footOf(next), ROOMY)) continue;
      REACHED.set(nameOf(next), next);
      line.push(next);
    }
  }
}
reach();

/** The square nearest to a place. */
function squareBy(to: Foot): Square {
  let best: { square: Square; far: number } = { square: [0, 0], far: Infinity };
  for (const square of REACHED.values()) {
    const foot = footOf(square);
    const far = Math.hypot(foot.x - to.x, foot.z - to.z);
    if (far < best.far) best = { square, far };
  }
  return best.square;
}

/** The place nearest to one that may be taken and that a way leads to. */
export function nearest(to: Foot): Foot {
  const square = footOf(squareBy(to));
  return free(to, ROOMY) && clear(to, square) ? to : square;
}

/** The squares from one to another, by the fewest steps. */
function squaresBetween(from: Square, to: Square): Foot[] {
  const before = new Map<string, Square | null>([[nameOf(from), null]]);
  const line: Square[] = [from];
  for (const at of line) {
    if (before.has(nameOf(to))) break;
    for (const [a, b] of NEXT) {
      const next: Square = [at[0] + a, at[1] + b];
      if (before.has(nameOf(next)) || !REACHED.has(nameOf(next))) continue;
      before.set(nameOf(next), at);
      line.push(next);
    }
  }
  const way: Foot[] = [];
  for (let at: Square | null = to; at; at = before.get(nameOf(at)) ?? null) way.unshift(footOf(at));
  return way;
}

/** The way there, as the corners one walks round, its end the last. */
export function wayTo(from: Foot, wanted: Foot): Foot[] {
  const to = nearest(wanted);
  if (clear(from, to)) return [to];
  const left = [...squaresBetween(squareBy(from), squareBy(to)), to];
  const way: Foot[] = [];
  let here = from;
  while (left.length) {
    let far = left.length - 1;
    while (far > 0 && !clear(here, left[far]!)) far -= 1;
    here = left[far]!;
    way.push(here);
    left.splice(0, far + 1);
  }
  return way;
}
