// The flight between the views. Each frame every thing moves a step nearer its place and is drawn as
// it looks from where you are. The windows are the desktop's own, never copies, drawn where they are
// on the page, so an app inside one goes on as it was. At rest on the desktop nothing is left on them.
import { leave } from "@/atty/cursor";
import { layOut } from "./house/page";
import type { House } from "./house/house";
import { roomAt, SCREENS } from "./house/plan";
import { laidOn, metresAPixel } from "./house/wall";
import type { Pose } from "./pose";
import { AGENT, away, type Places, type Size } from "./places";
import { resting, settled, sprung, type Spring } from "./spring";
import type { Sky } from "./sky/sky";
import { columnsOf, FLAT, focalOf, matrixOf, numbersOf as numbersAt, seenAt, type Columns, type Place, type Point, type Turn } from "./view";
import { drawnOf, type Seen, type Wire } from "./wires";

/** What the flight is told: whether you are at the desktop, in the house or out in the sky; where
 *  everything is to stand, how you hang over the Earth, how much of the agent's light there is, how bright
 *  it all is, and what joins what; and which desktop each screen in the house shows, and which you use. */
export type Told = { at: "desktop" | "house" | "sky"; screens: number[]; space: number; out: boolean; places: Places; pose: Pose; agentShown: number; shown: number; wires: Wire[] };

/** An element drawn as part of a thing: its middle on the page, from the desk's, and on the thing; how
 *  many times larger it is drawn; and whether it is the desktop's own. */
type Part = { at: HTMLElement; box: Point; on: Point; grown: number; own: boolean };

const SIDES = ["x", "y", "depth", "scale", "yaw", "shown"] as const;
type Side = (typeof SIDES)[number];
/** What the eye cannot see of each. */
const NEAR: Record<Side, number> = { x: 0.3, y: 0.3, depth: 0.0008, scale: 0.0004, yaw: 0.0004, shown: 0.003 };

/** A thing on its way. */
type Flying = { springs: Record<Side, Spring>; to: Place; parts: Part[] };

/** How stiff the springs are, a second: out, everything takes its place within about a second and a
 *  half; home it is a little sooner, since work waits there. */
const OUTWARD = 3.8;
const HOMEWARD = 5.6;
const POSING = 2.6;
const TURNING = 4;
/** Fainter than this, a thing is not drawn. */
const FAINT = 0.004;
/** A frame later than this counts as this, so a page that stood still does not leap. */
const LONGEST = 1 / 20;
/** The first frames of a step back draw everything once and move nothing: the slow one is over before the flight starts. */
const STILL_FRAMES = 2;

export type Flight = {
  tell: (told: Told, atOnce: boolean) => void;
  /** Turn your head. */
  turn: (to: Turn) => void;
  size: () => void;
  /** Draw once more as it stands: the sun has moved on. */
  redraw: () => void;
  give: (sky: Sky | null) => void;
  /** The house, once it is loaded, and the canvas it is drawn on. */
  giveHouse: (house: House | null, canvas: HTMLElement | null) => void;
  end: () => void;
};

const middleOf = ({ width, height }: Size): Point => ({ x: width / 2, y: height / 2 });

const springsAt = (place: Place) => Object.fromEntries(SIDES.map((side) => [side, resting(place[side])])) as Record<Side, Spring>;
const placeOf = ({ springs }: Flying) => Object.fromEntries(SIDES.map((side) => [side, springs[side].at])) as unknown as Place;

/** Each of a thing's sides a step nearer; true while any is on its way. */
function approach(one: Flying, stiffness: number, seconds: number): boolean {
  let moving = false;
  for (const side of SIDES) {
    const next = sprung(one.springs[side], one.to[side], stiffness, seconds);
    const there = settled(next, one.to[side], NEAR[side]);
    one.springs[side] = there ? resting(one.to[side]) : next;
    moving ||= !there;
  }
  return moving;
}

/** The numbers of a pose, each on its own spring. */
type Posing = { wide: Spring; dip: Spring; longitude: Spring; latitude: Spring; agentShown: Spring; shown: Spring };

const numbersOf = ({ pose, agentShown, shown }: Told): Record<keyof Posing, number> => ({ ...pose.below, wide: pose.wide, dip: pose.dip, agentShown, shown });

/** The elements each thing is drawn by: the desk's own by its workspace, the scene's by their key. */
function partsOf(desk: HTMLElement, key: string): HTMLElement[] {
  const own = [...desk.querySelectorAll<HTMLElement>(`[data-earth-part="${CSS.escape(key)}"]`)];
  if (!key.startsWith("desk-")) return own;
  const n = key.slice("desk-".length);
  const windows = [...desk.querySelectorAll<HTMLElement>(`[data-os-workspace="${n}"] > [data-os-window]`)].sort((a, b) => Number(a.style.zIndex) - Number(b.style.zIndex));
  const ground = n === "1" ? [...desk.querySelectorAll<HTMLElement>("[data-os-ground]")] : [];
  const [plate, ...cover] = own;
  return [...(plate ? [plate] : []), ...ground, ...windows, ...cover];
}

export function flightOn(desk: HTMLElement, first: Told): Flight {
  let told = first;
  let sky: Sky | null = null;
  let flying = new Map<string, Flying>();
  let turn = { yaw: resting(0), tilt: resting(0) };
  let facing: Turn = { yaw: 0, tilt: 0 };
  let [frame, before, waiting] = [0, 0, 0];
  let house: House | null = null;
  let houseCanvas: HTMLElement | null = null;
  /** Whether you are in the house or on your way into it or out of it, how far the desktops lie on its wall, and how well you see them there. */
  let inHouse = false;
  let housed = resting(0);
  let sight = resting(1);
  let calm = false;
  const start = numbersOf(first);
  const posing = Object.fromEntries(Object.entries(start).map(([name, at]) => [name, resting(at)])) as unknown as Posing;
  let screen: Size = { width: desk.clientWidth, height: desk.clientHeight };

  const partOf = (key: string, at: HTMLElement): Part => {
    const middle = middleOf(screen);
    const box = { x: at.offsetLeft + at.offsetWidth / 2 - middle.x, y: at.offsetTop + at.offsetHeight / 2 - middle.y };
    if (at.dataset.earthPart) return { at, box, on: { x: 0, y: 0 }, grown: Number(at.dataset.earthGrown ?? 1), own: false };
    return { at, box, on: key.startsWith("desk-") ? box : { x: 0, y: 0 }, grown: 1, own: true };
  };

  const clear = ({ at }: Part) => {
    for (const property of ["transform", "opacity", "--earth-order", "visibility", "pointer-events"]) at.style.removeProperty(property);
  };

  /** The things now and where each is to go; one that has just come starts from where it would leave to. */
  const gather = () => {
    const was = flying;
    flying = new Map();
    for (const key of new Set([...told.places.keys(), ...was.keys()])) {
      const parts = partsOf(desk, key).map((at) => partOf(key, at));
      const old = was.get(key);
      const to = told.places.get(key) ?? (old ? away({ ...old.to, shown: 1 }) : FLAT);
      if (!parts.length && key !== AGENT) continue;
      const goneAlready = !told.places.has(key) && old && old.to.shown === 0;
      flying.set(key, { springs: old?.springs ?? springsAt(away(to)), to: goneAlready ? old.to : to, parts });
    }
    const kept = new Set([...flying.values()].flatMap(({ parts }) => parts.map(({ at }) => at)));
    for (const { parts } of was.values()) for (const part of parts) if (!kept.has(part.at)) clear(part);
  };

  /** A desktop as it lies on its screen in the house; null when it hangs on none, or is behind you. */
  const onWall = (key: string): Columns | null => {
    const n = told.screens.indexOf(Number(key.slice("desk-".length)));
    const panel = SCREENS[n];
    return house && panel ? laidOn(panel, metresAPixel(panel, screen), house.camera, screen) : null;
  };

  const drawThing = (key: string, one: Flying, order: number, focal: number) => {
    const place = placeOf(one);
    const hangs = inHouse && key.startsWith("desk-");
    const wall = hangs ? onWall(key) : null;
    if (hangs) place.shown *= 1 - housed.at + (wall ? housed.at * sight.at : 0);
    const seen = place.shown > FAINT;
    const free = columnsOf(place, facing, focal);
    one.parts.forEach(({ at, box, on, grown, own }, n) => {
      // The desktop's own windows are never hidden, only clear: hidden, a large screen draws them anew when they come back.
      if (own) at.style.pointerEvents = seen ? "" : "none";
      else at.style.visibility = seen ? "visible" : "hidden";
      at.style.opacity = String(Math.min(1, place.shown));
      at.style.setProperty("--earth-order", String(order + n));
      if (!seen) return;
      const numbers = numbersAt(free, box, on, grown);
      at.style.transform = matrixOf(wall ? numbersAt(wall, box, on, grown).map((value, k) => value * housed.at + numbers[k]! * (1 - housed.at)) : numbers);
    });
  };

  /** Where each thing is seen now, for the threads. */
  const seenOf = (key: string, focal: number): Seen | null => {
    const one = flying.get(key);
    if (!one) return null;
    const place = placeOf(one);
    return { ...seenAt(place, facing, focal), shown: place.shown };
  };

  const drawWires = (focal: number, now: number) =>
    told.wires.flatMap((wire) => {
      const [from, to] = [seenOf(wire.from, focal), seenOf(wire.to, focal)];
      if (!from || !to) return [];
      const { thread, traveller } = drawnOf(wire, from, to, now);
      const parcel = desk.querySelector<HTMLElement>(`[data-earth-parcel="${CSS.escape(wire.key)}"]`);
      if (parcel) {
        parcel.style.opacity = traveller ? String(Math.min(from.shown, to.shown)) : "0";
        if (traveller) parcel.style.transform = `translate(${traveller.x.toFixed(2)}px, ${traveller.y.toFixed(2)}px)`;
      }
      return [thread];
    });

  const drawSky = (focal: number, now: number) => {
    const { wide, dip, longitude, latitude, agentShown, shown } = posing;
    const threads = drawWires(focal, now);
    sky?.draw({
      pose: { wide: wide.at, dip: dip.at, below: { longitude: longitude.at, latitude: latitude.at } },
      turn: facing,
      focal,
      agent: seenOf(AGENT, focal) ?? { x: 0, y: 0 },
      agentShown: agentShown.at,
      shown: shown.at,
      threads,
    });
  };

  /** Every thing drawn from where you are, the nearest in front. */
  const draw = (now: number) => {
    const focal = focalOf(screen.height);
    if (desk.dataset.osApart !== undefined) {
      const far = [...flying].sort(([, a], [, b]) => b.springs.depth.at - a.springs.depth.at);
      let order = -far.reduce((sum, [, { parts }]) => sum + parts.length, 0);
      for (const [key, one] of far) {
        drawThing(key, one, order, focal);
        order += one.parts.length;
      }
    }
    // In the house the sky is behind its walls.
    if (!inHouse || housed.at < 1) drawSky(focal, now);
  };

  const pose = (seconds: number): boolean => {
    const goals = numbersOf(told);
    let moving = false;
    for (const name of Object.keys(posing) as (keyof Posing)[]) {
      const next = sprung(posing[name], goals[name], POSING, seconds);
      const there = settled(next, goals[name], 0.0006);
      posing[name] = there ? resting(goals[name]) : next;
      moving ||= !there;
    }
    return moving;
  };

  const look = (to: Turn, seconds: number): boolean => {
    turn = { yaw: sprung(turn.yaw, to.yaw, TURNING, seconds), tilt: sprung(turn.tilt, to.tilt, TURNING, seconds) };
    const there = settled(turn.yaw, to.yaw, 0.0002) && settled(turn.tilt, to.tilt, 0.0002);
    if (there) turn = { yaw: resting(to.yaw), tilt: resting(to.tilt) };
    facing = { yaw: turn.yaw.at, tilt: turn.tilt.at };
    return !there;
  };
  let looking: Turn = { yaw: 0, tilt: 0 };

  const home = () => {
    for (const { parts } of flying.values()) parts.forEach(clear);
    flying = new Map();
    delete desk.dataset.osApart;
    leaveHouse();
  };

  const showHouse = (shown: boolean) => {
    houseCanvas?.toggleAttribute("data-shown", shown);
    desk.toggleAttribute("data-in-house", shown);
  };
  const leaveHouse = () => {
    inHouse = false;
    housed = resting(0);
    showHouse(false);
  };
  /** On its way to a view, what the house does: you stand up from your screen, sit down at one, or it is left for the sky. */
  const toHouse = (from: Told["at"]) => {
    if (!house) return;
    const seat = Math.max(0, told.screens.indexOf(told.space));
    if (told.at === "house" && !inHouse) {
      inHouse = true;
      if (from === "desktop") {
        housed = resting(1);
        house.you.sit(seat, screen);
      }
      house.size(screen);
      house.clock();
    }
    if (told.at === "house") house.you.standUp();
    if (told.at === "desktop" && inHouse) house.you.goToScreen(seat, screen);
    if (told.at !== "house") house.you.release();
    showHouse(inHouse && told.at !== "sky");
  };
  /** One frame of the house; whether you are on your way in it. */
  const stepHouse = (seconds: number): { walking: boolean; busy: boolean } => {
    if (!house || !inHouse) return { walking: false, busy: false };
    const goal = told.at === "sky" ? 0 : 1;
    housed = calm ? resting(goal) : sprung(housed, goal, OUTWARD, seconds);
    if (settled(housed, goal, 0.0008)) housed = resting(goal);
    const seen = roomAt(house.you.at.x) === "study" ? 1 : 0;
    sight = calm ? resting(seen) : sprung(sight, seen, HOMEWARD, seconds);
    if (settled(sight, seen, 0.004)) sight = resting(seen);
    const { walking, busy } = house.step(seconds, calm);
    layOut(desk, house, screen, told.at === "house");
    if (housed.at === 0 && goal === 0) leaveHouse();
    return { walking: walking || housed.at !== goal || sight.at !== seen, busy };
  };

  const step = (now: number) => {
    const seconds = waiting > 0 ? 0 : Math.min(LONGEST, Math.max(0, (now - before) / 1000));
    waiting -= 1;
    before = now;
    const turning = look(told.out && !inHouse ? looking : { yaw: 0, tilt: 0 }, seconds);
    const { walking, busy } = stepHouse(seconds);
    const posingStill = pose(seconds);
    let moving = walking;
    for (const one of flying.values()) moving = approach(one, told.out ? OUTWARD : HOMEWARD, seconds) || moving;
    if (!moving && !turning && !told.out && desk.dataset.osApart !== undefined) home();
    draw(now);
    const passing = told.wires.some(({ call }) => call);
    const state = moving || turning ? "moving" : "still";
    // Written only when it changes: the browser looks at every style again for it.
    if (desk.dataset.osApart !== undefined && desk.dataset.osApart !== state) desk.dataset.osApart = state;
    // Vasishta's light breathes for as long as you are in the house.
    const alive = inHouse && (busy || !calm);
    frame = moving || turning || posingStill || passing || alive || waiting > 0 ? requestAnimationFrame(step) : 0;
  };

  const wake = () => {
    if (frame) return;
    before = performance.now();
    frame = requestAnimationFrame(step);
  };

  /** Everything where it is to be, with nothing on its way. */
  const arrive = () => {
    for (const one of flying.values()) one.springs = springsAt(one.to);
    const goals = numbersOf(told);
    for (const name of Object.keys(posing) as (keyof Posing)[]) posing[name] = resting(goals[name]);
    turn = { yaw: resting(0), tilt: resting(0) };
  };

  /** The step back begins: the desktop is drawn as it lies, then leaves. */
  const depart = () => {
    desk.dataset.osApart = "moving";
    waiting = STILL_FRAMES;
    looking = { yaw: 0, tilt: 0 };
  };

  return {
    tell: (next, atOnce) => {
      const from = told;
      told = next;
      calm = atOnce;
      // What the agent last pointed at is drawn elsewhere now.
      if (next.out !== from.out) leave();
      if (next.out && desk.dataset.osApart === undefined) {
        for (const [key] of from.places) flying.set(key, { springs: springsAt(FLAT), to: FLAT, parts: [] });
        depart();
      }
      if (next.at !== from.at || next.space !== from.space) toHouse(from.at);
      if (desk.dataset.osApart !== undefined) gather();
      if (atOnce) arrive();
      wake();
    },
    turn: (to) => {
      looking = to;
      if (told.out) wake();
    },
    size: () => {
      screen = { width: desk.clientWidth, height: desk.clientHeight };
      sky?.size(screen.width, screen.height);
      house?.size(screen);
      if (desk.dataset.osApart !== undefined) gather();
      wake();
    },
    redraw: wake,
    give: (made) => {
      sky = made;
      sky?.size(screen.width, screen.height);
      wake();
    },
    giveHouse: (made, canvas) => {
      [house, houseCanvas] = [made, canvas];
      house?.size(screen);
    },
    end: () => {
      cancelAnimationFrame(frame);
      home();
      sky?.end();
      sky = null;
    },
  };
}
