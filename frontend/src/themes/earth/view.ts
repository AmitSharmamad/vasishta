// How a flat thing standing in space is drawn on the flat screen. Everything is measured from the
// middle of the desk in pixels, down and to the right. A thing at depth 1 with scale 1 is drawn
// exactly as it lies on the page: that is the desktop.

export type Point = { x: number; y: number };

/** Where a thing stands: the point of the screen it is seen at when you look straight ahead, how
 *  many times farther than the desktop it is, how large it looks, how it is turned, how clearly it shows. */
export type Place = Point & { depth: number; scale: number; yaw: number; shown: number };

/** How far round and up you have turned your head, in radians. */
export type Turn = { yaw: number; tilt: number };

/** The height you see, as an angle. */
const FIELD = (36 * Math.PI) / 180;

/** What you turn round is this many times farther than the desktop. */
const PIVOT = 1.35;

/** The distance from your eye to the desktop, in pixels, on a desk this high. */
export const focalOf = (height: number) => height / 2 / Math.tan(FIELD / 2);

/** The desktop itself. */
export const FLAT: Place = { x: 0, y: 0, depth: 1, scale: 1, yaw: 0, shown: 1 };

type Vector = { x: number; y: number; z: number };

/** A direction as you see it once you have turned: z is away from you. */
function turned({ x, y, z }: Vector, { yaw, tilt }: Turn): Vector {
  const across = x * Math.cos(yaw) + z * Math.sin(yaw);
  const away = z * Math.cos(yaw) - x * Math.sin(yaw);
  return { x: across, y: y * Math.cos(tilt) + away * Math.sin(tilt), z: away * Math.cos(tilt) - y * Math.sin(tilt) };
}

/** A thing's middle and its two sides, as you see them; the sides are one pixel of the thing long. */
function standing(place: Place, turn: Turn, focal: number): { middle: Vector; right: Vector; down: Vector } {
  const pivot = focal * PIVOT;
  const fromPivot = turned({ x: place.x * place.depth, y: place.y * place.depth, z: focal * place.depth - pivot }, turn);
  const size = place.scale * place.depth;
  return {
    middle: { ...fromPivot, z: fromPivot.z + pivot },
    right: turned({ x: size * Math.cos(place.yaw), y: 0, z: size * Math.sin(place.yaw) }, turn),
    down: turned({ x: 0, y: size, z: 0 }, turn),
  };
}

/** Where a thing's middle is on the screen, and how large it looks there. */
export function seenAt(place: Place, turn: Turn, focal: number): Point & { scale: number } {
  const { middle } = standing(place, turn, focal);
  return { x: (focal * middle.x) / middle.z, y: (focal * middle.y) / middle.z, scale: (place.scale * place.depth * focal) / middle.z };
}

/** A flat thing as it is seen: where one of its pixels to the right goes, one down, and its middle; z is
 *  how far away, and each is divided by it to stand on the screen. */
export type Columns = { right: Vector; down: Vector; middle: Vector };

export function columnsOf(place: Place, turn: Turn, focal: number): Columns {
  const { middle, right, down } = standing(place, turn, focal);
  const seen = ({ x, y, z }: Vector): Vector => ({ x: focal * x, y: focal * y, z });
  return { right: seen(right), down: seen(down), middle: seen(middle) };
}

/** The numbers that draw a box as part of a flat thing: right along the box, down along it, and its middle.
 *  `box` is the box's own middle on the page, `on` the same point on the thing, both from their middles;
 *  `grown` is how many times larger the box is drawn than it lies on the page. */
export function numbersOf({ right, down, middle }: Columns, box: Point, on: Point, grown = 1): number[] {
  const at = { x: middle.x + on.x * right.x + on.y * down.x, y: middle.y + on.x * right.y + on.y * down.y, z: middle.z + on.x * right.z + on.y * down.z };
  const column = ({ x, y, z }: Vector, times: number) => [x - box.x * z, y - box.y * z, z].map((value) => (value * times) / at.z);
  return [...column(right, grown), ...column(down, grown), ...column(at, 1)];
}

/** The CSS transform of those numbers. */
export function matrixOf(numbers: number[]): string {
  const [ax, ay, aw, bx, by, bw, cx, cy] = numbers.map((value) => Number(value.toFixed(8)));
  return `matrix3d(${ax}, ${ay}, 0, ${aw}, ${bx}, ${by}, 0, ${bw}, 0, 0, 1, 0, ${cx}, ${cy}, 0, 1)`;
}

/** The CSS transform that draws a box as part of a thing standing at a place. */
export const transformOf = (place: Place, turn: Turn, focal: number, box: Point, on: Point, grown = 1) => matrixOf(numbersOf(columnsOf(place, turn, focal), box, on, grown));
