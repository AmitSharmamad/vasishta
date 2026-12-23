// The threads between things: from the agent to a service while a call is on its way, and from one
// chat to another that rests on it, or to what it called beside it.
import { passingOf, type Call } from "./calls";
import { alongCurve, curveOf, type Curve } from "./curve";
import type { Thread } from "./sky/threads";
import type { Point } from "./view";

/** What joins two things, by their keys. */
export type Wire = { key: string; from: string; to: string; kind: "call" | "join" | "beside"; call: Call | null; waiting: boolean; colour: string };

/** Where a thing is seen, how large, and how clearly. */
export type Seen = Point & { scale: number; shown: number };

const COLOURS = { working: "#4fa3f5", waiting: "#f6b94a", refused: "#f0777d" };
/** Room left at the agent's light and at a service's icon, in pixels, and how far over a service's middle its icon is. */
const AT_AGENT = 34;
const AT_ICON = 44;
const ICON_UP = 32;
/** From a card's middle to its top, and to its side. */
const CARD_TOP = 56;
const CARD_SIDE = 140;
const BEND = { call: 0.12, join: 0.3 };

/** A point moved toward another by some pixels. */
function toward(from: Point, to: Point, by: number): Point {
  const far = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: from.x + ((to.x - from.x) / far) * by, y: from.y + ((to.y - from.y) / far) * by };
}

function curveBetween(kind: Wire["kind"], from: Seen, to: Seen): Curve {
  if (kind === "join") return curveOf({ x: from.x, y: from.y - CARD_TOP * from.scale }, { x: to.x, y: to.y - CARD_TOP * to.scale }, BEND.join);
  if (kind === "beside") return curveOf({ x: from.x + CARD_SIDE * from.scale, y: from.y }, { x: to.x - CARD_SIDE * to.scale, y: to.y }, 0);
  const icon = { x: to.x, y: to.y - ICON_UP * to.scale };
  return curveOf(toward(from, icon, AT_AGENT), toward(icon, from, AT_ICON * to.scale), BEND.call);
}

/** A thread as it is now, and where on it what travels is; no traveller once it is there or gone. */
export type Drawn = { thread: Thread; traveller: Point | null };

export function drawnOf(wire: Wire, from: Seen, to: Seen, now: number): Drawn {
  const curve = curveBetween(wire.kind, from, to);
  const clear = Math.min(from.shown, to.shown);
  if (!wire.call) return { thread: { key: wire.key, curve, colour: wire.colour, shown: clear * 0.75 }, traveller: null };
  const { along, way } = passingOf(wire.call, now);
  const tone = wire.waiting ? "waiting" : way === "refused" ? "refused" : "working";
  const thread = { key: wire.key, curve, colour: COLOURS[tone], shown: way === "over" ? 0 : clear * 0.85 };
  return { thread, traveller: way === "over" ? null : alongCurve(curve, along) };
}
