// The game's 8-bit art: tiles, the miner, the critters, bombs, fire, prizes
// and a blocky pixel font. Hand-drawn sprites are rows of letters, a letter
// per pixel and a dot for none, coloured by a palette; round and repeating
// things (bombs, fire, critters' bodies) are worked out pixel by pixel and
// get their black outline added. Everything is baked once into small
// canvases that the drawing copies from.
import type { Dir, Kind, Prize } from "./game";

type Grid = (string | null)[][];
type Palette = Record<string, string>;

export const NES = {
  black: "#000000",
  white: "#fcfcfc",
  grey: "#bcbcbc",
  dark: "#7c7c7c",
  field: "#10a010",
  shade: "#087808",
  red: "#d82800",
  orange: "#fc7400",
  yellow: "#fcbc3c",
  cream: "#fce4a0",
};

/** The miner's colours. */
const MINER: Palette = {
  K: NES.black,
  Y: "#fcbc3c", // hard hat
  y: "#c47c00", // its brim
  W: NES.white, // the lamp
  S: "#fcbcb0", // skin
  H: "#7c3c00", // hair
  B: "#0070ec", // overalls
  b: "#0038a8", // their shade
  R: "#a44000", // boots
};

// The miner, facing us: the head, then the body on each step.
const HEAD_DOWN = [
  ".....KKKKKK.....",
  "...KKYYYYYYKK...",
  "..KYYYYWWYYYYK..",
  "..KYYYYWWYYYYK..",
  ".KyyyyyyyyyyyyK.",
  ".KKSSSSSSSSSSKK.",
  "..KSSKSSSSKSSK..",
  "..KSSKSSSSKSSK..",
  "...KSSSSSSSSK...",
  "....KKSSSSKK....",
];
const HEAD_UP = [
  ".....KKKKKK.....",
  "...KKYYYYYYKK...",
  "..KYYYYYYYYYYK..",
  "..KYYYYYYYYYYK..",
  ".KyyyyyyyyyyyyK.",
  ".KKHHHHHHHHHHKK.",
  "..KHHHHHHHHHHK..",
  "..KHHHHHHHHHHK..",
  "...KHHHHHHHHK...",
  "....KKSSSSKK....",
];
const HEAD_RIGHT = [
  "....KKKKKK......",
  "..KKYYYYYYKK....",
  "..KYYYYYYYYWK...",
  "..KYYYYYYYYWK...",
  "..KyyyyyyyyyyyK.",
  "..KHHSSSSSSSKK..",
  "..KHSSSSSKSSK...",
  "..KHSSSSSKSSK...",
  "...KSSSSSSSSK...",
  "....KKSSSSKK....",
];
const BODY_FRONT = {
  stand: [
    "...KBBBBBBBBK...",
    "..KSBbBBBBbBSK..",
    "..KSKBBBBBBKSK..",
    "...KBBBBBBBBK...",
    "...KRRRKKRRRK...",
    "..KRRRRK.KRRRRK.",
  ],
  step: [
    "...KBBBBBBBBK...",
    "..KSBbBBBBbBSK..",
    "..KSKBBBBBBKSK..",
    "...KBBBKKBBBK...",
    "..KRRRK..KBBK...",
    "..KKKK...KRRRK..",
  ],
};
const BODY_SIDE = {
  stand: [
    "....KBBBBBBK....",
    "....KBBSSBBK....",
    "....KBBSSBBK....",
    "....KBBBBBBK....",
    "....KRRRRRK.....",
    "....KRRRRRRK....",
  ],
  step: [
    "....KBBBBBBK....",
    "...KSBBBBBBSK...",
    "....KBBBBBBK....",
    "...KBBBKKBBBK...",
    "..KRRRK..KRRRK..",
    "..KKKK....KKKK..",
  ],
};

/** The yard's tiles. */
const HARD = [
  "WWWWWWWWWWWWWWWG",
  "WWGGGGGGGGGGGGGD",
  "WGGGGGGGGGGGGGGD",
  "WGGGGGGGGGGGGGGD",
  "WGGGGGGGGGGGGGGD",
  "WGGGGGGGGGGGGGGD",
  "WGGGGGGGGGGGGGGD",
  "WGGGGGGGGGGGGGGD",
  "WGGGGGGGGGGGGGGD",
  "WGGGGGGGGGGGGGGD",
  "WGGGGGGGGGGGGGGD",
  "WGGGGGGGGGGGGGGD",
  "WGGGGGGGGGGGGGGD",
  "WGGGGGGGGGGGGGDK",
  "WGDDDDDDDDDDDDDK",
  "GDDDDDDDDDDDDDKK",
];
const BRICK_A = ["WWWWWWWDWWWWWWWD", "WGGGGGGDWGGGGGGD", "WGGGGGGDWGGGGGGD", "DDDDDDDKDDDDDDDK"];
const BRICK_B = ["WWWDWWWWWWWDWWWW", "GGGDWGGGGGGDWGGG", "GGGDWGGGGGGDWGGG", "DDDKDDDDDDDKDDDD"];
const BRICK = [...BRICK_A, ...BRICK_B, ...BRICK_A, ...BRICK_B];
const STONE: Palette = { W: NES.white, G: NES.grey, D: NES.dark, K: NES.black };
/** A crate on fire: the same bricks in the colours of embers. */
const EMBER: Palette = { W: NES.cream, G: NES.orange, D: NES.red, K: NES.black };

/** The glyphs on the prize tiles, 10 by 10, set on a framed tile. */
const PRIZE_ICON: Record<Prize, string[]> = {
  bomb: [
    "......YO..",
    ".....O..Y.",
    "....KK....",
    "..KKKKKK..",
    ".KWKKKKKK.",
    ".KWKKKKKK.",
    ".KKKKKKKK.",
    ".KKKKKKKK.",
    "..KKKKKK..",
    "...KKKK...",
  ],
  fire: [
    "....R.....",
    "....RR....",
    "...RORR...",
    "..RROORR..",
    "..ROOYOR..",
    ".RROYYORR.",
    ".ROYYWYOR.",
    ".ROYWWYOR.",
    "..ROYYOR..",
    "...RRRR...",
  ],
  speed: [
    "......YYY.",
    ".....YYY..",
    "....YYY...",
    "...YYYYYY.",
    "..YYYYYY..",
    "....YYY...",
    "...YYY....",
    "..YYY.....",
    ".YY.......",
    ".Y........",
  ],
};
const PRIZE_PALETTE: Palette = { K: NES.black, W: NES.white, Y: "#fcfc00", O: NES.orange, R: NES.red };
const PRIZE_TILE: Record<Prize, [string, string]> = {
  bomb: ["#0058f8", "#0000bc"],
  fire: ["#e40058", "#a80020"],
  speed: ["#00a844", "#005800"],
};

const FOE: Record<Kind, Palette> = {
  blob: { P: "#fc7460", p: "#d83c28", h: "#fcc4b0" },
  bat: { P: "#9878f8", p: "#6844fc", h: "#d8b8f8" },
  hunter: { P: "#f83800", p: "#a81000", h: "#fca044" },
  wisp: { P: "#a4e4fc", p: "#3cbcfc", h: NES.white },
};

export type Sprite = HTMLCanvasElement;
export type Art = {
  hard: Sprite;
  brick: Sprite;
  ember: Sprite;
  miner: Record<Dir, Sprite[]>;
  ghost: Sprite;
  foes: Record<Kind, Sprite[]>;
  flash: Record<Kind, Sprite>;
  bomb: Sprite[];
  /** Fire by shape, then by how big it burns (0 small to 3 full). */
  fire: Record<"core" | "h" | "v" | Dir, Sprite[]>;
  prizes: Record<Prize, Sprite>;
  hatch: Sprite;
  open: Sprite;
};

export function bake(): Art {
  const down = framesOf(HEAD_DOWN, BODY_FRONT, false);
  const up = framesOf(HEAD_UP, BODY_FRONT, false);
  const right = framesOf(HEAD_RIGHT, BODY_SIDE, false);
  const left = framesOf(HEAD_RIGHT, BODY_SIDE, true);
  const foes = { blob: blob(), bat: bat(), hunter: hunter(), wisp: wisp() };
  return {
    hard: canvas(rows(HARD), STONE),
    brick: canvas(rows(BRICK), STONE),
    ember: canvas(rows(BRICK), EMBER),
    miner: { down, up, right, left },
    ghost: silhouette(rows([...HEAD_DOWN, ...BODY_FRONT.stand]), MINER),
    foes: Object.fromEntries(Object.entries(foes).map(([kind, frames]) => [kind, frames.map((g) => canvas(g, { ...FOE[kind as Kind], K: NES.black, W: NES.white }))])) as Record<Kind, Sprite[]>,
    flash: Object.fromEntries(Object.entries(foes).map(([kind, frames]) => [kind, silhouette(frames[0], { ...FOE[kind as Kind], K: NES.black, W: NES.white })])) as Record<Kind, Sprite>,
    bomb: [5.4, 6, 6.6].map(bombGrid).map((g) => canvas(g, { K: NES.black, D: "#3c3c3c", W: NES.white, O: "#a44000", Y: "#fcfc00" })),
    fire: fireSet(),
    prizes: { bomb: prize("bomb"), fire: prize("fire"), speed: prize("speed") },
    hatch: hatch(false),
    open: hatch(true),
  };
}

/** A walk cycle of three frames (stand, step, stand, other step) from a head and a body. */
function framesOf(head: string[], body: { stand: string[]; step: string[] }, mirror: boolean): Sprite[] {
  const flip = (g: Grid) => g.map((row) => [...row].reverse());
  const stand = rows([...head, ...body.stand]);
  const step = rows([...head, ...body.step]);
  // The other step is the first seen in a mirror, with the head kept as it was.
  const other = [...rows(head), ...flip(rows(body.step))];
  const frames = [stand, step, stand, other].map((g) => (mirror ? flip(g) : g));
  return frames.map((g) => canvas(g, MINER));
}

function rows(lines: string[]): Grid {
  for (const line of lines) if (line.length !== lines[0].length) throw new Error(`fuse sprite row "${line}" is ${line.length} wide`);
  return lines.map((line) => [...line].map((c) => (c === "." ? null : c)));
}

function canvas(grid: Grid, palette: Palette): Sprite {
  const c = document.createElement("canvas");
  c.width = grid[0].length;
  c.height = grid.length;
  const ctx = c.getContext("2d")!;
  grid.forEach((line, y) =>
    line.forEach((letter, x) => {
      if (!letter) return;
      ctx.fillStyle = palette[letter] ?? letter;
      ctx.fillRect(x, y, 1, 1);
    }),
  );
  return c;
}

/** The same shape all in white, for a flash. */
function silhouette(grid: Grid, palette: Palette): Sprite {
  return canvas(
    grid.map((line) => line.map((c) => (c ? (c === "K" ? "K" : "W") : null))),
    { ...palette, K: NES.black, W: NES.white },
  );
}

/** Works a 16 by 16 sprite out pixel by pixel, then rings what was drawn in black. */
function shape(paint: (x: number, y: number) => string | null): Grid {
  const grid: Grid = [];
  for (let y = 0; y < 16; y++) {
    grid.push([]);
    for (let x = 0; x < 16; x++) grid[y].push(paint(x + 0.5, y + 0.5));
  }
  return outline(grid);
}

function outline(grid: Grid): Grid {
  return grid.map((line, y) =>
    line.map((c, x) => {
      if (c) return c;
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => grid[y + dy]?.[x + dx] && grid[y + dy][x + dx] !== "K");
      return near ? "K" : null;
    }),
  );
}

/** Pupils and whites at two eye positions. */
function eyes(grid: Grid, at: [number, number][], tall = 2) {
  for (const [x, y] of at) {
    for (let i = 0; i < tall; i++) {
      grid[y + i][x] = "W";
      grid[y + i][x + 1] = "K";
    }
  }
  return grid;
}

function blob(): Grid[] {
  return [0, 1].map((f) => {
    const g = shape((x, y) => {
      const top = 4 + f;
      const w = 6.4 + f * 0.6;
      if (y < top || y > 14.5) return null;
      const dy = (y - 11) / (11 - top + 0.5);
      if (y < 11 && Math.abs(x - 8) > w * Math.sqrt(Math.max(0, 1 - dy * dy))) return null;
      if (y >= 11 && Math.abs(x - 8) > w) return null;
      // A scalloped hem, rocking from frame to frame.
      if (y > 13.5 && Math.floor(x / 3 + f) % 2 === 0) return null;
      if (x < 6 && y < 8 + f && x > 4 && y > 5 + f) return "h";
      return y > 12 || x > 11.5 ? "p" : "P";
    });
    return eyes(g, [[5, 8 + f], [9, 8 + f]]);
  });
}

function bat(): Grid[] {
  return [0, 1].map((f) => {
    const g = shape((x, y) => {
      const body = (x - 8) ** 2 + (y - 8) ** 2 < 12.5;
      const ear = y > 3 && y < 6 && (Math.abs(x - 6) < 1 || Math.abs(x - 10) < 1);
      const dx = Math.abs(x - 8);
      // Wings up on one frame, down on the other.
      const tip = f === 0 ? 3 + (dx - 3) * -0.5 + 6 : 8 + (dx - 3) * 0.6;
      const wing = dx >= 3 && dx < 8 && y > tip - 2.2 && y < tip + 1.4 && !(y > tip && Math.floor(dx) % 2 === 1);
      if (body || ear) return y > 10 ? "p" : "P";
      if (wing) return "p";
      return null;
    });
    eyes(g, [[5, 7], [9, 7]], 1);
    g[10][7] = "W";
    g[10][8] = "W";
    return g;
  });
}

function hunter(): Grid[] {
  return [0, 1].map((f) => {
    const g = shape((x, y) => {
      const dx = x - 8;
      const dy = y - 8.5;
      const r = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx) + (f ? Math.PI / 8 : 0);
      const spike = 4.6 + 2.6 * Math.max(0, Math.cos(a * 4)) ** 3;
      if (r > spike) return null;
      if (r < 2.4 && dx < 0 && dy < 0) return "h";
      return r > 4.3 ? "p" : "P";
    });
    eyes(g, [[5, 8], [9, 8]]);
    // Cross brows.
    g[6][5] = "K";
    g[7][6] = "K";
    g[6][10] = "K";
    g[7][9] = "K";
    return g;
  });
}

function wisp(): Grid[] {
  return [0, 1].map((f) => {
    const g = shape((x, y) => {
      const dx = x - 8;
      if (y < 3 || y > 14.5) return null;
      if (y < 8 && dx * dx + (y - 8) ** 2 > 25) return null;
      if (Math.abs(dx) > 5) return null;
      // A wavy tail.
      if (y > 12.5 && Math.floor((x + f * 2) / 2) % 2 === 0) return null;
      if (dx < -1.5 && y < 7 && y > 4.5) return "h";
      return "P";
    });
    for (const [x, y] of [[5, 7], [6, 7], [5, 8], [6, 8], [9, 7], [10, 7], [9, 8], [10, 8]]) g[y][x] = "K";
    return g;
  });
}

/** A round bomb of radius r with a shine and its fuse. */
function bombGrid(r: number): Grid {
  const g = shape((x, y) => {
    const d = Math.hypot(x - 8, y - 9.5);
    if (d > r) return null;
    if (Math.hypot(x - 6, y - 7.5) < 1.3) return "W";
    if (d > r - 1.2 && x > 8 && y > 9.5) return "D";
    return "K";
  });
  g[Math.round(9.5 - r) - 1][9] = "O";
  g[Math.round(9.5 - r) - 2][10] = "O";
  g[Math.round(9.5 - r) - 3][11] = "Y";
  return g;
}

/** Fire in every shape at four sizes: white at its heart, then yellow, orange and red at its edge. */
function fireSet(): Art["fire"] {
  const widths = [2.5, 4, 5.6, 7.2];
  const set = {} as Art["fire"];
  const shapes: ("core" | "h" | "v" | Dir)[] = ["core", "h", "v", "up", "down", "left", "right"];
  for (const name of shapes) {
    set[name] = widths.map((w) => {
      const g: Grid = [];
      for (let y = 0; y < 16; y++) {
        g.push([]);
        for (let x = 0; x < 16; x++) {
          const px = x + 0.5;
          const py = y + 0.5;
          const across = Math.abs(py - 8);
          const down = Math.abs(px - 8);
          let d = Infinity;
          if (name === "core") d = Math.min(across, down);
          else if (name === "h") d = across;
          else if (name === "v") d = down;
          else {
            // An arm's end: a band from the side it came in by, rounded off before the far side.
            const tip = 15.5 - w;
            const along = name === "right" ? px : name === "left" ? 16 - px : name === "down" ? py : 16 - py;
            const side = name === "left" || name === "right" ? across : down;
            d = along <= tip ? side : Math.hypot(along - tip, side);
          }
          // A ragged edge, so it reads as fire rather than a tube.
          const e = d / w + (((x * 7 + y * 13) % 5) / 5 - 0.5) * 0.22;
          g[y].push(e >= 1 ? null : e < 0.3 ? "W" : e < 0.55 ? "Y" : e < 0.8 ? "O" : "R");
        }
      }
      return canvas(g, { W: NES.white, Y: "#fcfc80", O: "#fca044", R: NES.red });
    });
  }
  return set;
}

function prize(kind: Prize): Sprite {
  const [light, dark] = PRIZE_TILE[kind];
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = NES.black;
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = light;
  ctx.fillRect(1, 1, 14, 14);
  ctx.fillStyle = dark;
  ctx.fillRect(2, 2, 13, 13);
  ctx.fillStyle = light;
  ctx.fillRect(2, 2, 12, 12);
  ctx.fillStyle = dark;
  ctx.fillRect(3, 3, 10, 10);
  ctx.drawImage(canvas(rows(PRIZE_ICON[kind]), PRIZE_PALETTE), 3, 3);
  return c;
}

/** The way out: a riveted trapdoor, and the same with its lid off and a ladder going down. */
function hatch(open: boolean): Sprite {
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = NES.black;
  ctx.fillRect(1, 1, 14, 14);
  ctx.fillStyle = open ? NES.white : NES.grey;
  ctx.fillRect(2, 2, 12, 12);
  if (open) {
    ctx.fillStyle = NES.black;
    ctx.fillRect(3, 3, 10, 10);
    ctx.fillStyle = NES.yellow;
    ctx.fillRect(4, 3, 1, 10);
    ctx.fillRect(11, 3, 1, 10);
    for (let y = 4; y < 13; y += 3) ctx.fillRect(5, y, 6, 1);
  } else {
    ctx.fillStyle = NES.dark;
    for (let y = 5; y < 12; y += 3) ctx.fillRect(4, y, 8, 1);
    ctx.fillStyle = NES.white;
    for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]]) ctx.fillRect(x, y, 1, 1);
  }
  return c;
}

// The pixel font: five by seven, drawn a pixel wider for a bolder stroke.

const GLYPHS: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".####"],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  J: ["..###", "...#.", "...#.", "...#.", "#..#.", "#..#.", ".##.."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "#.#.#", ".#.#."],
  X: ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
  ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
  ",": [".....", ".....", ".....", ".....", ".##..", "..#..", ".#..."],
  "!": ["..#..", "..#..", "..#..", "..#..", "..#..", ".....", "..#.."],
  "-": [".....", ".....", ".....", ".###.", ".....", ".....", "....."],
  ":": [".....", "..#..", ".....", ".....", ".....", "..#..", "....."],
  "+": [".....", "..#..", "..#..", "#####", "..#..", "..#..", "....."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
};

/** Advance of one glyph, in pixels before scaling. */
export const GLYPH = 7;

/**
 * Writes a line in the pixel font: each glyph seven high, its strokes two
 * pixels wide, with a black drop shadow. `x` is the left edge, the middle
 * or the right edge as `align` says.
 */
export function write(ctx: CanvasRenderingContext2D, line: string, x: number, y: number, colour: string, align: "left" | "center" | "right" = "left", size = 1, shadow = true) {
  const text = line.toUpperCase();
  const width = (text.length * GLYPH - 1) * size;
  let left = Math.round(align === "left" ? x : align === "center" ? x - width / 2 : x - width);
  const top = Math.round(y);
  for (const char of text) {
    const glyph = GLYPHS[char] ?? GLYPHS[" "];
    for (const [paint, dx] of shadow ? ([[NES.black, size], [colour, 0]] as const) : ([[colour, 0]] as const)) {
      ctx.fillStyle = paint;
      glyph.forEach((row, gy) =>
        [...row].forEach((c, gx) => {
          if (c === "#") ctx.fillRect(left + gx * size + dx, top + gy * size + dx, size * 2, size);
        }),
      );
    }
    left += GLYPH * size;
  }
}
