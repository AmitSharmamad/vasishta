// Draws a frame on the 320 by 240 screen: the banded sky, the clouds and the
// far hills, the road painted a row of pixels at a time from the camera behind
// your bike (each hill hiding what lies behind it), then far to near what
// stands by the road, the traffic and the riders, and the dashboard at the
// foot. Reads the world, never changes it.
import { letter, measure } from "./font";
import { BIKES, CAM_H, MAX, bikeOf, gearOf, ordinal, place, pose, progress, racers, type Spark, type World } from "./game";
import { COURSES, ROAD, SEGMENT, heightAt, segmentAt, type Course, type Point, type Segment } from "./road";
import { LOOKS, type Art } from "./sprites";

export const W = 320;
export const H = 240;
/** The road is seen above the dashboard. */
const VIEW = 204;
const HORIZON = 86;
/** Screen pixels from the horizon down to the road under your bike. */
const DROP = 110;
const DEPTH = 1;
const PLAYER_Z = CAM_H * DEPTH;
const DRAW = 300;
const RUMBLE = 3;
const INK = "#ffffff";
const GOLD = "#ffd23f";
const BLOCKS = 12;

type Thing = { z: number; x: number; img: HTMLCanvasElement; lift: number; shadow: boolean; spark?: Spark };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Colours mixed toward the fog, kept by colour and step. */
const fogged = new Map<string, string>();
function fog(color: string, toward: string, step: number) {
  if (step <= 0) return color;
  const key = `${color}${toward}${step}`;
  const done = fogged.get(key);
  if (done) return done;
  const a = parseInt(color.slice(1), 16);
  const b = parseInt(toward.slice(1), 16);
  const k = step / 8;
  const mix = (s: number) => Math.round(lerp((a >> s) & 255, (b >> s) & 255, k));
  const made = `#${((mix(16) << 16) | (mix(8) << 8) | mix(0)).toString(16).padStart(6, "0")}`;
  fogged.set(key, made);
  return made;
}

/** Each course's sky in bands, dithered where two bands meet, as the old consoles drew a gradient. */
const skies = new Map<string, HTMLCanvasElement>();
function sky(course: Course) {
  const done = skies.get(course.name);
  if (done) return done;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = HORIZON + 4;
  const g = canvas.getContext("2d")!;
  const bands = 12;
  const colorAt = (i: number) => {
    const t = i / (bands - 1);
    return t < 0.5 ? fog(course.sky[0], course.sky[1], Math.round(t * 2 * 8)) : fog(course.sky[1], course.sky[2], Math.round((t - 0.5) * 2 * 8));
  };
  const h = canvas.height / bands;
  for (let i = 0; i < bands; i++) {
    g.fillStyle = colorAt(i);
    g.fillRect(0, Math.floor(i * h), W, Math.ceil(h));
    if (i + 1 < bands) {
      g.fillStyle = colorAt(i + 1);
      const y = Math.floor((i + 1) * h) - 2;
      for (let x = 0; x < W; x += 2) g.fillRect(x + (y % 2), y, 1, 1);
      for (let x = 0; x < W; x += 2) g.fillRect(x + ((y + 1) % 2), y + 1, 1, 1);
    }
  }
  skies.set(course.name, canvas);
  return canvas;
}

export function draw(ctx: CanvasRenderingContext2D, world: World, art: Art, focused: boolean) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, VIEW);
  ctx.clip();
  if (world.shake > 0) ctx.translate(Math.round((Math.random() - 0.5) * world.shake * 0.6), Math.round((Math.random() - 0.5) * world.shake * 0.4));
  scene(ctx, world, art);
  ctx.restore();
  screens(ctx, world, art, focused);
}

function project(p: Point, camX: number, dy: number, dz: number) {
  p.scale = DEPTH / dz;
  p.x = W / 2 - p.scale * camX * (W / 2);
  p.y = HORIZON - p.scale * dy * DROP;
  p.w = p.scale * ROAD * (W / 2);
}

function scene(ctx: CanvasRenderingContext2D, world: World, art: Art) {
  const { track, player: p } = world;
  const course = track.course;
  const segments = track.segments;

  ctx.drawImage(sky(course), 0, 0);
  const cloud = art.cloud;
  for (let i = 0; i < 6; i++) {
    const x = ((((i * 97 - world.sky * 0.5) % 420) + 420) % 420) - 60;
    ctx.drawImage(cloud, Math.round(x), 6 + ((i * 23) % 34));
  }
  const back = art.backdrop(course.backdrop);
  const shift = ((Math.round(world.sky * 1.6) % back.width) + back.width) % back.width;
  ctx.drawImage(back, -shift, HORIZON - back.height + 6);
  ctx.drawImage(back, back.width - shift, HORIZON - back.height + 6);
  ctx.fillStyle = course.ground[0];
  ctx.fillRect(0, HORIZON + 6, W, VIEW - HORIZON);

  const camZ = Math.max(0, p.z - PLAYER_Z);
  const base = segmentAt(track, camZ);
  const pct = (camZ - base.z) / SEGMENT;
  const ground = heightAt(track, p.z);
  const camY = ground + CAM_H + (p.y - ground) * 0.5;
  const camX = p.x * ROAD;
  const count = Math.min(DRAW, segments.length - base.index);

  let x = 0;
  let dx = -base.curve * pct;
  let maxy = VIEW;
  for (let n = 0; n < count; n++) {
    const s = segments[base.index + n];
    s.fog = Math.min(8, Math.floor((n / DRAW) ** 1.6 * 10));
    project(s.p1, camX - x, s.y1 - camY, s.z - camZ);
    project(s.p2, camX - x - dx, s.y2 - camY, s.z + SEGMENT - camZ);
    x += dx;
    dx += s.curve;
    s.clip = maxy;
    if (s.z - camZ <= DEPTH || s.p2.y >= s.p1.y || s.p2.y >= maxy) continue;
    rows(ctx, course, s, maxy, track.finishZ);
    maxy = s.p2.y;
  }

  const things = gather(world, art, base.index, count);
  for (let n = count - 1; n > 0; n--) {
    const s = segments[base.index + n];
    if (s.z - camZ <= DEPTH) continue;
    for (const prop of s.props) {
      const at = s.p1.x + s.p1.scale * prop.offset * ROAD * (W / 2);
      sprite(ctx, art.prop(prop.kind, prop.look), s.p1.scale * CAM_H, at, s.p1.y, s.clip, s.fog);
    }
    const here = things.get(s.index);
    if (here) {
      here.sort((a, b) => b.z - a.z);
      for (const t of here) thing(ctx, s, t);
    }
  }
}

/** One segment of road, a row of pixels at a time: ground, verge, tarmac and its paint, faded toward the fog. */
function rows(ctx: CanvasRenderingContext2D, course: Course, s: Segment, maxy: number, finishZ: number) {
  const a = s.p1;
  const b = s.p2;
  const alt = Math.floor(s.index / RUMBLE) % 2;
  const f = s.fog;
  const ground = fog(course.ground[alt], course.fog, f);
  const verge = fog(course.verge[alt], course.fog, f);
  const road = fog(course.road[alt], course.fog, f);
  const line = fog(course.line, course.fog, f);
  const center = fog(course.center, course.fog, f);
  const flag = s.z === finishZ || s.index === 30;
  // Both edges round the same way, so one segment's top row is the next one's bottom and no row is left out.
  const top = Math.max(0, Math.round(b.y));
  const bottom = Math.min(Math.round(a.y), Math.round(maxy));
  const band = (y: number, cx: number, w: number, u0: number, u1: number, color: string) => {
    const x0 = Math.round(cx + w * u0);
    const x1 = Math.round(cx + w * u1);
    if (x1 > x0) {
      ctx.fillStyle = color;
      ctx.fillRect(x0, y, x1 - x0, 1);
    }
  };
  for (let y = top; y < bottom; y++) {
    const t = (y + 0.5 - a.y) / (b.y - a.y);
    const cx = lerp(a.x, b.x, t);
    const w = lerp(a.w, b.w, t);
    ctx.fillStyle = ground;
    ctx.fillRect(0, y, W, 1);
    band(y, cx, w, -course.vergeW, course.vergeW, verge);
    band(y, cx, w, -1, 1, road);
    if (flag) {
      for (let k = 0; k < 12; k++) band(y, cx, w, -1 + k / 6, -1 + (k + 1) / 6, (k + (y >> 1)) % 2 ? "#f4f4f0" : "#16151a");
      continue;
    }
    band(y, cx, w, -0.96, -0.91, line);
    band(y, cx, w, 0.91, 0.96, line);
    if (course.lanes === 1) {
      if (alt) band(y, cx, w, -0.025, 0.025, center);
    } else {
      band(y, cx, w, -0.04, -0.012, center);
      band(y, cx, w, 0.012, 0.04, center);
      if (alt) {
        band(y, cx, w, -0.52, -0.49, line);
        band(y, cx, w, 0.49, 0.52, line);
      }
    }
  }
}

/** A sprite standing on (x, y) at k screen pixels to its pixel, cut off below `clip` where a nearer hill hides it. */
function sprite(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, k: number, x: number, y: number, clip: number, fogStep: number, lift = 0) {
  const dw = img.width * k;
  const dh = img.height * k;
  if (dw < 1 || dh < 1) return;
  const dx = Math.round(x - dw / 2);
  const dy = Math.round(y - dh - lift);
  if (dx > W || dx + dw < 0) return;
  const cut = Math.max(0, dy + dh - clip);
  if (cut >= dh) return;
  const sh = img.height * (1 - cut / dh);
  // Far off, things fade into the haze with the road.
  if (fogStep > 4) ctx.globalAlpha = 1 - (fogStep - 4) / 5;
  ctx.drawImage(img, 0, 0, img.width, sh, dx, dy, Math.round(dw), Math.round(dh - cut));
  ctx.globalAlpha = 1;
}

const shadows = new Map<number, HTMLCanvasElement>();
/** A soft dark oval under a bike or a car, made once per width. */
function shadowOf(w: number) {
  const key = Math.max(4, Math.round(w));
  const done = shadows.get(key);
  if (done) return done;
  const canvas = document.createElement("canvas");
  canvas.width = key;
  canvas.height = Math.max(2, Math.round(key / 6));
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#000000";
  const ry = canvas.height / 2;
  for (let y = 0; y < canvas.height; y++) {
    const half = (key / 2) * Math.sqrt(1 - ((y + 0.5 - ry) / ry) ** 2);
    g.fillRect(Math.round(key / 2 - half), y, Math.round(half * 2), 1);
  }
  shadows.set(key, canvas);
  return canvas;
}

function thing(ctx: CanvasRenderingContext2D, s: Segment, t: Thing) {
  const u = Math.max(0, Math.min(1, (t.z - s.z) / SEGMENT));
  const scale = lerp(s.p1.scale, s.p2.scale, u);
  const x = lerp(s.p1.x, s.p2.x, u) + scale * t.x * ROAD * (W / 2);
  const y = lerp(s.p1.y, s.p2.y, u);
  const k = scale * CAM_H;
  if (t.spark) {
    burst(ctx, t.spark, Math.round(x), Math.round(y - t.spark.h * scale * DROP), Math.max(1, Math.round(k * 2)));
    return;
  }
  if (t.shadow && y <= s.clip) {
    const shade = shadowOf(t.img.width * k * 0.8);
    ctx.globalAlpha = 0.3;
    ctx.drawImage(shade, Math.round(x - shade.width / 2), Math.round(y - shade.height / 2));
    ctx.globalAlpha = 1;
  }
  sprite(ctx, t.img, k, x, y, s.clip, s.fog, t.lift * scale * DROP);
}

/** Stars where a blow lands (white and bigger for a weapon), or a spray of sparks off a sliding bike. */
function burst(ctx: CanvasRenderingContext2D, s: Spark, x: number, y: number, size: number) {
  if (s.h < 100) {
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? GOLD : INK;
      ctx.fillRect(x + Math.round((Math.random() - 0.5) * size * 12), y - Math.round(Math.random() * size * 5), size, size);
    }
    return;
  }
  const grow = (s.big ? 14 : 8) - s.t + 2;
  ctx.fillStyle = s.big ? INK : GOLD;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + s.t * 0.3;
    const d = grow * size * 1.2;
    ctx.fillRect(Math.round(x + Math.cos(a) * d - size / 2), Math.round(y + Math.sin(a) * d - size / 2), size, size);
  }
  ctx.fillStyle = INK;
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
  for (const car of world.cars) put({ z: car.z, x: car.x, img: art.car(car.kind, car.color, car.dir < 0), lift: 0, shadow: true });
  const lamps = Math.floor(world.t / 8) % 2 ? 1 : 2;
  for (const r of world.riders) {
    if (r.down > 0) {
      put({ z: r.z, x: r.x, img: art.wreck(r.look, r.bv > MAX * 0.15 ? Math.floor(r.down / 3) : 0), lift: 0, shadow: true });
      const still = r.tv === 0 && r.th === 0;
      put({ z: r.tz, x: r.tx, img: still ? art.lying(r.look) : art.body(r.look, Math.floor(r.down / 4)), lift: r.th, shadow: false });
      continue;
    }
    const { lean, move } = pose(r.swing, r.move, r.lean);
    const img = art.rider(r.look, lean, move, r.side, r.weapon, r.cop ? lamps : 0);
    put({ z: r.z, x: r.x, img: r.hurt > 8 ? art.white(img) : img, lift: 0, shadow: true });
  }
  const p = world.player;
  const c = p.crash;
  const look = bikeOf(world).look;
  if (!c) {
    const { lean, move } = pose(p.swing, p.move, p.lean);
    const img = art.rider(look, lean, move, p.side, p.weapon);
    // The engine shakes the bike a pixel up and down, quicker the faster it goes.
    const sp = p.speed / MAX;
    const shudder = !p.air && sp > 0.15 && Math.floor(world.t / (sp > 0.7 ? 2 : 3)) % 2 ? 9 : 0;
    const air = p.y - heightAt(world.track, p.z);
    put({ z: p.z, x: p.x, img: p.hurt > 8 ? art.white(img) : img, lift: air + shudder, shadow: true });
  } else {
    put({ z: p.z, x: p.x, img: art.wreck(look, c.bv > MAX * 0.15 ? Math.floor(c.t / 3) : 0), lift: 0, shadow: true });
    const img = c.phase === "run" ? art.runner(look, Math.floor(c.t / 6)) : c.phase === "lie" ? art.lying(look) : art.body(look, Math.floor(c.t / 4));
    put({ z: c.z, x: c.x, img, lift: c.h, shadow: c.phase === "run" });
  }
  for (const spark of world.sparks) put({ z: spark.z, x: spark.x, img: art.cloud, lift: 0, shadow: false, spark });
  return buckets;
}

function words(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, align: CanvasTextAlign = "left", k = 1) {
  letter(ctx, text, x, y, color, align, k);
}

/** A row of lit blocks, green to red as it empties. */
function bar(ctx: CanvasRenderingContext2D, x: number, y: number, share: number) {
  const v = Math.max(0, Math.min(1, share));
  const lit = Math.ceil(v * BLOCKS);
  ctx.fillStyle = "#000000";
  ctx.fillRect(x - 1, y - 1, BLOCKS * 4 + 1, 7);
  const color = v > 0.5 ? "#4fd16a" : v > 0.25 ? "#f2c418" : "#ff4a3a";
  for (let i = 0; i < BLOCKS; i++) {
    ctx.fillStyle = i < lit ? color : "#2a2a30";
    ctx.fillRect(x + i * 4, y, 3, 5);
  }
}

/** A sunken box on the dashboard. */
function well(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = "#0a0a0e";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#3c3c48";
  ctx.fillRect(x, y + h, w, 1);
  ctx.fillRect(x + w, y, 1, h + 1);
}

/** The rev counter: needle round a dark dial, red past the shift. */
function dial(ctx: CanvasRenderingContext2D, cx: number, cy: number, rev: number) {
  const r = 14;
  for (let y = -r; y <= r; y++) {
    const half = Math.round(Math.sqrt(r * r - y * y));
    ctx.fillStyle = Math.abs(y) === r ? "#3c3c48" : "#121218";
    ctx.fillRect(cx - half, cy + y, half * 2, 1);
  }
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * 0.8 + (i / 8) * Math.PI * 1.4;
    ctx.fillStyle = i >= 7 ? "#ff4a3a" : "#d8d8d8";
    ctx.fillRect(Math.round(cx + Math.cos(a) * (r - 2)), Math.round(cy + Math.sin(a) * (r - 2)), 1, 1);
  }
  const a = Math.PI * 0.8 + Math.max(0, Math.min(1, rev)) * Math.PI * 1.4;
  ctx.fillStyle = "#ff3a2a";
  for (let d = 0; d < r - 3; d++) ctx.fillRect(Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d), 1, 1);
  ctx.fillStyle = "#c8c8c8";
  ctx.fillRect(cx - 1, cy - 1, 2, 2);
}

function clock(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}.${Math.floor((seconds * 10) % 10)}`;
}

/** The dashboard: your stamina and the bike's, the rev counter and speed, the mirror, your place and the rival beside you. */
function dash(ctx: CanvasRenderingContext2D, world: World, art: Art) {
  const p = world.player;
  ctx.fillStyle = "#1c1c24";
  ctx.fillRect(0, VIEW, W, H - VIEW);
  ctx.fillStyle = "#4a4a58";
  ctx.fillRect(0, VIEW, W, 1);
  ctx.fillStyle = "#08080c";
  ctx.fillRect(0, VIEW + 1, W, 1);

  const blink = p.hurt > 0 && Math.floor(world.t / 4) % 2;
  words(ctx, "YOU", 4, VIEW + 12, blink ? "#ff6a6a" : INK);
  bar(ctx, 28, VIEW + 6, p.stamina / 100);
  words(ctx, "BIKE", 4, VIEW + 23, INK);
  bar(ctx, 28, VIEW + 17, 1 - p.damage / 100);
  words(ctx, p.weapon.toUpperCase(), 4, VIEW + 33, p.weapon === "fist" ? "#8a8a96" : GOLD);

  const { gear, rev } = gearOf(world);
  dial(ctx, 96, VIEW + 18, p.crash ? 0 : rev);
  well(ctx, 114, VIEW + 5, 40, 27);
  words(ctx, String(Math.round((p.speed / MAX) * 130)).padStart(3, "0"), 116, VIEW + 20, INK, "left", 2);
  words(ctx, `MPH  ${gear}`, 116, VIEW + 30, "#9a9aa6");

  mirror(ctx, world, art);

  const where = ordinal(place(world));
  words(ctx, where, 244, VIEW + 17, GOLD, "left", 2);
  words(ctx, `/${racers(world)}`, 247 + measure(where, 2), VIEW + 17, INK);
  let near = null;
  for (const r of world.riders) if (r.down === 0 && Math.abs(r.z - p.z) < 1400 && (!near || Math.abs(r.z - p.z) < Math.abs(near.z - p.z))) near = r;
  if (near) {
    words(ctx, near.name, 244, VIEW + 26, near.cop ? "#8fb0ff" : INK);
    bar(ctx, 270, VIEW + 28, near.stamina / near.full);
  }
}

/** The mirror: the road behind, and who is coming up on you, nearer riders lower and bigger, the law flashing. */
function mirror(ctx: CanvasRenderingContext2D, world: World, art: Art) {
  const p = world.player;
  const course = world.track.course;
  const mx = 160;
  const my = VIEW + 4;
  const mw = 78;
  const mh = 28;
  ctx.fillStyle = "#08080c";
  ctx.fillRect(mx - 2, my - 2, mw + 4, mh + 4);
  ctx.fillStyle = "#8a8e98";
  ctx.fillRect(mx - 1, my - 1, mw + 2, mh + 2);
  ctx.save();
  ctx.beginPath();
  ctx.rect(mx, my, mw, mh);
  ctx.clip();
  ctx.fillStyle = course.sky[2];
  ctx.fillRect(mx, my, mw, 9);
  ctx.fillStyle = course.ground[0];
  ctx.fillRect(mx, my + 9, mw, mh - 9);
  const cx = mx + mw / 2 + p.x * 18;
  for (let y = 0; y < mh - 9; y++) {
    const half = 2 + y * 2.4;
    ctx.fillStyle = course.road[0];
    ctx.fillRect(Math.round(cx - half), my + 9 + y, Math.round(half * 2), 1);
  }
  const behind = world.riders.filter((r) => r.down === 0 && r.z < p.z && p.z - r.z < 5000).sort((a, b) => a.z - b.z);
  const lamps = Math.floor(world.t / 8) % 2 ? 1 : 2;
  for (const r of behind) {
    const near = 1 - (p.z - r.z) / 5000;
    const k = 0.12 + near * 0.3;
    const img = art.rider(r.look, 0, null, 1, r.weapon, r.cop ? lamps : 0);
    const w = img.width * k;
    const h = img.height * k;
    const x = mx + mw / 2 - (r.x - p.x) * 30 * (0.4 + near);
    const y = my + 10 + near * 18;
    ctx.drawImage(img, Math.round(x - w / 2), Math.round(y - h), Math.round(w), Math.round(h));
  }
  ctx.restore();
}

/** The thin strip across the top: the course start to flag, the pack on it, you in gold, and the clock. */
function course(ctx: CanvasRenderingContext2D, world: World) {
  const { player: p, track } = world;
  const x0 = 8;
  const x1 = 250;
  const at = (z: number) => Math.round(x0 + progress(track, z) * (x1 - x0));
  ctx.fillStyle = "#000000";
  ctx.fillRect(x0 - 1, 5, x1 - x0 + 2, 4);
  ctx.fillStyle = "#6a6a74";
  ctx.fillRect(x0, 6, x1 - x0, 2);
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 3; j++) {
      ctx.fillStyle = (i + j) % 2 ? "#000000" : INK;
      ctx.fillRect(x1 + 2 + i * 2, 4 + j * 2, 2, 2);
    }
  for (const r of world.riders) {
    ctx.fillStyle = r.cop ? (Math.floor(world.t / 8) % 2 ? "#5a8cff" : "#ff3a3a") : LOOKS[r.look].helmet;
    ctx.fillRect(at(r.z) - 1, 4, 2, 6);
  }
  ctx.fillStyle = GOLD;
  ctx.fillRect(at(p.z) - 1, 3, 3, 8);
  words(ctx, clock(world.time), W - 6, 12, INK, "right");
}

function dim(ctx: CanvasRenderingContext2D, alpha: number) {
  ctx.fillStyle = `rgba(6,6,12,${alpha})`;
  ctx.fillRect(0, 0, W, H);
}

function blinkOn(world: World) {
  return Math.floor(world.t / 30) % 2 === 0;
}

function title(ctx: CanvasRenderingContext2D, world: World) {
  dim(ctx, 0.45);
  // The name in two tones, yellow over orange, on a dark red drop.
  words(ctx, "THROTTLE", W / 2 + 3, 70, "#8a1410", "center", 5);
  words(ctx, "THROTTLE", W / 2, 67, "#ff9a1a", "center", 5);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, 50);
  ctx.clip();
  words(ctx, "THROTTLE", W / 2, 67, "#ffe070", "center", 5);
  ctx.restore();
  words(ctx, "STREET  BIKE  BRAWL", W / 2, 86, INK, "center");
  const lines = ["UP GAS   DOWN BRAKE   LEFT/RIGHT STEER", "Z / X  PUNCH LEFT / RIGHT", "C / V  KICK LEFT / RIGHT", "KNOCK THEM OFF. TAKE THEIR CLUBS.", "FINISH TOP 3 ON ALL FIVE ROADS."];
  lines.forEach((line, i) => words(ctx, line, W / 2, 116 + i * 12, i < 3 ? "#d8d8d8" : GOLD, "center"));
  if (blinkOn(world)) words(ctx, "PRESS ENTER", W / 2, 196, INK, "center", 2);
}

function select(ctx: CanvasRenderingContext2D, world: World) {
  dim(ctx, 0.94);
  const save = world.save;
  words(ctx, `LEVEL ${save.level + 1}`, W / 2, 26, GOLD, "center", 3);
  words(ctx, `CASH $${save.cash.toLocaleString("en-US")}`, 12, 44, "#9be39b");
  words(ctx, BIKES[save.bike].name, W - 12, 44, INK, "right");
  const rows = [...COURSES.map((c) => c.name), "BIKE SHOP"];
  rows.forEach((name, i) => {
    const y = 66 + i * 22;
    const on = i === world.pick;
    if (on) {
      ctx.fillStyle = "rgba(255,210,63,0.18)";
      ctx.fillRect(24, y - 15, W - 48, 20);
      ctx.fillStyle = GOLD;
      ctx.fillRect(24, y - 15, 2, 20);
    }
    words(ctx, name, 36, y, on ? GOLD : INK, "left", 2);
    if (i < COURSES.length) words(ctx, save.qualified[i] ? "QUALIFIED" : "-", W - 36, y - 3, save.qualified[i] ? "#9be39b" : "#6a6a74", "right");
  });
  words(ctx, "QUALIFY ON ALL FIVE TO MOVE UP A LEVEL", W / 2, 212, "#bdbdbd", "center");
  if (blinkOn(world)) words(ctx, "UP / DOWN  CHOOSE    ENTER  GO", W / 2, 228, INK, "center");
}

function shop(ctx: CanvasRenderingContext2D, world: World, art: Art) {
  dim(ctx, 0.94);
  const save = world.save;
  words(ctx, "BIKE SHOP", W / 2, 28, GOLD, "center", 3);
  words(ctx, `CASH $${save.cash.toLocaleString("en-US")}`, W / 2, 44, "#9be39b", "center");
  BIKES.forEach((bike, i) => {
    const x = 6 + i * 78;
    const on = i === world.pick;
    ctx.fillStyle = on ? "rgba(255,210,63,0.16)" : "rgba(255,255,255,0.05)";
    ctx.fillRect(x, 54, 74, 142);
    if (on) {
      ctx.fillStyle = GOLD;
      ctx.fillRect(x, 54, 74, 1);
      ctx.fillRect(x, 195, 74, 1);
      ctx.fillRect(x, 54, 1, 142);
      ctx.fillRect(x + 73, 54, 1, 142);
    }
    const img = art.rider(bike.look, 0, null, 1, "fist");
    ctx.drawImage(img, x + 5, 60);
    words(ctx, bike.name, x + 37, 134, on ? GOLD : INK, "center");
    const stat = (label: string, v: number, y: number) => {
      words(ctx, label, x + 4, y + 5, "#bdbdbd");
      ctx.fillStyle = "#2a2a30";
      ctx.fillRect(x + 42, y, 28, 4);
      ctx.fillStyle = "#4fd16a";
      ctx.fillRect(x + 42, y, Math.round(28 * v), 4);
    };
    stat("SPEED", (bike.top - 0.85) / 0.4, 142);
    stat("PULL", (bike.accel - 0.8) / 0.62, 152);
    stat("TOUGH", (1.25 - bike.tough) / 0.6, 162);
    const owned = i <= save.owned;
    const tag = owned ? (i === save.bike ? "RIDING" : "OWNED") : `$${bike.price.toLocaleString("en-US")}`;
    words(ctx, tag, x + 37, 186, owned ? "#9be39b" : save.cash >= bike.price ? INK : "#ff8a7a", "center");
  });
  const picked = BIKES[world.pick];
  const action = world.pick <= save.owned ? "ENTER  RIDE IT" : save.cash >= picked.price ? "ENTER  BUY IT" : "WIN MORE CASH FOR THIS ONE";
  words(ctx, "LEFT / RIGHT  LOOK    ESC  BACK", W / 2, 212, "#bdbdbd", "center");
  if (blinkOn(world)) words(ctx, action, W / 2, 228, INK, "center");
}

function result(ctx: CanvasRenderingContext2D, world: World) {
  const r = world.result!;
  dim(ctx, 0.94);
  const head = r.kind === "placed" ? `${ordinal(r.place)} PLACE` : r.kind === "busted" ? "BUSTED!" : "BIKE WRECKED";
  words(ctx, head, W / 2, 30, r.qualified ? GOLD : "#ff5a4a", "center", 3);
  r.standings.forEach((s, i) => {
    const y = 50 + i * 11;
    const color = s.you ? GOLD : INK;
    words(ctx, `${i + 1}`.padStart(2, " "), 70, y, color, "right");
    ctx.fillStyle = LOOKS[s.look].helmet;
    ctx.fillRect(78, y - 6, 5, 5);
    words(ctx, s.name, 90, y, color);
    words(ctx, s.time === null ? "--" : clock(s.time), 250, y, color, "right");
  });
  const y = 172;
  if (r.kind === "placed") words(ctx, `PURSE  $${r.prize.toLocaleString("en-US")}`, W / 2, y, "#9be39b", "center");
  else words(ctx, `${r.kind === "busted" ? "FINE" : "REPAIRS"}  -$${r.cost.toLocaleString("en-US")}`, W / 2, y, "#ff8a7a", "center");
  words(ctx, `CASH  $${world.save.cash.toLocaleString("en-US")}`, W / 2, y + 12, INK, "center");
  const note = r.levelUp ? `ALL FIVE DONE. ON TO LEVEL ${world.save.level + 1}!` : r.qualified ? "QUALIFIED" : "FINISH TOP 3 TO QUALIFY";
  words(ctx, note, W / 2, y + 26, r.qualified ? GOLD : "#d8d8d8", "center");
  if (blinkOn(world)) words(ctx, "ENTER  CONTINUE", W / 2, 228, INK, "center");
}

function big(ctx: CanvasRenderingContext2D, text: string, color: string) {
  words(ctx, text, W / 2, 100, color, "center", 5);
}

function screens(ctx: CanvasRenderingContext2D, world: World, art: Art, focused: boolean) {
  if (world.phase === "title") {
    dash(ctx, world, art);
    title(ctx, world);
  }
  else if (world.phase === "select") select(ctx, world);
  else if (world.phase === "shop") shop(ctx, world, art);
  else if (world.phase === "result") result(ctx, world);
  if (world.phase === "title" || world.phase === "select" || world.phase === "shop" || world.phase === "result") {
    if (world.message && world.phase === "shop") words(ctx, world.message.text, W / 2, 205, "#ff8a7a", "center");
    if (!focused) pause(ctx);
    return;
  }
  dash(ctx, world, art);
  course(ctx, world);
  if (world.message) words(ctx, world.message.text, W / 2, 36, GOLD, "center", 2);
  if (world.phase === "grid") {
    big(ctx, world.t < 60 ? "3" : world.t < 120 ? "2" : "1", INK);
    if (world.taunt) words(ctx, world.taunt, W / 2, 130, INK, "center");
  }
  if (world.phase === "race" && world.t < 45) big(ctx, "GO!", GOLD);
  if (!focused) pause(ctx);
}

function pause(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillRect(0, H / 2 - 24, W, 40);
  words(ctx, "PAUSED", W / 2, H / 2 - 4, INK, "center", 2);
  words(ctx, "CLICK TO RIDE", W / 2, H / 2 + 10, "#d8d8d8", "center");
}

