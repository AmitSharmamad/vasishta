// The five courses: each a road of segments laid end to end with its bends,
// its hills and crests, and what stands along it. Built once per race from
// the course and the level; the rules ask it where the road bends and what
// is solid, the drawing projects it.
import { PROPS, type Backdrop, type PropKind } from "./sprites";

export const SEGMENT = 200;
/** Half the road's width. Offsets across it are in these half-widths, the centre line at 0. */
export const ROAD = 1000;
/** Segments of road behind the start line, where the grid lines up. */
export const GRID = 30;
const TAIL = 300;
/** The steepest a stretch of road climbs or falls, height over length, before easing in and out. */
const STEEP = 0.3;

type Placing = { kind: PropKind; at: [number, number]; side?: -1 | 1; every?: number; chance?: number; looks?: number };

export type Course = {
  name: string;
  backdrop: Backdrop;
  sky: [string, string, string];
  fog: string;
  ground: [string, string];
  verge: [string, string];
  vergeW: number;
  road: [string, string];
  line: string;
  center: string;
  /** Lanes each way. */
  lanes: 1 | 2;
  props: Placing[];
  traffic: number;
  bends: number;
  hills: number;
  /** The fastest a bike goes off the tarmac, as a share of top speed. */
  rough: number;
};

export const COURSES: Course[] = [
  {
    name: "SUNSET COAST",
    backdrop: "coast",
    sky: ["#3a6cc8", "#7fb0e8", "#f2d8b0"],
    fog: "#e8d8c0",
    ground: ["#d8c088", "#d0b880"],
    verge: ["#e8d8a8", "#b8a070"],
    vergeW: 1.25,
    road: ["#5e5c62", "#58565c"],
    line: "#f2f0e8",
    center: "#f2c418",
    lanes: 1,
    props: [
      { kind: "palm", at: [1.5, 2.6], chance: 0.07 },
      { kind: "bush", at: [1.3, 3], chance: 0.05 },
      { kind: "post", at: [1.18, 1.18], every: 4 },
      { kind: "sign", at: [1.35, 1.35], chance: 0.008, looks: 2 },
      { kind: "board", at: [2.2, 2.2], side: 1, every: 230, looks: 5 },
      { kind: "rock", at: [1.6, 3], chance: 0.012 },
    ],
    traffic: 10,
    bends: 4,
    hills: 50,
    rough: 0.45,
  },
  {
    name: "TIMBER RIDGE",
    backdrop: "forest",
    sky: ["#4a7ac0", "#9cc4e4", "#dceaf0"],
    fog: "#c8dad8",
    ground: ["#4a8a3a", "#448236"],
    verge: ["#8a6a44", "#7a5c3a"],
    vergeW: 1.2,
    road: ["#5a5a5e", "#545458"],
    line: "#f0f0e8",
    center: "#f2c418",
    lanes: 1,
    props: [
      { kind: "pine", at: [1.35, 4], chance: 0.3 },
      { kind: "pine", at: [1.3, 1.6], chance: 0.06 },
      { kind: "rock", at: [1.4, 3], chance: 0.02 },
      { kind: "pole", at: [1.3, 1.3], side: 1, every: 12 },
      { kind: "sign", at: [1.3, 1.3], chance: 0.01, looks: 2 },
      { kind: "bush", at: [1.2, 2], chance: 0.05 },
    ],
    traffic: 8,
    bends: 6,
    hills: 90,
    rough: 0.35,
  },
  {
    name: "DUST BOWL",
    backdrop: "desert",
    sky: ["#d8783a", "#f0a860", "#f8dca0"],
    fog: "#f0d0a0",
    ground: ["#d8a868", "#d0a060"],
    verge: ["#e8d0a0", "#c8783a"],
    vergeW: 1.12,
    road: ["#6a5e56", "#645850"],
    line: "#f4eee2",
    center: "#f0c040",
    lanes: 1,
    props: [
      { kind: "cactus", at: [1.4, 4], chance: 0.1 },
      { kind: "rock", at: [1.4, 4], chance: 0.04 },
      { kind: "board", at: [2, 2], every: 180, looks: 5 },
      { kind: "pole", at: [1.35, 1.35], side: -1, every: 14 },
      { kind: "reed", at: [1.2, 3], chance: 0.05, looks: 2 },
      { kind: "sign", at: [1.3, 1.3], chance: 0.008, looks: 2 },
    ],
    traffic: 7,
    bends: 4,
    hills: 70,
    rough: 0.4,
  },
  {
    name: "IRON CITY",
    backdrop: "city",
    sky: ["#5a7aa8", "#a8bcd0", "#d8dce0"],
    fog: "#c4ccd4",
    ground: ["#8c8c8e", "#868688"],
    verge: ["#b4b0a8", "#a8a49c"],
    vergeW: 1.5,
    road: ["#56585e", "#52545a"],
    line: "#ecebe4",
    center: "#e6b72a",
    lanes: 2,
    props: [
      { kind: "tower", at: [1.95, 2.1], every: 7, looks: 4 },
      { kind: "lamp", at: [1.25, 1.25], every: 9 },
      { kind: "box", at: [1.35, 1.35], chance: 0.01 },
      { kind: "sign", at: [1.3, 1.3], chance: 0.006, looks: 2 },
    ],
    traffic: 16,
    bends: 3,
    hills: 30,
    rough: 0.6,
  },
  {
    name: "HARVEST VALLEY",
    backdrop: "farm",
    sky: ["#3f7cd0", "#8cbce8", "#e2eef2"],
    fog: "#d8e6dc",
    ground: ["#6aa844", "#62a03e"],
    verge: ["#c8b078", "#b89c64"],
    vergeW: 1.15,
    road: ["#605e62", "#5a585c"],
    line: "#f2f0e8",
    center: "#f2c418",
    lanes: 1,
    props: [
      { kind: "post", at: [1.4, 1.4], every: 3 },
      { kind: "oak", at: [1.6, 4], chance: 0.05 },
      { kind: "house", at: [2.6, 3.4], chance: 0.012, looks: 3 },
      { kind: "barn", at: [2.8, 3.6], chance: 0.008 },
      { kind: "cow", at: [1.8, 3.5], chance: 0.02 },
      { kind: "box", at: [1.28, 1.28], chance: 0.01 },
      { kind: "pole", at: [1.6, 1.6], side: 1, every: 14 },
    ],
    traffic: 9,
    bends: 5,
    hills: 80,
    rough: 0.45,
  },
];

export type Point = { x: number; y: number; w: number; scale: number };
export type Prop = { kind: PropKind; offset: number; look: number };
export type Segment = {
  index: number;
  z: number;
  y1: number;
  y2: number;
  curve: number;
  props: Prop[];
  /** Where the drawing projected the segment's near and far edges this frame, and how far up it may draw. */
  p1: Point;
  p2: Point;
  clip: number;
  fog: number;
};
export type Track = { course: Course; segments: Segment[]; startZ: number; finishZ: number };

export function segmentAt(track: Track, z: number): Segment {
  const segments = track.segments;
  return segments[Math.max(0, Math.min(segments.length - 1, Math.floor(z / SEGMENT)))];
}

/** The road's height under z. */
export function heightAt(track: Track, z: number) {
  const s = segmentAt(track, z);
  return s.y1 + (s.y2 - s.y1) * ((z - s.z) / SEGMENT);
}

export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const easeIn = (a: number, b: number, p: number) => a + (b - a) * p * p;
const easeInOut = (a: number, b: number, p: number) => a + (b - a) * (-Math.cos(p * Math.PI) / 2 + 0.5);
const point = (): Point => ({ x: 0, y: 0, w: 0, scale: 0 });

/** Race length in segments: longer each level. */
export function lengthOf(level: number) {
  return 5400 + level * 900;
}

export function build(course: number, level: number): Track {
  const theme = COURSES[course];
  const rand = seeded(course * 7919 + level * 104729 + 17);
  const segments: Segment[] = [];
  const length = lengthOf(level);
  const total = GRID + length + TAIL;
  const lastY = () => (segments.length ? segments[segments.length - 1].y2 : 0);
  const add = (curve: number, y: number) => {
    const index = segments.length;
    segments.push({ index, z: index * SEGMENT, y1: lastY(), y2: y, curve, props: [], p1: point(), p2: point(), clip: 0, fog: 0 });
  };
  const bend = (enter: number, hold: number, leave: number, curve: number, rise: number) => {
    const from = lastY();
    const to = from + rise * SEGMENT;
    const n = enter + hold + leave;
    for (let i = 0; i < enter; i++) add(easeIn(0, curve, i / enter), easeInOut(from, to, i / n));
    for (let i = 0; i < hold; i++) add(curve, easeInOut(from, to, (enter + i) / n));
    for (let i = 0; i < leave; i++) add(easeInOut(curve, 0, i / leave), easeInOut(from, to, (enter + hold + i) / n));
  };

  bend(0, GRID + 40, 0, 0, 0);
  while (segments.length < total) {
    const n = 15 + Math.floor(rand() * 40);
    const curve = rand() < 0.3 ? 0 : (rand() < 0.5 ? -1 : 1) * (1 + rand() * theme.bends);
    // Short sharp hills make crests a bike leaves the ground on; they pull back toward level so the road never climbs for good.
    const sharp = rand() < 0.25;
    const span = sharp ? 16 : n * 3;
    const want = rand() < 0.3 ? 0 : (rand() * 2 - 1) * theme.hills - (lastY() / SEGMENT) * 0.3;
    // No slope steeper than STEEP, so a crest throws a bike up, not into orbit.
    const rise = Math.max(-STEEP * span, Math.min(STEEP * span, want));
    if (sharp) bend(6, 4, 6, curve * 0.5, rise);
    else bend(n, n, n, curve, rise);
  }
  segments.length = total;

  for (const placing of theme.props)
    for (let i = GRID + 5; i < total; i++) {
      if (placing.every ? i % placing.every !== 0 : rand() >= (placing.chance ?? 0)) continue;
      const sides = placing.side ? [placing.side] : placing.every ? [-1, 1] : [rand() < 0.5 ? -1 : 1];
      for (const s of sides) {
        const at = placing.at[0] + rand() * (placing.at[1] - placing.at[0]);
        // A warning sign points the way the road is about to bend.
        const ahead = segments[Math.min(total - 1, i + 30)].curve;
        const look = placing.kind === "sign" ? (ahead > 0 ? 1 : 0) : Math.floor(rand() * (placing.looks ?? 1));
        segments[i].props.push({ kind: placing.kind, offset: s * at, look });
      }
    }
  segments[GRID].props.push({ kind: "arch", offset: 0, look: 0 });
  segments[GRID + length].props.push({ kind: "arch", offset: 0, look: 1 });
  return { course: theme, segments, startZ: GRID * SEGMENT, finishZ: (GRID + length) * SEGMENT };
}

/** How wide something of `px` art pixels stands, in road half-widths (art shows 0.16 pixels to a world unit beside your bike). */
export const span = (px: number) => px / 0.16 / ROAD;

export function solidOf(kind: PropKind) {
  return span(PROPS[kind].solid);
}
