// The game's art, drawn in code as shaded shapes: the riders from behind in
// each of their poses, the body tumbling and running back, the fallen bike,
// the traffic front and back, what stands by the road, the skylines and the
// clouds. Each sprite is laid out in art units (the sizes game.ts and road.ts
// measure with) and baked at BAKE pixels to the unit, so it stays sharp when
// the drawing scales it up. The riders are baked as they are first needed.
import { PROPS, THEMES, seeded, shade, type PropKind, type Theme } from "./road";
import { CARS, CAR_COLORS, COP_LOOK, type Pose } from "./game";

/** Pixels baked per art unit. */
export const BAKE = 3;

export type Look = { jacket: string; shade: string; accent: string; helmet: string; stripe: string; pants: string; bike: string };

/** You first, then the pack in the order game.ts names them, then the law, then you on the shop's two other bikes. */
export const LOOKS: Look[] = [
  { jacket: "#c22630", shade: "#6e0f16", accent: "#efe9dc", helmet: "#f2c418", stripe: "#1b1b1b", pants: "#1e2536", bike: "#c0161d" },
  { jacket: "#2e8b3c", shade: "#164a1f", accent: "#d8e86a", helmet: "#ececec", stripe: "#2e8b3c", pants: "#2a2a2a", bike: "#1f6e2d" },
  { jacket: "#7a3cb2", shade: "#3e1c62", accent: "#f2a2d0", helmet: "#f28ac2", stripe: "#ffffff", pants: "#1c1c2a", bike: "#5a2a8a" },
  { jacket: "#6b4424", shade: "#3a220e", accent: "#c9a26a", helmet: "#262626", stripe: "#c9a26a", pants: "#3a3a44", bike: "#2a2a2a" },
  { jacket: "#1f8b8b", shade: "#0f4a4a", accent: "#f0f0f0", helmet: "#f08a24", stripe: "#1b1b1b", pants: "#23303a", bike: "#e0e0e0" },
  { jacket: "#2a2a32", shade: "#101014", accent: "#c42a2a", helmet: "#c42a2a", stripe: "#f0f0f0", pants: "#141418", bike: "#3a3a42" },
  { jacket: "#3b60aa", shade: "#1c3266", accent: "#e6e6e6", helmet: "#e6e6e6", stripe: "#3b60aa", pants: "#2a3550", bike: "#2c4c8c" },
  { jacket: "#e0b81f", shade: "#7a600a", accent: "#1b1b1b", helmet: "#2a2a2a", stripe: "#e0b81f", pants: "#2a2a2a", bike: "#e0b81f" },
  { jacket: "#1d2a58", shade: "#0b1230", accent: "#e8e8e8", helmet: "#f4f4f4", stripe: "#1d2a58", pants: "#1d2a58", bike: "#efefef" },
  { jacket: "#c22630", shade: "#6e0f16", accent: "#efe9dc", helmet: "#f2c418", stripe: "#1b1b1b", pants: "#1e2536", bike: "#1d5fb5" },
  { jacket: "#c22630", shade: "#6e0f16", accent: "#efe9dc", helmet: "#f2c418", stripe: "#1b1b1b", pants: "#1e2536", bike: "#1c1c22" },
];

export type Art = {
  rider: (look: number, pose: Pose, flash: boolean) => HTMLCanvasElement;
  tumble: (look: number, frame: number) => HTMLCanvasElement;
  runner: (look: number, frame: number) => HTMLCanvasElement;
  /** The bike down: lying still (frame 0), or flipping end over end through four quarter turns. */
  fallen: (look: number, frame: number) => HTMLCanvasElement;
  /** A sprite as a white silhouette, for the frame a blow lands. */
  flash: (img: HTMLCanvasElement) => HTMLCanvasElement;
  /** By kind, then back (0) or front (1), then colour. */
  cars: HTMLCanvasElement[][][];
  props: Record<PropKind, HTMLCanvasElement[]>;
  backdrops: Record<Theme["backdrop"], HTMLCanvasElement>;
  clouds: HTMLCanvasElement;
};

type G = CanvasRenderingContext2D;
type Stops = [number, string][];
type At = [number, number];

const OUT = "rgba(0,0,0,0.55)";
const TAU = Math.PI * 2;

function surface(w: number, h: number): [HTMLCanvasElement, G] {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w * BAKE);
  canvas.height = Math.ceil(h * BAKE);
  const g = canvas.getContext("2d")!;
  g.scale(BAKE, BAKE);
  g.lineJoin = "round";
  g.lineCap = "round";
  return [canvas, g];
}

function vgrad(g: G, y0: number, y1: number, stops: Stops) {
  const grad = g.createLinearGradient(0, y0, 0, y1);
  for (const [at, color] of stops) grad.addColorStop(at, color);
  return grad;
}

function hgrad(g: G, x0: number, x1: number, stops: Stops) {
  const grad = g.createLinearGradient(x0, 0, x1, 0);
  for (const [at, color] of stops) grad.addColorStop(at, color);
  return grad;
}

function rr(g: G, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

/** Fill the current path and outline it. */
function solid(g: G, fill: string | CanvasGradient, line = 0.7) {
  g.fillStyle = fill;
  g.fill();
  if (line) {
    g.lineWidth = line;
    g.strokeStyle = OUT;
    g.stroke();
  }
}

/** A limb: a rounded stroke through the joints, outlined, with a light edge along the top. */
function limb(g: G, joints: At[], width: number, color: string) {
  const path = () => {
    g.beginPath();
    g.moveTo(joints[0][0], joints[0][1]);
    for (const [x, y] of joints.slice(1)) g.lineTo(x, y);
  };
  path();
  g.lineWidth = width + 1.2;
  g.strokeStyle = OUT;
  g.stroke();
  path();
  g.lineWidth = width;
  g.strokeStyle = color;
  g.stroke();
  g.save();
  g.translate(-width * 0.18, -width * 0.22);
  path();
  g.lineWidth = width * 0.3;
  g.strokeStyle = "rgba(255,255,255,0.16)";
  g.stroke();
  g.restore();
}

/** A shaded ball, lit from the top left. */
function ball(g: G, x: number, y: number, r: number, color: string, outline = true) {
  const grad = g.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.08, x, y, r * 1.05);
  grad.addColorStop(0, shade(color, 1.7));
  grad.addColorStop(0.45, color);
  grad.addColorStop(1, shade(color, 0.5));
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  solid(g, grad, outline ? 0.6 : 0);
}

const CHROME: Stops = [[0, "#6d747c"], [0.35, "#f4f7f9"], [0.6, "#9aa2aa"], [1, "#596068"]];
const GLOVE = "#1c1c1e";
const BOOT = "#141416";

const RW = 80;
const RH = 60;

/** A rider from behind, the bike's rear wheel on the ground at the foot. `light` is the law's lightbar, or null. */
function riderBack(look: Look, pose: Pose, light: boolean | null) {
  const [canvas, g] = surface(RW, RH);
  const cx = 40;
  const gy = 58;
  const at = (s: number, x: number) => cx + s * x;
  const lean = pose === "leanL" ? -1 : pose === "leanR" ? 1 : 0;
  if (lean) {
    g.translate(cx, gy);
    g.rotate(lean * 0.2);
    g.translate(-cx, -gy);
  }
  const bike = look.bike;
  const lit = shade(bike, 1.45);
  const dark = shade(bike, 0.45);

  rr(g, cx - 4.5, 41, 9, 17, 4);
  solid(g, vgrad(g, 41, 58, [[0, "#3c3c3c"], [0.5, "#161616"], [1, "#050505"]]));
  rr(g, cx - 2.6, 43, 1.4, 12, 0.7);
  solid(g, "rgba(255,255,255,0.2)", 0);

  for (const s of [-1, 1]) {
    rr(g, at(s, 13) - 3, 38.5, 6, 6.5, 3);
    solid(g, hgrad(g, at(s, 13) - 3, at(s, 13) + 3, CHROME));
    g.beginPath();
    g.ellipse(at(s, 13), 43.4, 1.8, 1.2, 0, 0, TAU);
    solid(g, "#1a1a1a", 0);
    g.beginPath();
    g.moveTo(at(s, 6), 27);
    g.quadraticCurveTo(at(s, 16.5), 28, at(s, 15.5), 36);
    g.lineTo(at(s, 11), 41);
    g.lineTo(at(s, 6), 40);
    g.closePath();
    solid(g, vgrad(g, 27, 41, [[0, lit], [0.45, bike], [1, dark]]));
  }
  g.beginPath();
  g.moveTo(cx - 9, 34);
  g.lineTo(cx + 9, 34);
  g.lineTo(cx + 6.5, 43);
  g.lineTo(cx - 6.5, 43);
  g.closePath();
  solid(g, vgrad(g, 34, 43, [[0, lit], [0.5, bike], [1, dark]]));
  rr(g, cx - 5.5, 35.4, 11, 3, 1.5);
  g.shadowColor = "#ff2a1a";
  g.shadowBlur = 3 * BAKE;
  solid(g, vgrad(g, 35.4, 38.4, [[0, "#ff8a7a"], [0.5, "#ff2a1a"], [1, "#a00000"]]), 0);
  g.shadowBlur = 0;
  rr(g, cx - 3.5, 39.6, 7, 3, 0.6);
  solid(g, "#ece7d3", 0.5);
  if (light !== null)
    for (const s of [-1, 1]) {
      const on = s < 0 ? light : !light;
      const color = s < 0 ? "#4f86ff" : "#ff3a3a";
      rr(g, at(s, 9) - 2.5, 31, 5, 3, 1);
      g.shadowColor = color;
      g.shadowBlur = on ? 5 * BAKE : 0;
      solid(g, on ? color : shade(color, 0.3), 0.4);
      g.shadowBlur = 0;
    }
  rr(g, cx - 8, 28.5, 16, 5, 2.5);
  solid(g, vgrad(g, 28.5, 33.5, [[0, "#454545"], [1, "#0e0e0e"]]));

  for (const s of [-1, 1]) {
    if (pose === (s < 0 ? "kickL" : "kickR")) {
      limb(g, [[at(s, 6), 27], [at(s, 16), 30], [at(s, 27), 28.5]], 5.5, look.pants);
      g.beginPath();
      g.ellipse(at(s, 29), 28.4, 3.2, 2.7, 0, 0, TAU);
      solid(g, vgrad(g, 25.7, 31.1, [[0, "#4a4a4a"], [1, BOOT]]));
      continue;
    }
    limb(g, [[at(s, 6), 27], [at(s, 13.5), 31.5], [at(s, 12), 40]], 5.5, look.pants);
    rr(g, at(s, 12) - 3, 39.5, 6, 4, 1.8);
    solid(g, vgrad(g, 39.5, 43.5, [[0, "#4a4a4a"], [1, BOOT]]));
  }

  const torso = () => {
    g.beginPath();
    g.moveTo(cx - 11, 14);
    g.bezierCurveTo(cx - 13.5, 20, cx - 10.5, 26, cx - 8.5, 30.5);
    g.lineTo(cx + 8.5, 30.5);
    g.bezierCurveTo(cx + 10.5, 26, cx + 13.5, 20, cx + 11, 14);
    g.quadraticCurveTo(cx, 10.5, cx - 11, 14);
    g.closePath();
  };
  torso();
  solid(g, hgrad(g, cx - 12, cx + 12, [[0, look.shade], [0.3, look.jacket], [0.48, shade(look.jacket, 1.3)], [0.7, look.jacket], [1, look.shade]]));
  g.save();
  torso();
  g.clip();
  g.fillStyle = look.accent;
  g.fillRect(cx - 6.2, 11, 2.4, 20);
  g.fillRect(cx + 3.8, 11, 2.4, 20);
  g.fillStyle = vgrad(g, 11, 31, [[0, "rgba(255,255,255,0.18)"], [0.4, "rgba(255,255,255,0)"], [1, "rgba(0,0,0,0.25)"]]);
  g.fillRect(cx - 14, 10, 28, 22);
  g.restore();
  rr(g, cx - 9, 28.8, 18, 2.4, 1);
  solid(g, look.shade, 0.4);

  for (const s of [-1, 1]) {
    const hand = s < 0 ? "L" : "R";
    const striking = pose === `punch${hand}` || pose === `club${hand}` || pose === `pipe${hand}`;
    g.lineWidth = 1.7;
    g.strokeStyle = "#4a4d52";
    g.beginPath();
    g.moveTo(at(s, 8), 27.6);
    g.lineTo(at(s, 20), 27);
    g.stroke();
    g.lineWidth = 0.6;
    g.strokeStyle = "#3a3d42";
    g.beginPath();
    g.moveTo(at(s, 17), 26.5);
    g.lineTo(at(s, 19.5), 19.5);
    g.stroke();
    g.beginPath();
    g.ellipse(at(s, 20), 18.2, 2.8, 1.9, s * 0.2, 0, TAU);
    solid(g, vgrad(g, 16.3, 20.1, [[0, "#9fb4c8"], [0.5, "#2a2e34"], [1, "#121418"]]), 0.5);
    if (!striking) {
      limb(g, [[at(s, 10), 15.5], [at(s, 14.5), 21], [at(s, 15.5), 26.5]], 4.6, look.jacket);
      ball(g, at(s, 16), 27.2, 2.4, GLOVE);
      continue;
    }
    if (pose.startsWith("punch")) {
      limb(g, [[at(s, 10), 15.5], [at(s, 18), 14], [at(s, 25), 13.5]], 4.6, look.jacket);
      ball(g, at(s, 27), 13.5, 3, GLOVE);
      continue;
    }
    limb(g, [[at(s, 10), 15.5], [at(s, 17), 14], [at(s, 22), 13]], 4.6, look.jacket);
    const club = pose.startsWith("club");
    const tip: At = club ? [at(s, 31), 1.5] : [at(s, 34), 1];
    g.beginPath();
    g.moveTo(at(s, 23), 14);
    g.lineTo(tip[0], tip[1]);
    g.lineWidth = club ? 3.6 : 2.6;
    g.strokeStyle = OUT;
    g.stroke();
    g.lineWidth = club ? 2.8 : 1.9;
    g.strokeStyle = club ? "#8f5a2c" : "#b4bcc4";
    g.stroke();
    g.lineWidth = club ? 0.9 : 0.6;
    g.strokeStyle = club ? "#c08a50" : "#f2f6f8";
    g.stroke();
    ball(g, at(s, 23), 13.6, 2.8, GLOVE);
  }

  rr(g, cx - 3, 10.5, 6, 4, 1.5);
  solid(g, "#1c1c1c", 0);
  const helmet = () => {
    g.beginPath();
    g.ellipse(cx, 7.6, 7.6, 7.8, 0, 0, TAU);
  };
  helmet();
  const shine = g.createRadialGradient(cx - 3, 3.8, 0.4, cx, 7.6, 8.6);
  shine.addColorStop(0, "#ffffff");
  shine.addColorStop(0.18, shade(look.helmet, 1.35));
  shine.addColorStop(0.6, look.helmet);
  shine.addColorStop(1, shade(look.helmet, 0.4));
  solid(g, shine);
  g.save();
  helmet();
  g.clip();
  g.fillStyle = look.stripe;
  g.globalAlpha = 0.9;
  g.fillRect(cx - 1.3, -1, 2.6, 18);
  g.globalAlpha = 1;
  g.fillStyle = "rgba(0,0,0,0.55)";
  g.fillRect(cx - 9, 13.4, 18, 3);
  g.restore();
  return canvas;
}

/** The body tumbling, curled up, turned an eighth of a turn per frame. */
function curled(look: Look, frame: number) {
  const [canvas, g] = surface(30, 30);
  g.translate(15, 15);
  g.rotate((frame * Math.PI) / 4);
  limb(g, [[-3, 3], [-8, 6], [-11, 1]], 4.6, look.pants);
  ball(g, -11.5, 0.5, 2.6, BOOT);
  g.beginPath();
  g.ellipse(0, 0, 6.8, 5.4, 0.3, 0, TAU);
  solid(g, hgrad(g, -7, 7, [[0, look.shade], [0.5, look.jacket], [1, look.shade]]));
  limb(g, [[3, 3], [7, 7], [10, 5]], 3.8, look.jacket);
  ball(g, 10.5, 4.6, 2.2, GLOVE);
  ball(g, 6, -5, 4.8, look.helmet);
  return canvas;
}

/** The rider on foot, running toward you, visor and all. */
function runner(look: Look, frame: number) {
  const [canvas, g] = surface(32, 50);
  const cx = 16;
  const f = frame ? 1 : -1;
  limb(g, [[cx - f * 3, 30], [cx - f * 3.5, 39], [cx - f * 3.5, 46]], 5, look.pants);
  rr(g, cx - f * 3.5 - 3, 45, 6, 4, 1.8);
  solid(g, vgrad(g, 45, 49, [[0, "#4a4a4a"], [1, BOOT]]));
  limb(g, [[cx + f * 3, 30], [cx + f * 5.5, 35], [cx + f * 4.5, 41]], 5, look.pants);
  rr(g, cx + f * 4.5 - 3, 40, 6, 4, 1.8);
  solid(g, vgrad(g, 40, 44, [[0, "#4a4a4a"], [1, BOOT]]));
  limb(g, [[cx - f * 9, 15], [cx - f * 12, 22], [cx - f * 13, 28]], 4, look.jacket);
  ball(g, cx - f * 13, 28.5, 2.2, GLOVE);
  rr(g, cx - 9, 12.5, 18, 19, 5);
  solid(g, hgrad(g, cx - 9, cx + 9, [[0, look.shade], [0.4, look.jacket], [0.55, shade(look.jacket, 1.25)], [1, look.shade]]));
  g.fillStyle = look.accent;
  g.fillRect(cx - 0.5, 14, 1, 16);
  limb(g, [[cx + f * 9, 15], [cx + f * 11, 21], [cx + f * 8, 24]], 4, look.jacket);
  ball(g, cx + f * 8, 24.5, 2.2, GLOVE);
  ball(g, cx, 7, 7, look.helmet);
  rr(g, cx - 5.6, 4, 11.2, 5, 2.5);
  solid(g, vgrad(g, 4, 9, [[0, "#6f8fb4"], [0.35, "#1a2638"], [1, "#05080e"]]), 0.5);
  return canvas;
}

function fallenBike(look: Look) {
  const [canvas, g] = surface(60, 28);
  for (const x of [13, 47]) {
    g.beginPath();
    g.arc(x, 17, 9, 0, TAU);
    solid(g, "#121212");
    const rim = g.createRadialGradient(x - 2, 15, 0.5, x, 17, 6);
    rim.addColorStop(0, "#eef2f4");
    rim.addColorStop(1, "#5a6068");
    g.beginPath();
    g.arc(x, 17, 6, 0, TAU);
    solid(g, rim, 0);
    g.strokeStyle = "#2a2e32";
    g.lineWidth = 0.6;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU;
      g.beginPath();
      g.moveTo(x, 17);
      g.lineTo(x + Math.cos(a) * 6, 17 + Math.sin(a) * 6);
      g.stroke();
    }
    ball(g, x, 17, 1.6, "#888888");
  }
  rr(g, 22, 14, 14, 7, 2);
  solid(g, vgrad(g, 14, 21, [[0, "#7a7a7a"], [1, "#2a2a2a"]]));
  rr(g, 18, 20, 24, 2.6, 1.3);
  solid(g, vgrad(g, 20, 22.6, CHROME));
  g.beginPath();
  g.moveTo(16, 11);
  g.quadraticCurveTo(28, 5, 41, 8);
  g.lineTo(40, 15);
  g.lineTo(18, 15);
  g.closePath();
  solid(g, vgrad(g, 6, 15, [[0, shade(look.bike, 1.5)], [0.5, look.bike], [1, shade(look.bike, 0.45)]]));
  rr(g, 13, 8, 14, 3.5, 1.7);
  solid(g, "#151515");
  g.lineWidth = 2;
  g.strokeStyle = "#8a9098";
  g.beginPath();
  g.moveTo(42, 6);
  g.lineTo(47, 17);
  g.stroke();
  g.lineWidth = 1.6;
  g.strokeStyle = "#333";
  g.beginPath();
  g.moveTo(39, 4);
  g.lineTo(46, 3);
  g.stroke();
  ball(g, 45.5, 8, 2, "#f6eeb8");
  rr(g, 10, 9, 4, 2, 0.8);
  solid(g, "#ff3020", 0);
  return canvas;
}

const SHIELD: Stops = [[0, "#c8dcec"], [0.45, "#6a88a6"], [1, "#2a3c50"]];
const REAR: Stops = [[0, "#6a7e94"], [0.35, "#26323e"], [1, "#0c1016"]];

function glow(g: G, color: string, blur: number, draw: () => void) {
  g.shadowColor = color;
  g.shadowBlur = blur * BAKE;
  draw();
  g.shadowBlur = 0;
}

function lamps(g: G, rects: [number, number, number, number][], front: boolean) {
  for (const [x, y, w, h] of rects)
    glow(g, front ? "#fff6c8" : "#ff2a1a", front ? 4 : 3, () => {
      rr(g, x, y, w, h, Math.min(w, h) / 2.5);
      solid(g, front ? vgrad(g, y, y + h, [[0, "#ffffff"], [1, "#e8dca0"]]) : vgrad(g, y, y + h, [[0, "#ff8a7a"], [0.5, "#e01a10"], [1, "#900000"]]), 0.4);
    });
}

function tire(g: G, x: number, y: number, w: number, h: number) {
  rr(g, x, y, w, h, 2);
  solid(g, vgrad(g, y, y + h, [[0, "#333"], [1, "#050505"]]), 0.4);
}

function sedan(color: string, front: boolean) {
  const [canvas, g] = surface(72, 40);
  const light = shade(color, 1.4);
  const dark = shade(color, 0.5);
  tire(g, 6, 31, 13, 9);
  tire(g, 53, 31, 13, 9);
  g.beginPath();
  g.moveTo(12, 16.5);
  g.lineTo(17, 3.5);
  g.quadraticCurveTo(36, 1.4, 55, 3.5);
  g.lineTo(60, 16.5);
  g.closePath();
  solid(g, vgrad(g, 2, 16.5, [[0, light], [1, color]]));
  g.beginPath();
  g.moveTo(15.5, 15.5);
  g.lineTo(19.5, 5.4);
  g.quadraticCurveTo(36, 3.8, 52.5, 5.4);
  g.lineTo(56.5, 15.5);
  g.closePath();
  solid(g, vgrad(g, 4, 15.5, front ? SHIELD : REAR), 0.4);
  g.save();
  g.clip();
  g.fillStyle = "rgba(255,255,255,0.16)";
  g.beginPath();
  g.moveTo(22, 16);
  g.lineTo(30, 3);
  g.lineTo(36, 3);
  g.lineTo(28, 16);
  g.fill();
  g.restore();
  rr(g, 1.5, 15.5, 69, 17.5, 4);
  solid(g, vgrad(g, 15.5, 33, [[0, light], [0.35, color], [1, dark]]));
  if (front) {
    lamps(g, [[4, 19, 13, 5.5], [55, 19, 13, 5.5]], true);
    rr(g, 23, 19, 26, 7.5, 1.5);
    solid(g, "#151515", 0.4);
    g.strokeStyle = "#8a9098";
    g.lineWidth = 0.6;
    for (let y = 20.6; y < 26; y += 1.6) {
      g.beginPath();
      g.moveTo(24, y);
      g.lineTo(48, y);
      g.stroke();
    }
    rr(g, 1, 30, 70, 4, 2);
    solid(g, vgrad(g, 30, 34, CHROME), 0.4);
  } else {
    lamps(g, [[4, 19, 13, 5], [55, 19, 13, 5]], false);
    g.strokeStyle = dark;
    g.lineWidth = 0.6;
    g.beginPath();
    g.moveTo(14, 17.5);
    g.lineTo(58, 17.5);
    g.stroke();
    rr(g, 1, 30, 70, 4, 2);
    solid(g, vgrad(g, 30, 34, [[0, "#555"], [1, "#111"]]), 0.4);
  }
  rr(g, 29, front ? 26.5 : 21.5, 14, front ? 4 : 6, 0.8);
  solid(g, "#ece8d4", 0.4);
  return canvas;
}

function van(color: string, front: boolean) {
  const [canvas, g] = surface(68, 52);
  const light = shade(color, 1.35);
  const dark = shade(color, 0.5);
  tire(g, 5, 43, 13, 9);
  tire(g, 50, 43, 13, 9);
  rr(g, 1, 1.5, 66, 41.5, 6);
  solid(g, vgrad(g, 1.5, 43, [[0, light], [0.3, color], [1, dark]]));
  if (front) {
    rr(g, 5, 5, 58, 17, 4);
    solid(g, vgrad(g, 5, 22, SHIELD), 0.4);
    lamps(g, [[4, 26, 12, 6], [52, 26, 12, 6]], true);
    rr(g, 21, 27, 26, 8, 1.5);
    solid(g, "#151515", 0.4);
    rr(g, 0, 40, 68, 4.5, 2);
    solid(g, vgrad(g, 40, 44.5, CHROME), 0.4);
  } else {
    rr(g, 6, 6, 25, 14, 2);
    solid(g, vgrad(g, 6, 20, REAR), 0.4);
    rr(g, 37, 6, 25, 14, 2);
    solid(g, vgrad(g, 6, 20, REAR), 0.4);
    g.strokeStyle = dark;
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(34, 3);
    g.lineTo(34, 40);
    g.stroke();
    lamps(g, [[2.2, 22, 5, 12], [60.8, 22, 5, 12]], false);
    rr(g, 27, 33, 14, 5, 0.8);
    solid(g, "#ece8d4", 0.4);
    rr(g, 0, 40, 68, 4.5, 2);
    solid(g, vgrad(g, 40, 44.5, [[0, "#555"], [1, "#111"]]), 0.4);
  }
  return canvas;
}

function truck(color: string, front: boolean) {
  const [canvas, g] = surface(80, 64);
  const light = shade(color, 1.3);
  const dark = shade(color, 0.5);
  if (front) {
    tire(g, 10, 51, 14, 13);
    tire(g, 56, 51, 14, 13);
    rr(g, 8, 4, 64, 46, 6);
    solid(g, vgrad(g, 4, 50, [[0, light], [0.3, color], [1, dark]]));
    rr(g, 12, 9, 56, 17, 3);
    solid(g, vgrad(g, 9, 26, SHIELD), 0.4);
    g.fillStyle = dark;
    g.fillRect(39, 9, 2, 17);
    rr(g, 20, 29, 40, 17, 2);
    solid(g, vgrad(g, 29, 46, CHROME), 0.4);
    rr(g, 22, 30.5, 36, 14, 1.5);
    solid(g, "#141414", 0);
    g.strokeStyle = "#7a8088";
    g.lineWidth = 0.7;
    for (let y = 32.5; y < 44; y += 2.5) {
      g.beginPath();
      g.moveTo(23, y);
      g.lineTo(57, y);
      g.stroke();
    }
    lamps(g, [[10, 34, 9, 6], [61, 34, 9, 6]], true);
    rr(g, 4, 46.5, 72, 5, 2);
    solid(g, vgrad(g, 46.5, 51.5, CHROME), 0.4);
    rr(g, 1.5, 11, 5, 11, 1.5);
    solid(g, "#1c1c1c", 0.4);
    rr(g, 73.5, 11, 5, 11, 1.5);
    solid(g, "#1c1c1c", 0.4);
  } else {
    tire(g, 7, 52, 19, 12);
    tire(g, 54, 52, 19, 12);
    rr(g, 3, 0, 74, 50, 2);
    solid(g, vgrad(g, 0, 50, [[0, light], [0.15, color], [1, dark]]));
    g.strokeStyle = shade(color, 0.7);
    g.lineWidth = 0.8;
    for (let x = 11; x < 77; x += 9) {
      g.beginPath();
      g.moveTo(x, 2);
      g.lineTo(x, 48);
      g.stroke();
    }
    g.fillStyle = shade(color, 0.4);
    g.fillRect(39, 1, 2, 49);
    rr(g, 35.5, 20, 2.5, 9, 1);
    solid(g, vgrad(g, 20, 29, CHROME), 0.3);
    rr(g, 42, 20, 2.5, 9, 1);
    solid(g, vgrad(g, 20, 29, CHROME), 0.3);
    rr(g, 6, 50, 68, 3, 1);
    solid(g, "#2a2a2a", 0.4);
    lamps(g, [[5, 45.5, 8, 4], [67, 45.5, 8, 4]], false);
  }
  return canvas;
}

function prop(kind: PropKind, look: number): HTMLCanvasElement {
  const { w, h } = PROPS[kind];
  const [canvas, g] = surface(w, h);
  const words = (text: string, x: number, y: number, size: number, color: string) => {
    g.font = `bold ${size}px ui-sans-serif, system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = color;
    g.fillText(text, x, y);
  };
  const trunk = (x: number, y: number, tw: number, th: number) => {
    rr(g, x, y, tw, th, tw / 2.5);
    solid(g, hgrad(g, x, x + tw, [[0, "#8a6038"], [0.5, "#5b3b1f"], [1, "#3a240f"]]), 0.5);
  };
  const post = (x: number, y: number, pw: number, ph: number) => {
    rr(g, x, y, pw, ph, pw / 2);
    solid(g, hgrad(g, x, x + pw, CHROME), 0.4);
  };
  if (kind === "tree") {
    trunk(17.5, 36, 5, 28);
    for (const [x, y, r, c] of [[20, 22, 15, "#2f6a2a"], [10, 29, 10, "#2f6a2a"], [30, 29, 10, "#2f6a2a"], [17, 16, 9, "#3f8a36"], [26, 19, 8, "#3f8a36"], [13, 11, 5, "#5aa84a"]] as const)
      ball(g, x, y, r, c, r > 9);
  } else if (kind === "pine") {
    trunk(14, 56, 4, 16);
    for (let l = 0; l < 4; l++) {
      const top = 2 + l * 13;
      const half = 6 + l * 3;
      g.beginPath();
      g.moveTo(16, top);
      g.lineTo(16 + half, top + 20);
      g.quadraticCurveTo(16, top + 23, 16 - half, top + 20);
      g.closePath();
      solid(g, hgrad(g, 16 - half, 16 + half, [[0, "#4f9a52"], [0.45, "#2a6a36"], [1, "#143a1c"]]), 0.5);
    }
  } else if (kind === "palm") {
    g.beginPath();
    g.moveTo(24, 84);
    g.bezierCurveTo(20, 60, 30, 40, 24, 20);
    g.lineWidth = 5.4;
    g.strokeStyle = OUT;
    g.stroke();
    g.lineWidth = 4.4;
    g.strokeStyle = "#9a7444";
    g.stroke();
    g.lineWidth = 1.4;
    g.strokeStyle = "#c8a070";
    g.stroke();
    for (const [dx, dy] of [[-1, -0.3], [1, -0.3], [-1, 0.3], [1, 0.35], [-0.5, -1], [0.5, -1], [-0.9, 0.8], [0.9, 0.8]]) {
      g.beginPath();
      g.moveTo(24, 20);
      g.quadraticCurveTo(24 + dx * 12, 20 + dy * 12 - 6, 24 + dx * 22, 20 + dy * 18 + 6);
      g.lineWidth = 3.4;
      g.strokeStyle = "#1f6a2a";
      g.stroke();
      g.lineWidth = 1.6;
      g.strokeStyle = "#5ab456";
      g.stroke();
    }
    ball(g, 22, 22, 2, "#6a4420");
    ball(g, 26, 23, 2, "#6a4420");
  } else if (kind === "cactus") {
    const green = (x: number, y: number, cw: number, ch: number) => {
      rr(g, x, y, cw, ch, cw / 2);
      solid(g, hgrad(g, x, x + cw, [[0, "#6ab85a"], [0.45, "#3c8a3a"], [1, "#1e5420"]]), 0.5);
    };
    green(3, 12, 5, 16);
    green(3, 23, 10, 5);
    green(20, 6, 5, 17);
    green(15, 19, 10, 5);
    green(10.5, 1, 8, 43);
  } else if (kind === "lamp") {
    post(3, 7, 3, 77);
    g.beginPath();
    g.moveTo(4.5, 9);
    g.quadraticCurveTo(5, 4, 13, 5.5);
    g.lineWidth = 2;
    g.strokeStyle = "#5a6068";
    g.stroke();
    rr(g, 10.5, 4, 9.5, 4.5, 2);
    solid(g, "#2c3036", 0.4);
    glow(g, "#fff0b0", 3, () => {
      rr(g, 11.5, 8, 7.5, 2, 1);
      solid(g, "#fff4c2", 0);
    });
    rr(g, 1, 79, 7, 5, 1.5);
    solid(g, "#3a3f46", 0.4);
  } else if (kind === "sign") {
    post(6, 24, 3, 28);
    post(27, 24, 3, 28);
    const boards = [
      { bg: "#1f6e3c", ink: "#ffffff", text: "EXIT 12" },
      { bg: "#f2f2ee", ink: "#111111", text: "SPEED 55" },
      { bg: "#1f4e9c", ink: "#ffffff", text: "GAS FOOD" },
    ];
    const b = boards[look] ?? boards[0];
    rr(g, 0, 0, 36, 26, 2);
    solid(g, vgrad(g, 0, 26, [[0, shade(b.bg, 1.15)], [1, shade(b.bg, 0.85)]]));
    rr(g, 1.5, 1.5, 33, 23, 1.5);
    g.lineWidth = 0.8;
    g.strokeStyle = b.ink;
    g.stroke();
    words(b.text, 18, 13.5, 7, b.ink);
  } else if (kind === "warn") {
    post(11.5, 22, 3, 28);
    g.save();
    g.translate(13, 12);
    g.rotate(Math.PI / 4);
    rr(g, -8, -8, 16, 16, 1.5);
    solid(g, vgrad(g, -8, 8, [[0, "#ffd84a"], [1, "#d8a410"]]));
    rr(g, -6.6, -6.6, 13.2, 13.2, 1);
    g.lineWidth = 0.8;
    g.strokeStyle = "#111";
    g.stroke();
    g.restore();
    g.beginPath();
    g.moveTo(10, 18);
    g.quadraticCurveTo(9, 10, 16, 8);
    g.lineWidth = 1.6;
    g.strokeStyle = "#111";
    g.stroke();
    g.beginPath();
    g.moveTo(16.5, 5.5);
    g.lineTo(18.5, 8.5);
    g.lineTo(15, 10);
    g.closePath();
    g.fillStyle = "#111";
    g.fill();
  } else if (kind === "bush") {
    for (const [x, y, r] of [[9, 10, 6], [20, 8, 8], [27, 11, 5], [16, 6, 4]] as const) ball(g, x, y, r, "#3d7a32", r > 5);
  } else if (kind === "rock") {
    g.beginPath();
    g.moveTo(1, 24);
    g.quadraticCurveTo(2, 8, 12, 4);
    g.quadraticCurveTo(22, 0, 30, 8);
    g.quadraticCurveTo(36, 16, 35, 24);
    g.closePath();
    const stone = g.createRadialGradient(12, 8, 1, 18, 16, 20);
    stone.addColorStop(0, "#c8bba6");
    stone.addColorStop(0.5, "#8a7d6c");
    stone.addColorStop(1, "#4a4036");
    solid(g, stone);
  } else if (kind === "post") {
    rr(g, 0.5, 0, 5, 14, 1.5);
    solid(g, hgrad(g, 0.5, 5.5, [[0, "#ffffff"], [1, "#b8b8b8"]]), 0.4);
    g.fillStyle = "#1a1a1a";
    g.fillRect(0.5, 4, 5, 2);
    glow(g, "#ff3a2a", 1.5, () => {
      rr(g, 1.5, 1, 3, 2, 0.6);
      solid(g, "#ff3a2a", 0);
    });
  } else if (kind === "board") {
    const looks = [
      { bg: "#f2e6c8", ink: "#b22a22", text: "MOTEL" },
      { bg: "#2a4a8a", ink: "#ffd23f", text: "DINER" },
      { bg: "#b22a22", ink: "#ffffff", text: "FUEL" },
    ];
    const l = looks[look] ?? looks[0];
    trunk(14, 34, 4, 26);
    trunk(66, 34, 4, 26);
    rr(g, 0, 0, 84, 36, 2);
    solid(g, "#3a3028");
    rr(g, 2, 2, 80, 32, 1.5);
    solid(g, vgrad(g, 2, 34, [[0, shade(l.bg, 1.1)], [1, shade(l.bg, 0.85)]]), 0);
    words(l.text, 42, 16, 16, l.ink);
    words("NEXT EXIT", 42, 29, 6, l.ink);
  } else if (kind === "arch") {
    post(0, 0, 8, 64);
    post(176, 0, 8, 64);
    rr(g, 8, 5, 168, 24, 2);
    solid(g, vgrad(g, 5, 29, [[0, "#e8404a"], [1, "#8a1018"]]));
    for (let x = 8; x < 176; x += 4) {
      g.fillStyle = (x / 4) % 2 ? "#111111" : "#ffffff";
      g.fillRect(x, 1, 4, 4);
      g.fillStyle = (x / 4) % 2 ? "#ffffff" : "#111111";
      g.fillRect(x, 29, 4, 4);
    }
    words(look ? "FINISH" : "START", 92, 17.5, 15, "#ffffff");
  } else if (kind === "signal") {
    post(10, 40, 4, 70);
    rr(g, 3, 0, 18, 46, 3);
    solid(g, vgrad(g, 0, 46, [[0, "#3a3e44"], [1, "#16181c"]]));
    const colors = ["#ff2a1a", "#ffc21a", "#2aff5a"];
    colors.forEach((color, i) => {
      const y = 8 + i * 15;
      const on = look === i + 1;
      rr(g, 4.5, y - 7.5, 15, 4, 1.5);
      solid(g, "#0c0d10", 0);
      glow(g, color, on ? 8 : 0, () => {
        g.beginPath();
        g.arc(12, y + 1, 5, 0, TAU);
        const lens = g.createRadialGradient(10.5, y - 0.5, 0.4, 12, y + 1, 5);
        lens.addColorStop(0, on ? "#ffffff" : shade(color, 0.45));
        lens.addColorStop(0.4, on ? color : shade(color, 0.3));
        lens.addColorStop(1, on ? shade(color, 0.6) : shade(color, 0.15));
        solid(g, lens, 0.5);
      });
    });
  }
  return canvas;
}

const BACK_W = 512;

/** A strip of hills, skyline, mesas or sea that sits on the horizon and slides as the road bends; it wraps every 512 units. */
function backdrop(kind: Theme["backdrop"]) {
  const h = kind === "coast" ? 50 : 90;
  const [canvas, g] = surface(BACK_W, h);
  const rand = seeded(kind.length * 31 + 5);
  const ridge = (base: number, waves: [number, number][]) => {
    const top = (x: number) => {
      let y = base;
      for (const [k, amp] of waves) y += Math.sin((x / BACK_W) * TAU * k) * amp;
      return h - y;
    };
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= BACK_W; x += 2) g.lineTo(x, top(x));
    g.lineTo(BACK_W, h);
    g.closePath();
    return top;
  };
  const skyline = (lo: number, hi: number, body: Stops, windows: string | null, chance: number) => {
    for (let x = 0; x < BACK_W; ) {
      const w = 10 + Math.floor(rand() * 26);
      const bh = lo + Math.floor(rand() * (hi - lo));
      const width = Math.min(w, BACK_W - x);
      g.fillStyle = vgrad(g, h - bh, h, body);
      g.fillRect(x, h - bh, width, bh);
      g.fillStyle = "rgba(255,255,255,0.08)";
      g.fillRect(x, h - bh, 1.2, bh);
      if (rand() < 0.3) g.fillRect(x + width / 2, h - bh - 7, 0.8, 7);
      if (windows) {
        g.fillStyle = windows;
        for (let y = h - bh + 3; y < h - 2; y += 3.5)
          for (let wx = x + 2; wx < x + width - 2; wx += 2.8) if (rand() < chance) g.fillRect(wx, y, 1.3, 1.8);
      }
      x += w + Math.floor(rand() * 4);
    }
  };
  if (kind === "city") {
    skyline(26, 78, [[0, "#b8c8d6"], [1, "#a0b2c2"]], "rgba(255,255,255,0.25)", 0.5);
    skyline(12, 44, [[0, "#98aabb"], [1, "#84969f"]], "rgba(255,255,255,0.2)", 0.4);
  } else if (kind === "night") {
    skyline(30, 82, [[0, "#1a1838"], [1, "#100f24"]], "rgba(140,130,180,0.5)", 0.2);
    skyline(14, 50, [[0, "#0e0e20"], [1, "#07070f"]], "#ffd774", 0.18);
  } else if (kind === "valley") {
    const peak = ridge(52, [[2, 14], [5, 8], [11, 3]]);
    g.fillStyle = vgrad(g, h - 80, h, [[0, "#9db4cc"], [1, "#c6d4de"]]);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = "rgba(255,255,255,0.85)";
    for (let x = 0; x < BACK_W; x += 2) {
      const y = peak(x);
      if (y < h - 58) g.fillRect(x, y, 2, h - 58 - y);
    }
    g.restore();
    ridge(26, [[3, 9], [7, 5], [13, 2]]);
    g.fillStyle = vgrad(g, h - 40, h, [[0, "#7fae5a"], [1, "#4f7d38"]]);
    g.fill();
    g.save();
    g.clip();
    g.strokeStyle = "rgba(30,60,20,0.18)";
    g.lineWidth = 0.8;
    for (let x = -40; x < BACK_W + 40; x += 5) {
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + 30, h - 40);
      g.stroke();
    }
    for (let i = 0; i < 70; i++) ball(g, rand() * BACK_W, h - rand() * 22, 1 + rand() * 1.6, "#2f5a26", false);
    g.restore();
  } else if (kind === "desert") {
    for (let x = 0; x < BACK_W; ) {
      const w = 30 + Math.floor(rand() * 70);
      const mh = 20 + Math.floor(rand() * 38);
      const width = Math.min(w, BACK_W - x);
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + mh / 3, h - mh);
      g.lineTo(x + width - mh / 3, h - mh);
      g.lineTo(x + width, h);
      g.closePath();
      g.fillStyle = vgrad(g, h - mh, h, [[0, "#e08a5a"], [0.15, "#c06a42"], [1, "#9a4a2a"]]);
      g.fill();
      x += w + Math.floor(rand() * 40);
    }
    ridge(12, [[4, 3], [9, 2]]);
    g.fillStyle = vgrad(g, h - 16, h, [[0, "#e8a070"], [1, "#d8905e"]]);
    g.fill();
  } else {
    ridge(9, [[3, 6], [7, 3], [1, 2]]);
    g.fillStyle = vgrad(g, h - 20, h, [[0, "#86a6be"], [1, "#a8c2d4"]]);
    g.fill();
  }
  return canvas;
}

/** Soft clouds across a strip of sky that wraps every 512 units. */
function clouds() {
  const [canvas, g] = surface(BACK_W, 70);
  const rand = seeded(91);
  for (let i = 0; i < 9; i++) {
    const cx = 20 + i * 56 + rand() * 20;
    const cy = 14 + rand() * 40;
    const size = 6 + rand() * 8;
    for (let k = 0; k < 7; k++) {
      const x = cx + (rand() - 0.5) * size * 3.4;
      const y = cy + (rand() - 0.5) * size * 0.8;
      const r = size * (0.6 + rand() * 0.6);
      const puff = g.createRadialGradient(x - r * 0.2, y - r * 0.3, 0, x, y, r);
      puff.addColorStop(0, "rgba(255,255,255,0.95)");
      puff.addColorStop(0.6, "rgba(245,248,252,0.75)");
      puff.addColorStop(1, "rgba(230,238,246,0)");
      g.fillStyle = puff;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
  }
  return canvas;
}

function silhouette(src: HTMLCanvasElement) {
  const canvas = document.createElement("canvas");
  canvas.width = src.width;
  canvas.height = src.height;
  const g = canvas.getContext("2d")!;
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, src.width, src.height);
  return canvas;
}

/** A sprite turned a quarter at a time inside a square, so it can flip end over end. */
function flipped(src: HTMLCanvasElement, quarter: number) {
  const size = Math.max(src.width, src.height);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d")!;
  g.translate(size / 2, size / 2);
  g.rotate((quarter * Math.PI) / 2);
  g.drawImage(src, -src.width / 2, -src.height / 2);
  return canvas;
}

export function bake(): Art {
  const riders = new Map<string, HTMLCanvasElement>();
  const flashes = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
  const tumbles = new Map<number, HTMLCanvasElement[]>();
  const runners = new Map<number, HTMLCanvasElement[]>();
  const fallen = new Map<number, HTMLCanvasElement[]>();
  const props = {} as Record<PropKind, HTMLCanvasElement[]>;
  for (const kind of Object.keys(PROPS) as PropKind[]) props[kind] = [0, 1, 2, 3].map((look) => prop(kind, look));
  const backdrops = {} as Record<Theme["backdrop"], HTMLCanvasElement>;
  for (const theme of THEMES) backdrops[theme.backdrop] = backdrop(theme.backdrop);
  const makers = [sedan, van, truck];
  return {
    rider: (look, pose, flash) => {
      const key = `${look}:${pose}:${flash}`;
      let canvas = riders.get(key);
      if (!canvas) riders.set(key, (canvas = riderBack(LOOKS[look], pose, look === COP_LOOK ? flash : null)));
      return canvas;
    },
    tumble: (look, frame) => {
      let frames = tumbles.get(look);
      if (!frames) tumbles.set(look, (frames = [0, 1, 2, 3, 4, 5, 6, 7].map((f) => curled(LOOKS[look], f))));
      return frames[frame % 8];
    },
    runner: (look, frame) => {
      let frames = runners.get(look);
      if (!frames) runners.set(look, (frames = [runner(LOOKS[look], 0), runner(LOOKS[look], 1)]));
      return frames[frame % 2];
    },
    fallen: (look, frame) => {
      let frames = fallen.get(look);
      if (!frames) {
        const lying = fallenBike(LOOKS[look]);
        fallen.set(look, (frames = [lying, flipped(lying, 1), flipped(lying, 2), flipped(lying, 3)]));
      }
      return frames[frame % 4];
    },
    flash: (img) => {
      let white = flashes.get(img);
      if (!white) flashes.set(img, (white = silhouette(img)));
      return white;
    },
    cars: CARS.map((_, kind) => [false, true].map((front) => CAR_COLORS.map((color) => makers[kind](color, front)))),
    props,
    backdrops,
    clouds: clouds(),
  };
}
