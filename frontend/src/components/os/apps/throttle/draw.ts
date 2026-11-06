// Draws a frame: the sky and the strip of skyline, the road projected segment
// by segment from the camera behind the bike (near to far, each hill hiding
// what lies behind it), then far to near the buildings, what stands by the
// road, the traffic and the riders, and the dials on top. Reads the world,
// never changes it.
import { PROPS, ROAD, RUMBLE, SEGMENT, THEMES, WALL, segmentAt, type Point, type Segment, type Theme, type Wall } from "./road";
import { BIKES, CAM_H, CARS, COP_LOOK, DEPTH, H, MAX, PLAYER_Z, RIDER, SPRITE, W, ordinal, place, pose, racers, type Spark, type World } from "./game";
import { BAKE, LOOKS, type Art } from "./sprites";

const HORIZON = 190;
/** The dials and cards are laid out on a 320 by 240 grid over the scene. */
const UW = 320;
const UH = 240;
const DRAW = 260;
const FLOOR = 420;
const INK = "#ffffff";
const SHADOW = "#000000";
const GOLD = "#ffd23f";
const POSTER = "Impact, 'Arial Narrow Bold', 'Franklin Gothic Medium', sans-serif";
const MONO = "ui-monospace, Menlo, monospace";

type Thing = { z: number; x: number; img: HTMLCanvasElement; mult: number; lift: number; flip: boolean; shadow: boolean; spark?: Spark };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function draw(ctx: CanvasRenderingContext2D, world: World, art: Art, focused: boolean) {
  ctx.setTransform(ctx.canvas.width / W, 0, 0, ctx.canvas.height / H, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = SHADOW;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  if (world.shake > 0) ctx.translate((Math.random() - 0.5) * world.shake * 1.2, (Math.random() - 0.5) * world.shake * 0.8);
  scene(ctx, world, art);
  ctx.restore();
  ctx.save();
  ctx.scale(W / UW, H / UH);
  overlay(ctx, world, art, focused);
  ctx.restore();
}

function project(p: Point, camX: number, dy: number, dz: number) {
  p.cz = dz;
  p.scale = DEPTH / dz;
  p.x = W / 2 - p.scale * camX * (W / 2);
  p.y = HORIZON - p.scale * dy * (H / 2);
  p.w = p.scale * ROAD * (W / 2);
}

function scene(ctx: CanvasRenderingContext2D, world: World, art: Art) {
  const { track, player: p } = world;
  const theme = track.theme;
  const segments = track.segments;

  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON);
  sky.addColorStop(0, theme.sky[0]);
  sky.addColorStop(1, theme.sky[1]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, HORIZON + 2);
  if (theme.night) {
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 90; i++) {
      ctx.globalAlpha = 0.3 + ((i * 7) % 5) / 8;
      ctx.fillRect((i * 73 + world.sky * 0.4) % W, (i * 37) % (HORIZON - 50), 1.5, 1.5);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#f4f0d8";
    ctx.shadowColor = "#f4f0d8";
    ctx.shadowBlur = 20;
    ctx.beginPath();
    ctx.arc(500, 56, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  } else strip(ctx, art.clouds, world.sky * 0.8, 8);
  const back = art.backdrops[theme.backdrop];
  strip(ctx, back, world.sky * 2, HORIZON - (back.height / BAKE) * 2 + 4);
  ctx.fillStyle = theme.fog;
  ctx.fillRect(0, HORIZON + 2, W, H - HORIZON);

  const camZ = Math.max(0, p.z - PLAYER_Z);
  const base = segmentAt(track, camZ);
  const pct = (camZ - base.z1) / SEGMENT;
  const ps = segmentAt(track, p.z);
  const camY = lerp(ps.y1, ps.y2, (p.z - ps.z1) / SEGMENT) + CAM_H;
  const camX = p.x * ROAD;
  const count = Math.min(DRAW, segments.length - base.index);

  let x = 0;
  let dx = -base.curve * pct;
  let maxy = H;
  for (let n = 0; n < count; n++) {
    const s = segments[base.index + n];
    s.fog = 1 - Math.exp(-((n / DRAW) ** 2) * theme.haze);
    project(s.p1, camX - x, s.y1 - camY, s.z1 - camZ);
    project(s.p2, camX - x - dx, s.y2 - camY, s.z1 + SEGMENT - camZ);
    x += dx;
    dx += s.curve;
    s.clip = maxy;
    if (s.p1.cz <= DEPTH || s.p2.y >= s.p1.y || s.p2.y >= maxy) continue;
    ground(ctx, theme, s);
    maxy = s.p2.y;
  }

  const things = gather(world, art, base.index, count);
  for (let n = count - 1; n > 0; n--) {
    const s = segments[base.index + n];
    if (s.p1.cz <= DEPTH) continue;
    if (s.left) wall(ctx, theme, s, -1, s.left);
    if (s.right) wall(ctx, theme, s, 1, s.right);
    for (const prop of s.props) {
      const kind = PROPS[prop.kind];
      const at = s.p1.x + s.p1.scale * prop.offset * ROAD * (W / 2);
      const look = prop.kind === "signal" ? (world.phase === "grid" ? (world.t < 120 ? 1 : 2) : 3) : prop.look;
      sprite(ctx, art.props[prop.kind][look], kind.mult, s.p1.scale, at, s.p1.y, s.clip, prop.kind === "lamp" && prop.offset > 0, s.fog, 0);
    }
    const here = things.get(s.index);
    if (here) {
      here.sort((a, b) => b.z - a.z);
      for (const t of here) thing(ctx, s, t);
    }
  }
}

/** A strip baked in art units, drawn two scene pixels to the unit, wrapping as the road bends. */
function strip(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, shift: number, y: number) {
  const w = (img.width / BAKE) * 2;
  const h = (img.height / BAKE) * 2;
  const x = -(((shift % w) + w) % w);
  ctx.drawImage(img, x, y, w, h);
  if (x + w < W) ctx.drawImage(img, x + w, y, w, h);
}

function band(ctx: CanvasRenderingContext2D, a: Point, b: Point, u0: number, u1: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(a.x + a.w * u0, a.y);
  ctx.lineTo(a.x + a.w * u1, a.y);
  ctx.lineTo(b.x + b.w * u1, b.y);
  ctx.lineTo(b.x + b.w * u0, b.y);
  ctx.closePath();
  ctx.fill();
}

function ground(ctx: CanvasRenderingContext2D, theme: Theme, s: Segment) {
  const a = s.p1;
  const b = s.p2;
  const alt = Math.floor(s.index / RUMBLE) % 2;
  const top = Math.floor(b.y);
  const bottom = Math.ceil(Math.min(a.y, H));
  ctx.fillStyle = theme.ground[alt];
  ctx.fillRect(0, top, W, bottom - top);
  band(ctx, a, b, -theme.vergeW, -1, theme.verge[alt]);
  band(ctx, a, b, 1, theme.vergeW, theme.verge[alt]);
  if (theme.curb) {
    band(ctx, a, b, -1.06, -1, theme.curb[alt]);
    band(ctx, a, b, 1, 1.06, theme.curb[alt]);
  }
  band(ctx, a, b, -1, 1, theme.road[alt]);
  if (s.line === "start") band(ctx, a, b, -1, 1, "#efefea");
  else if (s.line) {
    for (let k = 0; k < 16; k++) band(ctx, a, b, -1 + k / 8, -1 + (k + 1) / 8, k % 2 ? "#f4f4f4" : "#1a1a1a");
  } else {
    band(ctx, a, b, -0.97, -0.94, theme.line);
    band(ctx, a, b, 0.94, 0.97, theme.line);
    band(ctx, a, b, -0.035, -0.012, theme.center);
    band(ctx, a, b, 0.012, 0.035, theme.center);
    if (alt) {
      band(ctx, a, b, -0.515, -0.485, theme.line);
      band(ctx, a, b, 0.485, 0.515, theme.line);
    }
  }
  if (s.fog > 0.02) {
    ctx.globalAlpha = s.fog;
    ctx.fillStyle = theme.fog;
    ctx.fillRect(0, top, W, bottom - top);
    ctx.globalAlpha = 1;
  }
}

function quad(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, x4: number, y4: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

/** A building front or cliff face along one side: the face toward the road from the
 *  segment's near edge to its far edge, its storefront and windows, and, where a
 *  building begins, its end wall facing you. */
function wall(ctx: CanvasRenderingContext2D, theme: Theme, s: Segment, side: -1 | 1, w: Wall) {
  const a = s.p1;
  const b = s.p2;
  const xa = a.x + side * a.w * WALL;
  const xb = b.x + side * b.w * WALL;
  if (side > 0 ? xb > W : xb < 0) return;
  const ha = w.h * a.scale * (H / 2);
  const hb = w.h * b.scale * (H / 2);
  const clipped = a.y > s.clip + 0.5;
  if (clipped) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, s.clip);
    ctx.clip();
  }
  const xo = a.x + side * a.w * (WALL + 4);
  if (w.first) quad(ctx, xa, a.y, xa, a.y - ha, xo, a.y - ha, xo, a.y, w.end);
  quad(ctx, xa, a.y, xa, a.y - ha, xb, b.y - hb, xb, b.y, w.face);
  quad(ctx, xa, a.y - ha, xa, a.y - ha * 0.94, xb, b.y - hb * 0.94, xb, b.y - hb, w.trim);
  if (w.windows && Math.abs(xa - xb) > 2) {
    const pane = (u0: number, u1: number, v0: number, v1: number, color: string) => {
      const x0 = lerp(xa, xb, u0);
      const x1 = lerp(xa, xb, u1);
      const y0 = lerp(a.y, b.y, u0);
      const y1 = lerp(a.y, b.y, u1);
      const h0 = lerp(ha, hb, u0);
      const h1 = lerp(ha, hb, u1);
      quad(ctx, x0, y0 - v0 * h0, x0, y0 - v1 * h0, x1, y1 - v1 * h1, x1, y1 - v0 * h1, color);
    };
    pane(0.04, 0.96, 0, 260 / w.h, w.shop);
    for (let f = 0, y = 520; y + 220 < w.h * 0.94; f++, y += FLOOR) {
      const lit = theme.lit && (s.index * 7 + f * 13 + w.seed) % 5 === 0;
      pane(0.2, 0.8, y / w.h, (y + 220) / w.h, lit ? theme.lit! : theme.windows);
    }
  }
  if (s.fog > 0.02) {
    ctx.globalAlpha = s.fog;
    if (w.first) quad(ctx, xa, a.y, xa, a.y - ha, xo, a.y - ha, xo, a.y, theme.fog);
    quad(ctx, xa, a.y, xa, a.y - ha, xb, b.y - hb, xb, b.y, theme.fog);
    ctx.globalAlpha = 1;
  }
  if (clipped) ctx.restore();
}

function sprite(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, mult: number, scale: number, x: number, y: number, clip: number, flip: boolean, fog: number, lift: number) {
  const k = scale * (W / 2) * SPRITE * mult;
  const dw = (img.width / BAKE) * k;
  const dh = (img.height / BAKE) * k;
  if (dw < 1) return;
  const dx = x - dw / 2;
  const dy = y - dh - lift;
  if (dx > W || dx + dw < 0) return;
  const cut = Math.max(0, dy + dh - clip);
  if (cut >= dh) return;
  const sh = img.height * (1 - cut / dh);
  if (fog > 0.05) ctx.globalAlpha = 1 - fog;
  if (flip) {
    ctx.save();
    ctx.translate(dx + dw, dy);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, img.width, sh, 0, 0, dw, dh - cut);
    ctx.restore();
  } else ctx.drawImage(img, 0, 0, img.width, sh, dx, dy, dw, dh - cut);
  ctx.globalAlpha = 1;
}

function thing(ctx: CanvasRenderingContext2D, s: Segment, t: Thing) {
  const u = Math.max(0, Math.min(1, (t.z - s.z1) / SEGMENT));
  const scale = lerp(s.p1.scale, s.p2.scale, u);
  const x = lerp(s.p1.x, s.p2.x, u) + scale * t.x * ROAD * (W / 2);
  const y = lerp(s.p1.y, s.p2.y, u);
  if (t.spark) {
    burst(ctx, t.spark, x, y - t.spark.h * scale * (H / 2), scale * (W / 2) * SPRITE);
    return;
  }
  if (t.shadow && y <= s.clip) {
    const k = scale * (W / 2) * SPRITE * t.mult;
    const sw = (t.img.width / BAKE) * k * 0.36;
    ctx.globalAlpha = 0.32 * (1 - s.fog);
    ctx.fillStyle = SHADOW;
    ctx.beginPath();
    ctx.ellipse(x, y - k * 0.5, sw, k * 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  sprite(ctx, t.img, t.mult, scale, x, y, s.clip, t.flip, s.fog, t.lift * scale * (H / 2));
}

/** Stars where a blow lands (a big white flash for a weapon), or a few sparks off a sliding bike. */
function burst(ctx: CanvasRenderingContext2D, s: Spark, x: number, y: number, k: number) {
  const size = Math.max(1, k * (s.big ? 3 : 2));
  if (s.h < 100) {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? "#ffd23f" : "#ffffff";
      ctx.fillRect(x + (Math.random() - 0.5) * size * 10, y - Math.random() * size * 4, size, size);
    }
    return;
  }
  const grow = (s.big ? 14 : 8) - s.t + 2;
  ctx.fillStyle = s.big ? "#ffffff" : "#ffd23f";
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + s.t * 0.3;
    const d = grow * size * 1.4;
    ctx.fillRect(x + Math.cos(a) * d - size / 2, y + Math.sin(a) * d - size / 2, size, size);
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x - size, y - size, size * 2, size * 2);
}

/** Everything that moves, bucketed by the segment it is on. */
function gather(world: World, art: Art, first: number, count: number) {
  const buckets = new Map<number, Thing[]>();
  const put = (t: Thing) => {
    const i = Math.floor(t.z / SEGMENT);
    if (i <= first || i >= first + count) return;
    const list = buckets.get(i);
    if (list) list.push(t);
    else buckets.set(i, [t]);
  };
  for (const car of world.cars)
    put({ z: car.z, x: car.x, img: art.cars[car.kind][car.dir > 0 ? 0 : 1][car.look], mult: CARS[car.kind].mult, lift: 0, flip: false, shadow: true });
  const flash = Math.floor(world.t / 8) % 2 === 0;
  const flip = (bv: number, t: number) => (bv > MAX * 0.15 ? Math.floor(t / 4) : 0);
  for (const r of world.riders) {
    if (r.down > 0) {
      put({ z: r.z, x: r.x, img: art.fallen(r.look, flip(r.bv, r.down)), mult: RIDER, lift: 0, flip: r.side < 0, shadow: true });
      const still = r.tv === 0 && r.th === 0;
      put({ z: r.tz, x: r.tx, img: art.tumble(r.look, still ? 1 : Math.floor(r.down / 4)), mult: RIDER, lift: r.th, flip: false, shadow: false });
      continue;
    }
    const img = art.rider(r.look, pose(r.swing, r.side, r.move, r.weapon, r.lean), r.look === COP_LOOK && flash);
    put({ z: r.z, x: r.x, img: r.hurt > 8 ? art.flash(img) : img, mult: RIDER, lift: 0, flip: false, shadow: true });
  }
  const p = world.player;
  const c = p.crash;
  const look = BIKES[world.bike].look;
  if (!c) {
    const img = art.rider(look, pose(p.swing, p.side, p.move, p.weapon, p.lean), false);
    put({ z: p.z, x: p.x, img: p.hurt > 8 ? art.flash(img) : img, mult: RIDER, lift: 0, flip: false, shadow: true });
  } else {
    put({ z: p.z, x: p.x, img: art.fallen(look, flip(c.bv, c.t)), mult: RIDER, lift: 0, flip: false, shadow: true });
    const still = c.v === 0 && c.h === 0;
    const img = c.phase === "run" ? art.runner(look, Math.floor(c.t / 6)) : art.tumble(look, still ? 1 : Math.floor(c.t / 4));
    put({ z: c.z, x: c.x, img, mult: RIDER, lift: c.h, flip: false, shadow: c.phase === "run" });
  }
  for (const spark of world.sparks) put({ z: spark.z, x: spark.x, img: art.props.post[0], mult: 1, lift: 0, flip: false, shadow: false, spark });
  return buckets;
}

function words(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "left", face = MONO) {
  ctx.font = face === MONO ? `bold ${size}px ${MONO}` : `${size}px ${face}`;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = SHADOW;
  ctx.fillText(text, x + 1, y + 1);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function meter(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, share: number, flash: boolean) {
  const v = Math.max(0, Math.min(1, share));
  words(ctx, label, x, y + 5, 7, flash ? "#ff6a6a" : INK);
  const bx = x + 34;
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(bx - 1, y - 1, 52, 7);
  ctx.fillStyle = v > 0.5 ? "#4fd16a" : v > 0.25 ? "#f2c418" : "#ff4a3a";
  ctx.fillRect(bx, y, Math.round(50 * v), 5);
}

function hud(ctx: CanvasRenderingContext2D, world: World) {
  const { player: p, track } = world;
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(0, 0, UW, 18);

  words(ctx, ordinal(place(world)), 6, 13, 12, GOLD);
  words(ctx, `/${racers(world)}`, 38, 13, 8, INK);
  words(ctx, `$${world.cash.toLocaleString("en-US")}`, 58, 13, 8, "#9be39b");

  const x0 = 112;
  const x1 = 222;
  const at = (z: number) => x0 + Math.max(0, Math.min(1, (z - track.startZ) / (track.finishZ - track.startZ))) * (x1 - x0);
  ctx.fillStyle = "#1a1a1a";
  ctx.fillRect(x0, 8, x1 - x0, 3);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      ctx.fillStyle = (i + j) % 2 ? "#111111" : "#ffffff";
      ctx.fillRect(x1 + 2 + i * 2, 5 + j * 3, 2, 3);
    }
  for (const r of world.riders) {
    ctx.fillStyle = r.cop ? (Math.floor(world.t / 8) % 2 ? "#5a8cff" : "#ff3a3a") : LOOKS[r.look].helmet;
    ctx.fillRect(Math.round(at(r.z)) - 1, 6, 2, 7);
  }
  ctx.fillStyle = INK;
  const px = Math.round(at(p.z));
  ctx.beginPath();
  ctx.moveTo(px, 4);
  ctx.lineTo(px - 3, 14);
  ctx.lineTo(px + 3, 14);
  ctx.closePath();
  ctx.fill();

  // The speedometer: a dial and its needle, the number under it.
  const sp = p.speed / MAX;
  const cx = UW - 22;
  const cy = 34;
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.beginPath();
  ctx.arc(cx, cy, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#cfcfcf";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12);
    ctx.lineTo(cx + Math.cos(a) * 15, cy + Math.sin(a) * 15);
    ctx.stroke();
  }
  const needle = Math.PI * 0.75 + sp * Math.PI * 1.5;
  ctx.strokeStyle = "#ff4a3a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needle) * 13, cy + Math.sin(needle) * 13);
  ctx.stroke();
  words(ctx, String(Math.round(sp * 150)).padStart(3, "0"), UW - 58, 13, 12, INK);
  words(ctx, "MPH", UW - 24, 13, 7, INK);

  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.fillRect(0, UH - 26, 96, 26);
  meter(ctx, 6, UH - 22, "YOU", p.stamina / 100, p.hurt > 0);
  meter(ctx, 6, UH - 12, "BIKE", 1 - p.damage / 100, false);
  if (p.weapon !== "none") words(ctx, p.weapon.toUpperCase(), 100, UH - 6, 8, GOLD);
  mirror(ctx, world);

  let near = null;
  for (const r of world.riders) if (r.down === 0 && Math.abs(r.z - p.z) < 1400 && (!near || Math.abs(r.z - p.z) < Math.abs(near.z - p.z))) near = r;
  if (near) {
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.fillRect(UW - 100, UH - 26, 100, 26);
    words(ctx, near.name, UW - 94, UH - 16, 8, near.cop ? "#8fb0ff" : INK);
    if (near.weapon !== "none") words(ctx, near.weapon.toUpperCase(), UW - 36, UH - 16, 7, GOLD);
    meter(ctx, UW - 94, UH - 10, "", near.stamina / near.full, near.hurt > 0);
  }
}

/** The mirror: who is coming up behind you, nearer riders lower and bigger, the law flashing. */
function mirror(ctx: CanvasRenderingContext2D, world: World) {
  const p = world.player;
  const mx = UW / 2 - 36;
  const my = 21;
  const mw = 72;
  const mh = 20;
  const theme = world.track.theme;
  ctx.fillStyle = "#111114";
  ctx.fillRect(mx - 3, my - 3, mw + 6, mh + 6);
  ctx.fillStyle = "#3a3a40";
  ctx.fillRect(mx - 2, my - 2, mw + 4, 1);
  ctx.save();
  ctx.beginPath();
  ctx.rect(mx, my, mw, mh);
  ctx.clip();
  ctx.fillStyle = theme.sky[1];
  ctx.fillRect(mx, my, mw, 7);
  ctx.fillStyle = theme.ground[0];
  ctx.fillRect(mx, my + 7, mw, mh - 7);
  // The road behind, mirrored: it narrows to the horizon as the road ahead does.
  const cx = mx + mw / 2 + p.x * 14;
  ctx.fillStyle = theme.road[0];
  ctx.beginPath();
  ctx.moveTo(cx - 3, my + 7);
  ctx.lineTo(cx + 3, my + 7);
  ctx.lineTo(cx + 40, my + mh);
  ctx.lineTo(cx - 40, my + mh);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = theme.center;
  ctx.fillRect(Math.round(cx), my + 9, 1, mh - 9);
  const behind = world.riders.filter((r) => r.down === 0 && r.z < p.z && p.z - r.z < 4000).sort((a, b) => a.z - b.z);
  for (const r of behind) {
    const near = 1 - (p.z - r.z) / 4000;
    const size = 2 + Math.round(near * 5);
    const x = mx + mw / 2 - (r.x - p.x) * 34 * (0.5 + near);
    const y = my + 8 + near * 9;
    ctx.fillStyle = r.cop ? (Math.floor(world.t / 8) % 2 ? "#5a8cff" : "#ff3a3a") : LOOKS[r.look].jacket;
    ctx.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size + 1);
    ctx.fillStyle = LOOKS[r.look].helmet;
    ctx.fillRect(Math.round(x - size / 3), Math.round(y - size), Math.max(1, Math.round((size * 2) / 3)), Math.max(1, Math.round(size / 2)));
  }
  ctx.restore();
}

function countdown(ctx: CanvasRenderingContext2D, text: string, color: string) {
  ctx.font = `48px ${POSTER}`;
  ctx.textAlign = "center";
  ctx.lineWidth = 4;
  ctx.strokeStyle = SHADOW;
  ctx.strokeText(text, UW / 2, 112);
  ctx.fillStyle = color;
  ctx.fillText(text, UW / 2, 112);
}

function title(ctx: CanvasRenderingContext2D, world: World) {
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.fillRect(0, 0, UW, UH);
  ctx.save();
  ctx.translate(UW / 2, 74);
  ctx.transform(1, 0, -0.18, 1, 0, 0);
  ctx.font = `58px ${POSTER}`;
  ctx.textAlign = "center";
  ctx.lineWidth = 6;
  ctx.strokeStyle = SHADOW;
  ctx.strokeText("THROTTLE", 0, 0);
  const fill = ctx.createLinearGradient(0, -46, 0, 0);
  fill.addColorStop(0, "#ffe066");
  fill.addColorStop(0.55, "#ff8a1f");
  fill.addColorStop(1, "#d8221c");
  ctx.fillStyle = fill;
  ctx.fillText("THROTTLE", 0, 0);
  ctx.restore();
  words(ctx, "STREET  BIKE  BRAWL", UW / 2, 92, 9, INK, "center");
  const lines = ["UP  GAS   DOWN  BRAKE   LEFT/RIGHT  STEER", "Z / X  PUNCH LEFT / RIGHT", "C / V  KICK LEFT / RIGHT", "KICK THEM INTO TRAFFIC. TAKE THEIR CLUBS.", "FINISH TOP 3. DON'T GET BUSTED."];
  lines.forEach((line, i) => words(ctx, line, UW / 2, 124 + i * 13, 8, i < 3 ? "#d8d8d8" : GOLD, "center"));
  if (Math.floor(world.t / 30) % 2 === 0) words(ctx, "PRESS ENTER", UW / 2, 206, 12, INK, "center");
}

function card(ctx: CanvasRenderingContext2D, world: World) {
  const r = world.result!;
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(0, 0, UW, UH);
  ctx.fillStyle = "rgba(20,18,30,0.92)";
  ctx.fillRect(50, 52, UW - 100, 136);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1;
  ctx.strokeRect(50.5, 52.5, UW - 101, 135);
  const head = r.kind === "placed" ? `${ordinal(r.place)} PLACE` : r.kind === "busted" ? "BUSTED!" : "BIKE WRECKED";
  ctx.font = `28px ${POSTER}`;
  ctx.textAlign = "center";
  ctx.fillStyle = r.kind === "placed" && r.advance ? GOLD : "#ff5a4a";
  ctx.fillText(head, UW / 2, 86);
  if (r.kind === "placed") words(ctx, `PURSE   $${r.prize.toLocaleString("en-US")}`, UW / 2, 110, 9, "#9be39b", "center");
  else words(ctx, `${r.kind === "busted" ? "FINE" : "REPAIRS"}   -$${r.cost.toLocaleString("en-US")}`, UW / 2, 110, 9, "#ff8a7a", "center");
  words(ctx, `CASH   $${world.cash.toLocaleString("en-US")}`, UW / 2, 126, 9, INK, "center");
  const nextName = THEMES[(world.level + 1) % THEMES.length].name;
  const note = r.champion ? "EVERY ROAD IS YOURS. AGAIN, FASTER." : r.advance ? `NEXT: ${nextName}` : "FINISH TOP 3 TO MOVE ON";
  words(ctx, note, UW / 2, 148, 8, "#d8d8d8", "center");
  if (Math.floor(world.t / 30) % 2 === 0) words(ctx, "ENTER  BIKE SHOP", UW / 2, 174, 10, INK, "center");
}

function shop(ctx: CanvasRenderingContext2D, world: World, art: Art) {
  ctx.fillStyle = "rgba(10,8,16,0.88)";
  ctx.fillRect(0, 0, UW, UH);
  ctx.font = `30px ${POSTER}`;
  ctx.textAlign = "center";
  ctx.fillStyle = GOLD;
  ctx.fillText("BIKE SHOP", UW / 2, 38);
  words(ctx, `CASH  $${world.cash.toLocaleString("en-US")}`, UW / 2, 54, 9, "#9be39b", "center");
  BIKES.forEach((bike, i) => {
    const x = 12 + i * 102;
    const on = i === world.pick;
    ctx.fillStyle = on ? "rgba(255,210,63,0.16)" : "rgba(255,255,255,0.05)";
    ctx.fillRect(x, 66, 92, 126);
    if (on) {
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, 66.5, 91, 125);
    }
    const img = art.rider(bike.look, "ride", false);
    ctx.drawImage(img, x + 46 - img.width / BAKE / 2, 72, img.width / BAKE, img.height / BAKE);
    words(ctx, bike.name, x + 46, 142, 8, on ? GOLD : INK, "center");
    const stat = (label: string, v: number, y: number) => {
      words(ctx, label, x + 8, y + 5, 6, "#bdbdbd");
      ctx.fillStyle = "#2a2a2a";
      ctx.fillRect(x + 40, y, 44, 4);
      ctx.fillStyle = "#4fd16a";
      ctx.fillRect(x + 40, y, Math.round(44 * v), 4);
    };
    stat("SPEED", (bike.top - 0.9) / 0.3, 150);
    stat("PICKUP", (bike.accel - 0.8) / 0.6, 160);
    stat("TOUGH", (1.4 - bike.tough) / 0.8, 170);
    const tag = i <= world.owned ? (i === world.bike ? "RIDING" : "OWNED") : `$${bike.price.toLocaleString("en-US")}`;
    words(ctx, tag, x + 46, 186, 8, i <= world.owned ? "#9be39b" : world.cash >= bike.price ? INK : "#ff8a7a", "center");
  });
  const picked = BIKES[world.pick];
  const action = world.pick <= world.owned ? "ENTER  RIDE IT" : world.cash >= picked.price ? "ENTER  BUY IT" : "WIN MORE CASH FOR THIS ONE";
  words(ctx, "LEFT / RIGHT  LOOK", UW / 2, 204, 7, "#bdbdbd", "center");
  if (Math.floor(world.t / 30) % 2 === 0) words(ctx, action, UW / 2, 228, 10, INK, "center");
}

function banner(ctx: CanvasRenderingContext2D, head: string, sub: string) {
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(0, UH / 2 - 26, UW, 46);
  words(ctx, head, UW / 2, UH / 2 - 4, 14, INK, "center");
  words(ctx, sub, UW / 2, UH / 2 + 12, 8, "#d8d8d8", "center");
}

function overlay(ctx: CanvasRenderingContext2D, world: World, art: Art, focused: boolean) {
  if (world.phase === "title") {
    title(ctx, world);
    return;
  }
  if (world.phase === "shop") {
    shop(ctx, world, art);
    if (world.message) words(ctx, world.message.text, UW / 2, 214, 9, "#ff8a7a", "center");
    return;
  }
  hud(ctx, world);
  if (world.message) {
    const fade = Math.min(1, world.message.t / 20);
    ctx.globalAlpha = fade;
    words(ctx, world.message.text, UW / 2, 46, 14, GOLD, "center", POSTER);
    ctx.globalAlpha = 1;
  }
  if (world.phase === "grid") {
    countdown(ctx, world.t < 60 ? "3" : world.t < 120 ? "2" : "1", "#ffffff");
    if (world.taunt) words(ctx, world.taunt, UW / 2, 150, 8, INK, "center");
  }
  if (world.phase === "race" && world.t < 45) countdown(ctx, "GO!", GOLD);
  if (world.phase === "result") card(ctx, world);
  if (!focused) banner(ctx, "PAUSED", "CLICK TO RIDE");
}
