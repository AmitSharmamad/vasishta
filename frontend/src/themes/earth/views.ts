// The views you step through, from the desktop out: the desktop itself, everything the agent works
// with, and your chats by day. A service can be gone into from the second.
import { Icons } from "@/lib/icons";
import type { Told } from "./flight";
import { AGENT, desktop, found, service, timeline, universe, unitOf, type Places, type Size } from "./places";
import type { Pose } from "./pose";
import { focalOf } from "./view";
import type { Spot } from "./where";
import type { Wire } from "./wires";
import type { Way } from "./hands";

export type View = { at: "desktop" } | { at: "universe" } | { at: "service"; name: string } | { at: "timeline" };

export const DESKTOP: View = { at: "desktop" };
export const UNIVERSE: View = { at: "universe" };
export const TIMELINE: View = { at: "timeline" };

/** The three views on their line, as the bar shows them. */
export const LINE: { view: View; name: string; Icon: typeof Icons.Desktop }[] = [
  { view: DESKTOP, name: "Desktop", Icon: Icons.Desktop },
  { view: UNIVERSE, name: "Universe", Icon: Icons.Universe },
  { view: TIMELINE, name: "Timeline", Icon: Icons.Journey },
];

/** The view one step out or in from here; a service is a step in from the universe. */
export function stepFrom({ at }: View, way: Way): View {
  if (at === "service") return UNIVERSE;
  const now = LINE.findIndex(({ view }) => view.at === at);
  const next = now + (way === "out" ? 1 : -1);
  return LINE[Math.min(LINE.length - 1, Math.max(0, next))]!.view;
}

/** What stands in the views. */
export type Standing = {
  size: Size;
  space: number;
  stations: string[];
  desks: { key: string; size: Size }[];
  days: { name: string; cards: string[] }[];
  /** The cards of the chats that used the service gone into. */
  users: string[];
  /** The cards looked for, instead of the view; null when nothing is. */
  front: string[] | null;
  home: Spot;
  wires: Wire[];
};

const DEGREES = Math.PI / 180;
/** Where the Earth lies while you look from outside: its edge as far under the design's middle. */
const EDGE = { universe: 284, timeline: 312 };
/** Over the desktop you hang low; the Earth lies wide under the windows. */
const LOW = { wide: 57 * DEGREES, dip: 5 * DEGREES };
/** Inside a service the Earth is out of sight. */
const OUT_OF_SIGHT = 27 * DEGREES;
/** How bright the sky is behind what was looked for, and behind everything else. */
const DIMMED = 0.3;

function poseOf(view: View, { size, home }: Standing): Pose {
  if (view.at === "desktop") return { ...LOW, below: home };
  const wide = 50 * DEGREES;
  if (view.at === "service") return { wide, dip: OUT_OF_SIGHT, below: home };
  const under = EDGE[view.at] * unitOf(size);
  return { wide, dip: Math.atan(under / focalOf(size.height)), below: home };
}

function placesOf(view: View, { size, space, stations, desks, days, users, front }: Standing): Places {
  if (view.at === "desktop") return desktop(space);
  if (front) return found(size, front);
  if (view.at === "timeline") return timeline(size, days);
  if (view.at === "service") return service(size, view.name, users);
  return universe(size, stations, desks);
}

/** What the flight is told for a view (flight.ts). */
export function toldOf(view: View, standing: Standing): Told {
  const out = view.at !== "desktop";
  const places = placesOf(view, standing);
  const looked = out && standing.front !== null;
  return {
    out,
    places,
    pose: poseOf(view, standing),
    agentShown: places.has(AGENT) ? 1 : 0,
    shown: looked ? DIMMED : 1,
    wires: standing.wires.filter(({ from, to }) => places.has(from) && places.has(to)),
  };
}
