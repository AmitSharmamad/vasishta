// The game's art, painted pixel by pixel at the size it shows when it stands
// beside your bike: the riders from behind in every lean and blow, the body
// flying and running back, the bike down and spinning, the traffic front and
// back, what stands by the road, the far hills and the clouds. A sprite is
// made the first time it is asked for and kept.
import { Paint, mirrored, shade, whiteOf, type Pt } from "./paint";

export type Look = { helmet: string; stripe: string; jacket: string; trim: string; pants: string; bike: string };
export type Weapon = "fist" | "club" | "chain";
export type Move = "wind" | "hit" | "kick";

const BOOT = "#1b1a20";
const TIRE = "#16151a";
const CHROME = "#c9cdd4";
const STEEL = "#6c7079";
const GLASS = "#2c3d4c";

/** The rider sheet: 64 wide, the tyre on the ground at (32, 58). */
export const RIDER_W = 64;
export const RIDER_H = 60;
const C = 32;

/** How far a rider leans at each of the five steps of lean, in radians. */
const LEANS = [-0.34, -0.17, 0, 0.17, 0.34];

function rider(look: Look, lean: number, move: Move | null, weapon: Weapon, cop: number) {
  const p = new Paint(RIDER_W, RIDER_H).turn(C, 58, LEANS[lean + 2]);
  const dark = shade(look.jacket, 0.62);
  const light = shade(look.jacket, 1.3);
  const body = look.bike;

  // The handlebars and mirrors, behind the rider.
  for (const s of [-1, 1]) {
    p.line([[C + s * 9, 30], [C + s * 17, 28]], 2, STEEL);
    p.line([[C + s * 15, 28], [C + s * 17, 21]], 1, STEEL);
    p.oval(C + s * 18, 20, 2.5, 2, "#9aa1aa");
    p.rect(C + s * 17 - 1.5, 27, 3, 3, BOOT);
  }
  // The fairing's flanks.
  for (const s of [-1, 1]) p.poly([[C + s * 15, 30], [C + s * 9, 30], [C + s * 9, 43], [C + s * 13, 40]], shade(body, s < 0 ? 0.8 : 0.62));
  // The legs, boots on the pegs, unless one is out kicking.
  for (const s of [-1, 1]) {
    if (move === "kick" && s < 0) {
      p.line([[C - 6, 40], [C - 16, 40], [C - 26, 37]], 5, look.pants);
      p.rect(C - 31, 33, 6, 7, BOOT);
      continue;
    }
    p.line([[C + s * 6, 40], [C + s * 12, 41], [C + s * 12, 48]], 5, look.pants);
    p.rect(C + s * 12 - 3, 47, 6, 5, BOOT);
  }
  // The tail: exhausts, the body, the lamp, the plate, the tyre.
  for (const s of [-1, 1]) {
    p.oval(C + s * 10, 50, 3.5, 2.6, CHROME);
    p.oval(C + s * 10, 50, 1.5, 1.2, "#2a2a30");
  }
  p.rect(C - 4, 46, 8, 12, TIRE);
  p.rect(C - 1, 48, 2, 8, "#34333a");
  p.poly([[C - 9, 38], [C + 9, 38], [C + 7, 47], [C - 7, 47]], body);
  p.rect(C - 8, 38, 16, 2, shade(body, 1.35));
  if (cop) {
    p.rect(C - 7, 41, 6, 3, cop === 1 ? "#ff2a2a" : "#6a1010");
    p.rect(C + 1, 41, 6, 3, cop === 2 ? "#3a7cff" : "#102050");
  } else {
    p.rect(C - 5, 42, 10, 3, "#d81e28");
    p.rect(C - 3, 42, 6, 1, "#ff8a8a");
  }
  p.rect(C - 3, 45, 6, 3, "#e6e2cc");
  // The seat and hips, the back, its stripe and its shading.
  p.poly([[C - 8, 35], [C + 8, 35], [C + 8, 42], [C - 8, 42]], look.pants);
  p.poly([[C - 11, 20], [C + 11, 20], [C + 9, 37], [C - 9, 37]], look.jacket);
  p.poly([[C + 6, 20], [C + 11, 20], [C + 9, 37], [C + 5, 37]], dark);
  p.rect(C - 9, 20, 6, 2, light);
  p.rect(C - 2, 21, 4, 15, look.trim);
  // The arms: the right always on its grip, the left on its grip or swinging.
  p.line([[C + 10, 22], [C + 14, 26], [C + 17, 28]], 4, look.jacket);
  p.oval(C + 17, 28, 2.5, 2.5, BOOT);
  const fist = leftArm(p, look, move, weapon);
  if (fist) p.oval(fist[0], fist[1], 3, 3, BOOT);
  // The helmet, with its stripe and a glint.
  p.oval(C, 16, 6.5, 6.5, look.helmet);
  p.rect(C - 1, 10, 2, 12, look.stripe);
  p.rect(C - 5, 20, 10, 2, shade(look.helmet, 0.7));
  p.oval(C - 3, 13, 1.5, 1.5, shade(look.helmet, 1.6));
  return p.outline().canvas;
}

/** Paints the left arm for the move, with any weapon, and answers where the fist is. */
function leftArm(p: Paint, look: Look, move: Move | null, weapon: Weapon): Pt | null {
  const arm = (pts: Pt[]) => p.line(pts, 4, look.jacket);
  if (move === "wind") {
    arm([[C - 10, 22], [C - 16, 16], [C - 14, 10]]);
    if (weapon === "club") p.line([[C - 14, 10], [C - 22, 1]], 3, "#7a4a22");
    if (weapon === "chain") p.line([[C - 14, 10], [C - 8, 4], [C - 2, 3], [C + 3, 6]], 2, "#a3a9b2");
    return [C - 14, 10];
  }
  if (move === "hit") {
    arm([[C - 10, 22], [C - 20, 21], [C - 27, 20]]);
    if (weapon === "club") p.line([[C - 28, 20], [C - 31, 34]], 3, "#7a4a22");
    if (weapon === "chain") p.line([[C - 28, 20], [C - 31, 26], [C - 29, 31], [C - 31, 36]], 2, "#a3a9b2");
    return [C - 28, 20];
  }
  arm([[C - 10, 22], [C - 14, 26], [C - 17, 28]]);
  return [C - 17, 28];
}

/** A rider in the air or on the ground: limbs out, turned by `angle`. */
function body(look: Look, angle: number) {
  const p = new Paint(36, 36).turn(18, 18, angle);
  p.line([[18, 18], [8, 12], [4, 6]], 4, look.jacket);
  p.line([[18, 18], [28, 13], [32, 8]], 4, look.jacket);
  p.oval(4, 6, 2.5, 2.5, BOOT);
  p.oval(32, 8, 2.5, 2.5, BOOT);
  p.line([[16, 24], [11, 30], [8, 34]], 5, look.pants);
  p.line([[20, 24], [26, 29], [30, 33]], 5, look.pants);
  p.rect(5, 31, 5, 4, BOOT);
  p.rect(28, 30, 5, 4, BOOT);
  p.oval(18, 19, 7, 8, look.jacket);
  p.rect(17, 13, 2, 12, look.trim);
  p.oval(18, 7, 5.5, 5.5, look.helmet);
  p.rect(17, 2, 2, 10, look.stripe);
  return p.outline().canvas;
}

/** A rider on foot from behind, running back to the bike. */
function runner(look: Look, frame: number) {
  const p = new Paint(26, 44);
  const step = frame % 2 ? 1 : -1;
  p.line([[11, 27], [10 - step * 2, 35], [10 - step, 41]], 5, look.pants);
  p.line([[15, 27], [16 + step * 2, 33 + step * 2], [16 + step, 38 + step * 2]], 5, look.pants);
  p.rect(7 - step, 39, 6, 4, BOOT);
  p.rect(13 + step, 36 + step * 2, 6, 4, BOOT);
  p.poly([[5, 12], [21, 12], [19, 28], [7, 28]], look.jacket);
  p.rect(12, 13, 2, 14, look.trim);
  p.line([[6, 14], [3, 20 + step * 3], [4, 25 + step * 3]], 4, look.jacket);
  p.line([[20, 14], [23, 20 - step * 3], [22, 25 - step * 3]], 4, look.jacket);
  p.oval(13, 7, 6, 6, look.helmet);
  p.rect(12, 1, 2, 12, look.stripe);
  return p.outline().canvas;
}

/** The bike on its side, seen side on, turned by `angle` as it cartwheels. */
function wreck(look: Look, angle: number) {
  const p = new Paint(56, 40).turn(28, 22, angle);
  for (const x of [13, 43]) {
    p.oval(x, 26, 8, 8, TIRE);
    p.oval(x, 26, 3, 3, STEEL);
  }
  p.line([[14, 24], [30, 25]], 2, CHROME);
  p.poly([[15, 18], [31, 15], [41, 19], [38, 23], [19, 24]], look.bike);
  p.poly([[24, 16], [33, 15], [37, 18], [26, 19]], shade(look.bike, 1.35));
  p.poly([[11, 16], [24, 15], [24, 18], [11, 19]], "#26252b");
  p.line([[40, 18], [43, 26]], 2, STEEL);
  p.line([[38, 15], [42, 11]], 2, STEEL);
  return p.outline().canvas;
}

/** Car shapes: how wide and tall each is, in pixels at your bike's distance. */
export const CAR_SIZES = [
  { w: 64, h: 40 },
  { w: 64, h: 44 },
  { w: 64, h: 54 },
  { w: 84, h: 86 },
];
export const CAR_COLORS = ["#d8d6cf", "#b3262a", "#2a5aa8", "#2f2f35", "#d9b235", "#3f7a4a", "#8c9199", "#7a3a8c"];

function lamps(p: Paint, y: number, h: number, w: number, front: boolean) {
  const lit = front ? "#fff4c4" : "#d81e28";
  p.rect(3, y, 10, h, lit);
  p.rect(w - 13, y, 10, h, lit);
  p.rect(4, y, 4, 1, front ? "#ffffff" : "#ff8a8a");
  p.rect(w - 12, y, 4, 1, front ? "#ffffff" : "#ff8a8a");
}

function car(kind: number, color: string, front: boolean) {
  const { w, h } = CAR_SIZES[kind];
  const p = new Paint(w, h);
  const dark = shade(color, 0.7);
  const light = shade(color, 1.3);
  const tires = (y: number, n = 1) => {
    p.rect(4, y, 9, h - y, TIRE);
    p.rect(w - 13, y, 9, h - y, TIRE);
    if (n > 1) {
      p.rect(14, y, 8, h - y, TIRE);
      p.rect(w - 22, y, 8, h - y, TIRE);
    }
  };
  if (kind === 0) {
    tires(31);
    p.poly([[1, 17], [w - 1, 17], [w - 1, 34], [1, 34]], color);
    p.rect(2, 17, w - 4, 2, light);
    p.poly([[10, 17], [16, 5], [48, 5], [54, 17]], dark);
    p.poly([[14, 16], [19, 7], [45, 7], [50, 16]], front ? "#5c7a92" : GLASS);
    p.poly([[22, 15], [27, 8], [30, 8], [25, 15]], "#8aa6bb");
    lamps(p, 21, 4, w, front);
    if (front) p.rect(20, 22, 24, 6, "#1a1a1e");
    else p.rect(27, 25, 10, 5, "#e6e2cc");
    p.rect(1, 31, w - 2, 4, front ? CHROME : "#38383e");
  } else if (kind === 1) {
    tires(35);
    p.poly([[1, 21], [w - 1, 21], [w - 1, 38], [1, 38]], color);
    p.rect(2, 21, w - 4, 2, light);
    p.poly([[12, 21], [16, 5], [48, 5], [52, 21]], dark);
    p.rect(18, 8, 28, 9, front ? "#5c7a92" : GLASS);
    lamps(p, 24, 6, w, front);
    if (front) p.rect(18, 26, 28, 7, "#1a1a1e");
    else p.rect(8, 29, w - 16, 1, dark);
    p.rect(1, 35, w - 2, 4, front ? CHROME : "#38383e");
  } else if (kind === 2) {
    tires(46);
    p.rect(2, 4, w - 4, 44, color);
    p.rect(3, 4, w - 6, 2, light);
    if (front) {
      p.poly([[6, 8], [w - 6, 8], [w - 4, 24], [4, 24]], "#5c7a92");
      p.rect(18, 32, 28, 8, "#1a1a1e");
    } else {
      p.rect(8, 10, 20, 14, GLASS);
      p.rect(w - 28, 10, 20, 14, GLASS);
      p.rect(31, 6, 2, 41, dark);
    }
    lamps(p, 30, 7, w, front);
    p.rect(1, 45, w - 2, 4, front ? CHROME : "#38383e");
  } else {
    tires(74, 2);
    if (front) {
      p.rect(10, 6, w - 20, 22, shade(color, 0.85));
      p.rect(8, 26, w - 16, 48, color);
      p.poly([[12, 30], [w - 12, 30], [w - 14, 46], [14, 46]], "#5c7a92");
      p.rect(26, 52, 32, 18, CHROME);
      for (let y = 54; y < 70; y += 3) p.rect(27, y, 30, 1, STEEL);
      lamps(p, 60, 6, w, true);
    } else {
      p.rect(2, 2, w - 4, 70, "#dcdcd6");
      for (let x = 8; x < w - 6; x += 6) p.rect(x, 4, 1, 66, "#bcbcb6");
      p.rect(w / 2 - 1, 2, 2, 70, "#8a8a86");
      p.rect(2, 66, w - 4, 4, "#38383e");
      lamps(p, 62, 4, w, false);
    }
  }
  return p.outline().canvas;
}

export type PropKind =
  | "pine" | "oak" | "palm" | "cactus" | "bush" | "rock" | "house" | "barn" | "tower" | "pole"
  | "lamp" | "sign" | "board" | "post" | "box" | "cow" | "arch" | "reed";

/** What stands by the road: its art's size, and how wide (in pixels) the part a bike can hit is; 0 rides through. */
export const PROPS: Record<PropKind, { w: number; h: number; solid: number }> = {
  pine: { w: 40, h: 80, solid: 8 },
  oak: { w: 60, h: 66, solid: 10 },
  palm: { w: 50, h: 84, solid: 6 },
  cactus: { w: 30, h: 52, solid: 12 },
  bush: { w: 34, h: 18, solid: 0 },
  rock: { w: 42, h: 28, solid: 36 },
  house: { w: 100, h: 74, solid: 96 },
  barn: { w: 108, h: 80, solid: 104 },
  tower: { w: 84, h: 170, solid: 84 },
  pole: { w: 26, h: 100, solid: 5 },
  lamp: { w: 26, h: 84, solid: 4 },
  sign: { w: 26, h: 44, solid: 3 },
  board: { w: 100, h: 70, solid: 6 },
  post: { w: 4, h: 14, solid: 0 },
  box: { w: 12, h: 22, solid: 3 },
  cow: { w: 38, h: 26, solid: 30 },
  arch: { w: 440, h: 100, solid: 0 },
  reed: { w: 18, h: 20, solid: 0 },
};

const ADS = ["FIZZ COLA", "MOTEL 9", "EAT AT RUBY'S", "GAS 2 MI", "GUNS N GRUB"];
const LEAF = ["#2f6b2a", "#3f8a35", "#5aa845"];

function prop(kind: PropKind, look: number): HTMLCanvasElement {
  const { w, h } = PROPS[kind];
  const p = new Paint(w, h);
  const mid = w / 2;
  if (kind === "pine") {
    p.rect(mid - 2, h - 12, 4, 12, "#5a3a1e");
    for (let i = 0; i < 4; i++) {
      const top = 2 + i * 16;
      const half = 8 + i * 4;
      p.poly([[mid, top], [mid + half, top + 24], [mid - half, top + 24]], i % 2 ? "#245a2a" : "#2c6a30");
      p.poly([[mid, top], [mid + half, top + 24], [mid + 2, top + 24]], "#1a4420");
    }
  } else if (kind === "oak") {
    p.rect(mid - 3, h - 22, 6, 22, "#5a3a1e");
    p.line([[mid, h - 18], [mid - 10, h - 30]], 3, "#5a3a1e");
    for (const [x, y, r] of [[mid - 14, 28, 14], [mid + 14, 26, 14], [mid, 18, 16], [mid - 6, 34, 13], [mid + 8, 36, 12]])
      p.oval(x, y, r, r * 0.85, LEAF[1]);
    for (const [x, y, r] of [[mid - 8, 14, 7], [mid + 10, 20, 6], [mid - 16, 24, 5]]) p.oval(x, y, r, r * 0.8, LEAF[2]);
    for (const [x, y, r] of [[mid + 16, 34, 7], [mid + 4, 42, 7]]) p.oval(x, y, r, r * 0.7, LEAF[0]);
  } else if (kind === "palm") {
    p.line([[mid, h], [mid + 2, h - 30], [mid - 2, h - 60], [mid + 1, 16]], 4, "#8a6a3a");
    for (let y = h - 6; y > 20; y -= 6) p.rect(mid - 2 + (y < h - 40 ? -1 : 1), y, 5, 1, "#6a4e28");
    for (const [x, y] of [[mid - 22, 30], [mid + 22, 28], [mid - 18, 10], [mid + 18, 8], [mid - 4, 4], [mid + 24, 18], [mid - 24, 18]])
      p.line([[mid + 1, 16], [(mid + x) / 2, Math.min(y, 16) - 4], [x, y]], 3, LEAF[1]);
  } else if (kind === "cactus") {
    p.oval(mid, 26, 6, 24, "#3f7a35");
    p.rect(mid - 6, 26, 12, 26, "#3f7a35");
    p.line([[mid - 6, 30], [mid - 12, 30], [mid - 12, 16]], 6, "#3f7a35");
    p.line([[mid + 6, 24], [mid + 12, 24], [mid + 12, 12]], 6, "#3f7a35");
    p.rect(mid - 1, 6, 2, 44, "#5a9c4a");
  } else if (kind === "bush") {
    p.oval(10, 12, 9, 7, LEAF[0]);
    p.oval(24, 11, 10, 8, LEAF[1]);
    p.oval(17, 8, 9, 7, LEAF[2]);
  } else if (kind === "rock") {
    p.poly([[2, h], [6, 10], [16, 2], [30, 4], [40, 14], [41, h]], "#8a837a");
    p.poly([[16, 2], [30, 4], [26, 12], [12, 12]], "#b0a99e");
    p.poly([[30, 4], [40, 14], [41, h], [30, h]], "#6a645c");
  } else if (kind === "house") {
    const walls = ["#e8dcc0", "#a8c8d8", "#e0b8a0"][look % 3];
    p.rect(6, 30, 88, 44, walls);
    p.poly([[0, 32], [20, 6], [80, 6], [100, 32]], "#8a2e24");
    p.rect(70, 0, 8, 14, "#7a5040");
    p.rect(44, 48, 12, 26, "#6a4028");
    for (const x of [14, 66]) {
      p.rect(x, 40, 18, 14, "#f0f0e8");
      p.rect(x + 2, 42, 14, 10, "#3a5468");
      p.rect(x + 8, 42, 2, 10, "#f0f0e8");
    }
  } else if (kind === "barn") {
    p.rect(6, 30, 96, 50, "#a8282a");
    p.poly([[2, 32], [14, 12], [54, 2], [94, 12], [106, 32]], "#4a3a34");
    p.rect(38, 44, 32, 36, "#f0ece0");
    p.rect(41, 47, 26, 30, "#8a1e20");
    p.line([[41, 47], [67, 77]], 2, "#f0ece0");
    p.line([[67, 47], [41, 77]], 2, "#f0ece0");
    p.rect(48, 22, 12, 10, "#f0ece0");
  } else if (kind === "tower") {
    const walls = ["#8a6a5a", "#6a7a8a", "#a89880", "#5a5a66"][look % 4];
    p.rect(2, 4, w - 4, h - 4, walls);
    p.rect(2, 4, w - 4, 3, shade(walls, 1.3));
    for (let y = 14; y < h - 30; y += 14)
      for (let x = 8; x < w - 12; x += 14) p.rect(x, y, 8, 9, (x * 7 + y * 3 + look) % 11 === 0 ? "#f2d27a" : "#2a3442");
    p.rect(20, h - 24, w - 40, 24, "#2a2a30");
    p.rect(14, h - 28, w - 28, 4, shade(walls, 0.7));
  } else if (kind === "pole") {
    p.rect(mid - 2, 6, 4, h - 6, "#6a4a2c");
    p.rect(1, 10, w - 2, 3, "#6a4a2c");
    for (const x of [3, mid - 1, w - 5]) p.rect(x, 7, 2, 3, "#d8e0e8");
  } else if (kind === "lamp") {
    p.rect(3, 10, 3, h - 10, "#5a5e66");
    p.line([[4, 11], [10, 4], [20, 4]], 2, "#5a5e66");
    p.rect(16, 3, 9, 4, "#3a3a40");
    p.rect(17, 7, 7, 2, "#fff0b0");
  } else if (kind === "sign") {
    p.rect(mid - 1, 22, 2, h - 22, "#8a8e96");
    p.poly([[mid, 0], [w - 1, 12], [mid, 24], [1, 12]], "#f2c418");
    const s = look ? 1 : -1;
    p.line([[mid - s * 6, 16], [mid - s * 6, 10], [mid + s * 5, 10]], 2, "#16151a");
    p.poly([[mid + s * 4, 6], [mid + s * 9, 10], [mid + s * 4, 14]], "#16151a");
  } else if (kind === "board") {
    p.rect(18, 40, 4, 30, "#6a4a2c");
    p.rect(w - 22, 40, 4, 30, "#6a4a2c");
    const ground = ["#f2e6c8", "#c83a2e", "#2a5aa8", "#f2c418", "#2f6b2a"][look % 5];
    p.rect(2, 2, w - 4, 42, "#3a2a20");
    p.rect(4, 4, w - 8, 38, ground);
    p.rect(4, 32, w - 8, 10, shade(ground, 0.8));
  } else if (kind === "post") {
    p.rect(0, 0, 4, h, "#f0f0e8");
    p.rect(0, 3, 4, 2, "#d81e28");
  } else if (kind === "box") {
    p.rect(mid - 1, 10, 2, 12, "#5a3a1e");
    p.rect(1, 2, w - 2, 9, "#3a5aa8");
    p.rect(w - 3, 0, 2, 5, "#d81e28");
  } else if (kind === "cow") {
    p.rect(4, 6, 26, 13, "#f0ece4");
    p.oval(12, 10, 5, 4, "#1a1a1e");
    p.oval(24, 14, 4, 3, "#1a1a1e");
    p.rect(30, 4, 8, 9, "#f0ece4");
    p.rect(34, 10, 4, 4, "#e8a0a0");
    for (const x of [6, 10, 24, 28]) p.rect(x, 19, 3, 7, "#f0ece4");
    p.line([[4, 8], [1, 16]], 1, "#1a1a1e");
  } else if (kind === "reed") {
    for (const [x, t] of [[3, 4], [7, 0], [11, 6], [15, 2]]) p.line([[x, h], [x + 1, t]], 2, look ? "#8a9a4a" : "#6a8a3a");
  } else {
    // The start and finish banner across the road, on two posts.
    p.rect(2, 10, 8, h - 10, "#5a5e66");
    p.rect(w - 10, 10, 8, h - 10, "#5a5e66");
    p.rect(0, 6, w, 30, look ? "#16151a" : "#c8262a");
    if (look)
      for (let x = 0; x < w; x += 10)
        for (let y = 0; y < 3; y++) p.rect(x + (y % 2) * 5, 8 + y * 9, 5, 9, "#f4f4f0");
  }
  const canvas = p.outline().canvas;
  if (kind === "board") stamp(canvas, ADS[look % ADS.length], w / 2, 26, look % 5 === 0 || look % 5 === 3 ? "#16151a" : "#f4f4f0");
  if (kind === "arch" && !look) stamp(canvas, "START", w / 2, 27, "#f4f4f0", 2);
  return canvas;
}

/** Plain letters painted onto a finished sprite (a billboard's words, the banner's). */
function stamp(canvas: HTMLCanvasElement, text: string, x: number, y: number, color: string, k = 1) {
  const g = canvas.getContext("2d")!;
  g.fillStyle = color;
  let at = Math.round(x - (text.length * 6 - 1) * k * 0.5);
  for (const ch of text) {
    const rows = GLYPH_ROWS[ch];
    if (rows) rows.forEach((row, ry) => [...row].forEach((c, rx) => c === "#" && g.fillRect(at + rx * k, y - 7 * k + ry * k, k, k)));
    at += 6 * k;
  }
}

/** The handful of letters the billboards and the banner need, as in font.ts. */
const GLYPH_ROWS: Record<string, string[]> = Object.fromEntries(
  Object.entries({
    A: ".###. #...# #...# ##### #...# #...# #...#",
    B: "####. #...# #...# ####. #...# #...# ####.",
    C: ".###. #...# #.... #.... #.... #...# .###.",
    E: "##### #.... #.... ####. #.... #.... #####",
    F: "##### #.... #.... ####. #.... #.... #....",
    G: ".###. #...# #.... #.### #...# #...# .####",
    I: ".###. ..#.. ..#.. ..#.. ..#.. ..#.. .###.",
    L: "#.... #.... #.... #.... #.... #.... #####",
    M: "#...# ##.## #.#.# #.#.# #...# #...# #...#",
    N: "#...# #...# ##..# #.#.# #..## #...# #...#",
    O: ".###. #...# #...# #...# #...# #...# .###.",
    R: "####. #...# #...# ####. #.#.. #..#. #...#",
    S: ".#### #.... #.... .###. ....# ....# ####.",
    T: "##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..",
    U: "#...# #...# #...# #...# #...# #...# .###.",
    Y: "#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..",
    Z: "##### ....# ...#. ..#.. .#... #.... #####",
    "2": ".###. #...# ....# ...#. ..#.. .#... #####",
    "9": ".###. #...# #...# .#### ....# ...#. .##..",
    "'": "..#.. ..#.. .#... ..... ..... ..... .....",
  }).map(([ch, rows]) => [ch, rows.split(" ")]),
);

export type Backdrop = "coast" | "forest" | "desert" | "city" | "farm";
export const BACK_W = 640;
export const BACK_H = 90;

/** The far hills, mountains or skyline along the horizon, a strip that wraps round. */
function backdrop(kind: Backdrop) {
  const p = new Paint(BACK_W, BACK_H);
  const ridge = (base: number, amp: number, seed: number, color: string, cap?: string) => {
    const pts: Pt[] = [[0, BACK_H]];
    for (let x = 0; x <= BACK_W; x += 8) {
      const t = (x / BACK_W) * Math.PI * 2;
      pts.push([x, base - amp * (0.55 + 0.3 * Math.sin(t * 2 + seed) + 0.15 * Math.sin(t * 7 + seed * 3) + 0.1 * Math.sin(t * 13 + seed))]);
    }
    pts.push([BACK_W, BACK_H]);
    p.poly(pts, color);
    if (cap)
      for (let i = 1; i < pts.length - 2; i++)
        if (pts[i][1] < base - amp * 0.75) p.poly([[pts[i][0] - 6, pts[i][1] + 5], [pts[i][0], pts[i][1]], [pts[i][0] + 6, pts[i][1] + 5]], cap);
  };
  if (kind === "coast") {
    ridge(80, 40, 1, "#7d93a8");
    ridge(88, 22, 4, "#5e7a5a");
    p.rect(0, 84, BACK_W, 6, "#3f78b0");
  } else if (kind === "forest") {
    ridge(78, 60, 2, "#7a8cae", "#eef2f6");
    ridge(86, 26, 5, "#3e5a48");
    for (let x = 0; x < BACK_W; x += 5) {
      const t = 6 + ((x * 13) % 9);
      p.poly([[x, BACK_H], [x + 2.5, BACK_H - t - 4], [x + 5, BACK_H]], "#244232");
    }
  } else if (kind === "desert") {
    ridge(84, 30, 3, "#b89cb4");
    for (const [x, w, top] of [[40, 90, 40], [210, 60, 52], [330, 120, 34], [520, 80, 48]]) {
      p.poly([[x, BACK_H], [x + 8, top], [x + w - 8, top], [x + w, BACK_H]], "#b8583a");
      p.rect(x + 8, top, w - 16, 4, "#d8784a");
    }
  } else if (kind === "city") {
    ridge(86, 20, 6, "#8a96a8");
    for (let x = 0; x < BACK_W; ) {
      const w = 16 + ((x * 17) % 26);
      const top = 20 + ((x * 31) % 50);
      p.rect(x, top, w - 2, BACK_H - top, (x / 8) % 2 ? "#5a6478" : "#4a5468");
      for (let y = top + 4; y < BACK_H - 4; y += 6)
        for (let wx = x + 3; wx < x + w - 5; wx += 5) if ((wx * 7 + y * 13) % 5 === 0) p.rect(wx, y, 2, 2, "#cfd8e4");
      x += w;
    }
  } else {
    ridge(80, 34, 7, "#8aa0b8");
    ridge(88, 18, 3, "#6a9a4a");
    ridge(90, 8, 9, "#5a8a3e");
  }
  return p.canvas;
}

function cloud() {
  const p = new Paint(64, 22);
  for (const [x, y, rx, ry] of [[16, 14, 12, 7], [32, 10, 14, 9], [48, 14, 12, 7], [30, 16, 22, 5]]) p.oval(x, y, rx, ry, "#ffffff");
  p.rect(10, 17, 46, 3, "#e2e8f0");
  return p.canvas;
}

export const LOOKS: Look[] = [
  { helmet: "#f2c418", stripe: "#16151a", jacket: "#c22630", trim: "#f0ead8", pants: "#1e2536", bike: "#c0161d" },
  { helmet: "#ececec", stripe: "#2e8b3c", jacket: "#2e8b3c", trim: "#d8e86a", pants: "#2a2a2e", bike: "#1f6e2d" },
  { helmet: "#f28ac2", stripe: "#ffffff", jacket: "#7a3cb2", trim: "#f2a2d0", pants: "#1c1c2a", bike: "#5a2a8a" },
  { helmet: "#262626", stripe: "#c9a26a", jacket: "#6b4424", trim: "#c9a26a", pants: "#3a3a44", bike: "#2a2a2e" },
  { helmet: "#f08a24", stripe: "#16151a", jacket: "#1f8b8b", trim: "#f0f0f0", pants: "#23303a", bike: "#e0e0e0" },
  { helmet: "#c42a2a", stripe: "#f0f0f0", jacket: "#2a2a32", trim: "#c42a2a", pants: "#141418", bike: "#3a3a42" },
  { helmet: "#e6e6e6", stripe: "#3b60aa", jacket: "#3b60aa", trim: "#e6e6e6", pants: "#2a3550", bike: "#2c4c8c" },
  { helmet: "#2a2a2a", stripe: "#e0b81f", jacket: "#e0b81f", trim: "#16151a", pants: "#2a2a2a", bike: "#e0b81f" },
  { helmet: "#8adcf2", stripe: "#16151a", jacket: "#e8e2d4", trim: "#3a7c8a", pants: "#4a3a2a", bike: "#3a7c8a" },
  { helmet: "#9a3a2a", stripe: "#f2c418", jacket: "#3a2a22", trim: "#f2c418", pants: "#2a2a2e", bike: "#9a3a2a" },
  { helmet: "#f4f4f4", stripe: "#1d2a58", jacket: "#1d2a58", trim: "#e8e8e8", pants: "#1d2a58", bike: "#efefef" },
  { helmet: "#f2c418", stripe: "#16151a", jacket: "#c22630", trim: "#f0ead8", pants: "#1e2536", bike: "#1d5fb5" },
  { helmet: "#f2c418", stripe: "#16151a", jacket: "#c22630", trim: "#f0ead8", pants: "#1e2536", bike: "#1c1c22" },
  { helmet: "#f2c418", stripe: "#16151a", jacket: "#c22630", trim: "#f0ead8", pants: "#1e2536", bike: "#e8e8e0" },
];
/** The law's look: after the pack, before you on the shop's other bikes. */
export const COP = 10;

export type Art = {
  /** A rider at one of five leans (-2 to 2), or mid blow on one side, the law with its lamps lit 1 or 2. */
  rider: (look: number, lean: number, move: Move | null, side: -1 | 1, weapon: Weapon, cop?: number) => HTMLCanvasElement;
  body: (look: number, frame: number) => HTMLCanvasElement;
  lying: (look: number) => HTMLCanvasElement;
  runner: (look: number, frame: number) => HTMLCanvasElement;
  wreck: (look: number, frame: number) => HTMLCanvasElement;
  white: (img: HTMLCanvasElement) => HTMLCanvasElement;
  car: (kind: number, color: number, front: boolean) => HTMLCanvasElement;
  prop: (kind: PropKind, look: number) => HTMLCanvasElement;
  backdrop: (kind: Backdrop) => HTMLCanvasElement;
  cloud: HTMLCanvasElement;
};

export function bake(): Art {
  const kept = new Map<string, HTMLCanvasElement>();
  const once = (key: string, make: () => HTMLCanvasElement) => {
    const done = kept.get(key);
    if (done) return done;
    const made = make();
    kept.set(key, made);
    return made;
  };
  const whites = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
  return {
    rider: (look, lean, move, side, weapon, cop = 0) =>
      once(`r${look},${lean},${move},${side},${weapon},${cop}`, () => {
        if (move && side > 0) return mirrored(rider(LOOKS[look], -lean, move, weapon, cop));
        return rider(LOOKS[look], lean, move, weapon, cop);
      }),
    body: (look, frame) => once(`b${look},${frame % 8}`, () => body(LOOKS[look], ((frame % 8) * Math.PI) / 4)),
    lying: (look) => once(`l${look}`, () => body(LOOKS[look], Math.PI / 2)),
    runner: (look, frame) => once(`u${look},${frame % 2}`, () => runner(LOOKS[look], frame)),
    wreck: (look, frame) => once(`w${look},${frame % 8}`, () => wreck(LOOKS[look], ((frame % 8) * Math.PI) / 4)),
    white: (img) => {
      const done = whites.get(img);
      if (done) return done;
      const made = whiteOf(img);
      whites.set(img, made);
      return made;
    },
    car: (kind, color, front) => once(`c${kind},${color},${front}`, () => car(kind, CAR_COLORS[color], front)),
    prop: (kind, look) => once(`p${kind},${look}`, () => prop(kind, look)),
    backdrop: (kind) => once(`k${kind}`, () => backdrop(kind)),
    cloud: cloud(),
  };
}
