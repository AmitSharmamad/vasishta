// The courses: each a road of segments laid end to end, with its bends and
// hills, the buildings or the cliff along its sides and what stands on its
// verges. Built once per race from the course's seed; the drawing projects
// the segments, the rules ask them where the road bends and what is solid.

export const SEGMENT = 200;
export const RUMBLE = 3;
/** Half the road's width; offsets across it are in these half-widths, the centre line at 0. */
export const ROAD = 2000;
/** How far out the buildings and the cliff stand. */
export const WALL = 1.75;
/** Segments of road behind the start line, where the grid lines up. */
export const GRID = 40;
/** Segments from the start line to the finish. */
export const LENGTH = 3600;
const TAIL = 320;

export type PropKind = "tree" | "pine" | "palm" | "cactus" | "lamp" | "sign" | "warn" | "bush" | "rock" | "post" | "board" | "arch" | "signal";

/** Each prop's art in pixels, how much bigger than its art it stands, and how
 *  wide (in art pixels) the part a bike can hit is; 0 rides through. */
export const PROPS: Record<PropKind, { w: number; h: number; mult: number; solid: number }> = {
  tree: { w: 40, h: 64, mult: 2.4, solid: 8 },
  pine: { w: 32, h: 72, mult: 2.4, solid: 6 },
  palm: { w: 48, h: 84, mult: 2.4, solid: 6 },
  cactus: { w: 28, h: 44, mult: 2.2, solid: 10 },
  lamp: { w: 20, h: 84, mult: 1.8, solid: 4 },
  sign: { w: 36, h: 52, mult: 1.8, solid: 4 },
  warn: { w: 26, h: 50, mult: 1.8, solid: 4 },
  bush: { w: 32, h: 16, mult: 1.8, solid: 0 },
  rock: { w: 36, h: 24, mult: 2.2, solid: 28 },
  post: { w: 6, h: 14, mult: 1.6, solid: 0 },
  board: { w: 84, h: 60, mult: 3, solid: 4 },
  arch: { w: 184, h: 64, mult: 4, solid: 0 },
  signal: { w: 24, h: 110, mult: 2.2, solid: 0 },
};

type Placing = { kind: PropKind; side: -1 | 0 | 1; at: [number, number]; every?: number; chance?: number; looks?: number };

export type Theme = {
  name: string;
  backdrop: "city" | "coast" | "valley" | "desert" | "night";
  sky: [string, string];
  fog: string;
  haze: number;
  ground: [string, string];
  verge: [string, string];
  vergeW: number;
  curb: [string, string] | null;
  road: [string, string];
  line: string;
  center: string;
  left: "block" | "cliff" | null;
  right: "block" | "cliff" | null;
  blocks: string[];
  windows: string;
  lit: string | null;
  props: Placing[];
  traffic: number;
  bends: number;
  hills: number;
  /** The fastest a bike goes off the tarmac, as a share of top speed. */
  offroad: number;
  night: boolean;
};

export const THEMES: Theme[] = [
  {
    name: "HARBOR CITY",
    backdrop: "city",
    sky: ["#5e9ad8", "#cfe2f0"],
    fog: "#c3d3e0",
    haze: 4,
    ground: ["#8e8f90", "#888989"],
    verge: ["#b3afa6", "#aba79e"],
    vergeW: WALL,
    curb: ["#e2ddd0", "#8a867c"],
    road: ["#5f6268", "#5b5e64"],
    line: "#ecebe4",
    center: "#e6b72a",
    left: "block",
    right: "block",
    blocks: ["#a0583a", "#bfa785", "#7d8b98", "#cdc4ae", "#8e4636", "#6d7480", "#b07a4e"],
    windows: "#2c3746",
    lit: null,
    props: [
      { kind: "lamp", side: 0, at: [1.22, 1.22], every: 8 },
      { kind: "tree", side: 0, at: [1.45, 1.55], chance: 0.05 },
      { kind: "sign", side: 1, at: [1.3, 1.3], chance: 0.008, looks: 3 },
    ],
    traffic: 16,
    bends: 3,
    hills: 20,
    offroad: 0.6,
    night: false,
  },
  {
    name: "COAST HIGHWAY",
    backdrop: "coast",
    sky: ["#3f88d6", "#d8ecf6"],
    fog: "#cfe3ee",
    haze: 4,
    ground: ["#2f74ad", "#2d70a8"],
    verge: ["#dbc792", "#d4c08b"],
    vergeW: 1.6,
    curb: ["#f2f2f2", "#c43a2e"],
    road: ["#64666a", "#606266"],
    line: "#efefe8",
    center: "#e6b72a",
    left: "cliff",
    right: null,
    blocks: ["#8c785f", "#81705a"],
    windows: "",
    lit: null,
    props: [
      { kind: "post", side: 1, at: [1.14, 1.14], every: 3 },
      { kind: "palm", side: 1, at: [1.35, 1.55], chance: 0.05 },
      { kind: "rock", side: -1, at: [1.35, 1.5], chance: 0.02 },
      { kind: "warn", side: 1, at: [1.3, 1.3], chance: 0.008 },
      { kind: "sign", side: 1, at: [1.25, 1.25], chance: 0.006, looks: 3 },
    ],
    traffic: 10,
    bends: 5,
    hills: 30,
    offroad: 0.35,
    night: false,
  },
  {
    name: "PINE VALLEY",
    backdrop: "valley",
    sky: ["#7fb4e6", "#e4efe9"],
    fog: "#d6e6e2",
    haze: 4.5,
    ground: ["#5a9a3e", "#548f39"],
    verge: ["#a3794c", "#9b7246"],
    vergeW: 1.3,
    curb: null,
    road: ["#66686c", "#626468"],
    line: "#efefe8",
    center: "#e6b72a",
    left: null,
    right: null,
    blocks: [],
    windows: "",
    lit: null,
    props: [
      { kind: "pine", side: 0, at: [1.4, 3.5], chance: 0.22 },
      { kind: "tree", side: 0, at: [1.5, 3], chance: 0.04 },
      { kind: "bush", side: 0, at: [1.2, 2.5], chance: 0.05 },
      { kind: "rock", side: 0, at: [1.4, 3], chance: 0.015 },
      { kind: "sign", side: 1, at: [1.35, 1.35], chance: 0.006, looks: 3 },
      { kind: "warn", side: 0, at: [1.4, 1.4], chance: 0.008 },
    ],
    traffic: 8,
    bends: 5,
    hills: 60,
    offroad: 0.35,
    night: false,
  },
  {
    name: "RED MESA",
    backdrop: "desert",
    sky: ["#e2864a", "#f7d9a2"],
    fog: "#f0d2a0",
    haze: 4,
    ground: ["#d8a96a", "#d1a262"],
    verge: ["#ece2c8", "#b8562e"],
    vergeW: 1.1,
    curb: null,
    road: ["#6c625a", "#685e56"],
    line: "#f2eee4",
    center: "#f0c040",
    left: null,
    right: null,
    blocks: [],
    windows: "",
    lit: null,
    props: [
      { kind: "cactus", side: 0, at: [1.3, 4], chance: 0.11 },
      { kind: "rock", side: 0, at: [1.3, 3.5], chance: 0.03 },
      { kind: "board", side: 1, at: [1.7, 1.7], every: 260, looks: 3 },
      { kind: "bush", side: 0, at: [1.2, 3], chance: 0.04 },
      { kind: "warn", side: 0, at: [1.3, 1.3], chance: 0.006 },
    ],
    traffic: 7,
    bends: 4,
    hills: 40,
    offroad: 0.35,
    night: false,
  },
  {
    name: "NEON NIGHT",
    backdrop: "night",
    sky: ["#04050d", "#1d1845"],
    fog: "#15132e",
    haze: 3.2,
    ground: ["#2b2b31", "#28282e"],
    verge: ["#3c3c45", "#38383f"],
    vergeW: WALL,
    curb: ["#77777e", "#2c2c32"],
    road: ["#26272c", "#232429"],
    line: "#c4c4ba",
    center: "#c89c22",
    left: "block",
    right: "block",
    blocks: ["#2d2b38", "#3b2f30", "#27313c", "#34343f", "#2f3630"],
    windows: "#171a24",
    lit: "#ffd774",
    props: [
      { kind: "lamp", side: 0, at: [1.22, 1.22], every: 8 },
      { kind: "sign", side: 1, at: [1.3, 1.3], chance: 0.01, looks: 3 },
    ],
    traffic: 12,
    bends: 3,
    hills: 25,
    offroad: 0.6,
    night: true,
  },
];

export type Point = { x: number; y: number; w: number; scale: number; cz: number };
export type Prop = { kind: PropKind; offset: number; look: number };
/** A stretch of building front or cliff face along one side of a segment. */
export type Wall = { h: number; face: string; end: string; trim: string; shop: string; first: boolean; windows: boolean; seed: number };
export type Segment = {
  index: number;
  z1: number;
  y1: number;
  y2: number;
  curve: number;
  props: Prop[];
  left: Wall | null;
  right: Wall | null;
  line: "start" | "finish" | null;
  /** Where the drawing projected the segment's near and far edges this frame. */
  p1: Point;
  p2: Point;
  clip: number;
  fog: number;
};
export type Track = { theme: Theme; segments: Segment[]; startZ: number; finishZ: number };

export function segmentAt(track: Track, z: number): Segment {
  const segments = track.segments;
  return segments[Math.max(0, Math.min(segments.length - 1, Math.floor(z / SEGMENT)))];
}

/** A colour lightened (k > 1) or darkened (k < 1). */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const part = (v: number) => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, "0");
  return `#${part(n >> 16)}${part((n >> 8) & 255)}${part(n & 255)}`;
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
const point = (): Point => ({ x: 0, y: 0, w: 0, scale: 0, cz: 0 });

export function build(level: number, round: number): Track {
  const theme = THEMES[level % THEMES.length];
  const rand = seeded(level * 7919 + round * 104729 + 17);
  const segments: Segment[] = [];
  const total = GRID + LENGTH + TAIL;
  const lastY = () => (segments.length ? segments[segments.length - 1].y2 : 0);
  const add = (curve: number, y: number) => {
    const index = segments.length;
    segments.push({ index, z1: index * SEGMENT, y1: lastY(), y2: y, curve, props: [], left: null, right: null, line: null, p1: point(), p2: point(), clip: 0, fog: 0 });
  };
  const bend = (enter: number, hold: number, leave: number, curve: number, rise: number) => {
    const from = lastY();
    const to = from + rise * SEGMENT;
    const n = enter + hold + leave;
    for (let i = 0; i < enter; i++) add(easeIn(0, curve, i / enter), easeInOut(from, to, i / n));
    for (let i = 0; i < hold; i++) add(curve, easeInOut(from, to, (enter + i) / n));
    for (let i = 0; i < leave; i++) add(easeInOut(curve, 0, i / leave), easeInOut(from, to, (enter + hold + i) / n));
  };

  bend(0, GRID + 30, 0, 0, 0);
  while (segments.length < total) {
    const n = 20 + Math.floor(rand() * 45);
    const curve = rand() < 0.3 ? 0 : (rand() < 0.5 ? -1 : 1) * (1 + rand() * theme.bends);
    // Hills pull back toward level ground, so the road never climbs for good.
    const rise = rand() < 0.4 ? 0 : (rand() * 2 - 1) * theme.hills - (lastY() / SEGMENT) * 0.25;
    bend(n, n, n, curve, rise);
  }
  segments.length = total;
  segments[GRID].line = "start";
  segments[GRID + LENGTH].line = "finish";

  for (const side of [-1, 1] as const) {
    const kind = side < 0 ? theme.left : theme.right;
    const key = side < 0 ? "left" : "right";
    if (!kind) continue;
    for (let i = 0; i < total; ) {
      if (kind === "cliff") {
        const face = theme.blocks[Math.floor(i / 6) % theme.blocks.length];
        const h = 2600 + Math.sin(i * 0.07) * 900 + Math.sin(i * 0.31) * 250;
        segments[i][key] = { h, face, end: shade(face, 0.8), trim: "#5d7d3a", shop: face, first: false, windows: false, seed: 0 };
        i++;
        continue;
      }
      const len = 6 + Math.floor(rand() * 16);
      const h = 1200 + Math.floor(rand() * 6) * 600;
      const face = theme.blocks[Math.floor(rand() * theme.blocks.length)];
      const wall: Wall = {
        h,
        face: side < 0 ? shade(face, 0.82) : face,
        end: shade(face, 0.62),
        trim: shade(face, 0.7),
        shop: shade(face, 0.5),
        first: true,
        windows: true,
        seed: Math.floor(rand() * 97),
      };
      for (let j = 0; j < len && i + j < total; j++) segments[i + j][key] = { ...wall, first: j === 0 };
      i += len;
      if (rand() < 0.35) i += 2 + Math.floor(rand() * 3);
    }
  }

  for (const placing of theme.props)
    for (let i = 0; i < total; i++) {
      if (placing.every ? i % placing.every !== 0 : rand() >= (placing.chance ?? 0)) continue;
      const sides = placing.side !== 0 ? [placing.side] : placing.every ? [-1, 1] : [rand() < 0.5 ? -1 : 1];
      for (const s of sides) {
        const at = placing.at[0] + rand() * (placing.at[1] - placing.at[0]);
        segments[i].props.push({ kind: placing.kind, offset: s * at, look: Math.floor(rand() * (placing.looks ?? 1)) });
      }
    }
  segments[GRID].props.push({ kind: "signal", offset: 1.3, look: 0 }, { kind: "signal", offset: -1.3, look: 0 });
  segments[GRID + LENGTH].props.push({ kind: "arch", offset: 0, look: 1 });

  return { theme, segments, startZ: GRID * SEGMENT, finishZ: (GRID + LENGTH) * SEGMENT };
}
