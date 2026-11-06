// Draws a frame of the game: the sky and its hills, the tiles in view, the
// pole and the gate, the foes, the hero, what flies about, the score along
// the top, and the cards between levels. Reads the world, never changes it.
import { LEVELS, ROWS, TILE, type Theme } from "./levels";
import type { Art } from "./sprites";
import { H, W, type World } from "./game";

const INK = "#ffffff";
const SHADOW = "#000000";
const COIN = "#f6c544";
const COIN_EDGE = "#b07a12";
const BONUS = "#e8a92e";
const BONUS_LIGHT = "#f8d68a";
const BONUS_DARK = "#8a5410";
const SPENT = "#8a5a3a";
const SPENT_LIGHT = "#b07c58";
const SPENT_DARK = "#4e301c";
const OUTLINE = "#1a1a2e";
const CLOUD_RIM = "#6fb6dc";
const CLOUD_SHADE = "#d4ecf8";
const CHARM = "#4fd6e8";
const CHARM_LIGHT = "#c8f8ff";
const CHARM_DARK = "#17808f";
const POLE = "#d8dde3";
const PENNANT = "#3ec46d";
const GATE = "#6f6a78";
const GATE_DARK = "#2a2633";
const NIGHT = "#0b0a14";

export function draw(ctx: CanvasRenderingContext2D, world: World, art: Art, focused: boolean) {
  ctx.imageSmoothingEnabled = false;
  if (world.phase === "card" || world.phase === "over" || world.phase === "won") {
    cardFrame(ctx, world, art);
  } else {
    scene(ctx, world, art);
    if (world.phase === "title") titleFrame(ctx, world);
  }
  hud(ctx, world);
  if (!focused && world.phase !== "title") banner(ctx, "PAUSED", "CLICK TO PLAY");
}

function scene(ctx: CanvasRenderingContext2D, world: World, art: Art) {
  const theme = world.theme;
  const cam = Math.round(world.camera);
  ctx.fillStyle = theme.sky;
  ctx.fillRect(0, 0, W, H);
  backdrop(ctx, theme, cam);
  bushes(ctx, world, cam);

  const first = Math.floor(cam / TILE);
  for (let col = first; col <= first + W / TILE + 1; col++)
    for (let row = 0; row < ROWS; row++) {
      const letter = world.map[row]?.[col];
      if (!letter || letter === ".") continue;
      const bump = world.bumps.find((b) => b.col === col && b.row === row);
      const lift = bump ? Math.round(Math.sin((bump.t / 8) * Math.PI) * 4) : 0;
      tile(ctx, world, letter, col, row, col * TILE - cam, row * TILE - lift);
    }

  goal(ctx, world, cam);

  for (const foe of world.foes) {
    if (!foe.awake) continue;
    const step = Math.floor(foe.stride) % 2 === 0;
    const image = foe.kind === "walker" ? (step ? art.walker1 : art.walker2) : step ? art.spiky1 : art.spiky2;
    const x = Math.round(foe.x - 1 - cam);
    const y = Math.round(foe.y - 3);
    if (foe.squashed > 0) ctx.drawImage(image, 0, 4, 16, 12, x, y + 9, 16, 6);
    else sprite(ctx, image, x, y, foe.vx > 0 ? -1 : 1, foe.flipped);
  }

  for (const charm of world.charms) {
    const bob = charm.t > TILE ? Math.round(Math.sin(charm.t / 10) * 1.5) : 0;
    gem(ctx, Math.round(charm.x - cam), Math.round(charm.y - 10 + bob), world.tick);
  }

  const hero = world.hero;
  const blinking = hero.safe > 0 && Math.floor(hero.safe / 4) % 2 === 0;
  if (!hero.hidden && !blinking) {
    const running = Math.abs(hero.vx) > 0.2;
    const poses = hero.charged ? art.glow : art;
    const image =
      world.phase === "dying" || !hero.ground ? poses.jump : running ? (Math.floor(hero.stride) % 2 === 0 ? poses.run1 : poses.run2) : poses.stand;
    sprite(ctx, image, Math.round(hero.x - 2 - cam), Math.round(hero.y - 1), hero.facing, false);
  }

  for (const spark of world.sparks) {
    const x = Math.round(spark.x - cam);
    const y = Math.round(spark.y);
    ctx.fillStyle = CHARM_DARK;
    ctx.fillRect(x - Math.sign(spark.vx) * 5, y + 1, 4, 2);
    ctx.fillStyle = world.tick % 4 < 2 ? INK : CHARM_LIGHT;
    ctx.fillRect(x, y + 1, 4, 2);
    ctx.fillRect(x + 1, y, 2, 4);
  }

  for (const bit of world.bits) {
    const x = Math.round(bit.x - cam);
    const y = Math.round(bit.y);
    if (bit.kind === "coin") coin(ctx, x, y, world.tick);
    else if (bit.kind === "debris") {
      ctx.fillStyle = theme.brick;
      ctx.fillRect(x, y, 5, 5);
      ctx.fillStyle = theme.mortar;
      ctx.fillRect(x, y + 4, 5, 1);
    } else text(ctx, bit.text, x, y, 8, "left");
  }
}

/** Hills far and near and drifting clouds, each sliding slower than the ground so the sky has depth. */
function backdrop(ctx: CanvasRenderingContext2D, theme: Theme, cam: number) {
  if (theme.clouds)
    for (let i = -1; i < 4; i++) cloud(ctx, Math.round(i * 120 - ((cam * 0.15) % 120) + 30), 40 + ((i + 4) % 3) * 14);
  mounds(ctx, theme.far, cam * 0.25, 180, 60, 13 * TILE);
  mounds(ctx, theme.near, cam * 0.5, 130, 28, 13 * TILE);
}

function mounds(ctx: CanvasRenderingContext2D, colour: string, shift: number, every: number, height: number, base: number) {
  ctx.fillStyle = colour;
  for (let i = -1; i < W / every + 2; i++) {
    const x = i * every - (shift % every);
    ctx.beginPath();
    ctx.ellipse(x + every / 2, base, every / 2, height, 0, Math.PI, 0);
    ctx.fill();
  }
}

function tile(ctx: CanvasRenderingContext2D, world: World, letter: string, col: number, row: number, x: number, y: number) {
  const theme = world.theme;
  if (letter === "#") {
    ctx.fillStyle = theme.ground;
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = theme.groundDark;
    ctx.fillRect(x + ((col * 7) % 11), y + 6 + ((row * 5) % 7), 2, 2);
    ctx.fillRect(x + ((col * 3 + 8) % 13), y + 3 + ((col + row) % 9), 2, 2);
    if (world.map[row - 1]?.[col] !== "#") {
      ctx.fillStyle = theme.groundTop;
      ctx.fillRect(x, y, TILE, 4);
      ctx.fillRect(x + 2 + (col % 3) * 4, y + 4, 3, 2);
    }
  } else if (letter === "B") {
    ctx.fillStyle = theme.brick;
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = theme.mortar;
    ctx.fillRect(x, y, TILE, 1);
    ctx.fillRect(x, y + 8, TILE, 1);
    ctx.fillRect(x + 4, y + 1, 1, 7);
    ctx.fillRect(x + 12, y + 9, 1, 7);
  } else if (letter === "*" || letter === "c") {
    block(ctx, x, y, BONUS, BONUS_LIGHT, BONUS_DARK);
    const glint = [BONUS_DARK, BONUS_DARK, INK, BONUS_LIGHT][Math.floor(world.tick / 10) % 4];
    ctx.fillStyle = glint;
    ctx.fillRect(x + 7, y + 4, 2, 8);
    ctx.fillRect(x + 4, y + 7, 8, 2);
    ctx.fillRect(x + 6, y + 6, 4, 4);
  } else if (letter === "u") {
    block(ctx, x, y, SPENT, SPENT_LIGHT, SPENT_DARK);
  } else if (letter === "=") {
    ctx.fillStyle = theme.stoneDark;
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = theme.stoneLight;
    ctx.fillRect(x, y, TILE - 1, TILE - 1);
    ctx.fillStyle = theme.stone;
    ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
  } else if (letter === "o") {
    coin(ctx, x + 4, y + 2, world.tick);
  }
}

/** A raised block: a dark rim, light on its top and left, shade on its bottom and right, a rivet in each corner. */
function block(ctx: CanvasRenderingContext2D, x: number, y: number, face: string, light: string, dark: string) {
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(x, y, TILE, TILE);
  ctx.fillStyle = dark;
  ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
  ctx.fillStyle = light;
  ctx.fillRect(x + 1, y + 1, TILE - 3, TILE - 3);
  ctx.fillStyle = face;
  ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
  ctx.fillStyle = dark;
  for (const [dx, dy] of [[3, 3], [12, 3], [3, 12], [12, 12]]) ctx.fillRect(x + dx, y + dy, 1, 1);
}

/** The charm: a cyan crystal with a glint that runs down it. */
function gem(ctx: CanvasRenderingContext2D, x: number, y: number, tick: number) {
  const rows = [[3, 4], [2, 6], [1, 8], [0, 10], [0, 10], [1, 8], [2, 6], [3, 4], [4, 2]];
  rows.forEach(([dx, w], dy) => {
    ctx.fillStyle = CHARM_DARK;
    ctx.fillRect(x + dx, y + dy, w, 1);
    ctx.fillStyle = CHARM;
    ctx.fillRect(x + dx + 1, y + dy, Math.max(0, w - 2), 1);
  });
  ctx.fillStyle = CHARM_LIGHT;
  ctx.fillRect(x + 3, y + 2, 2, 2);
  ctx.fillStyle = INK;
  ctx.fillRect(x + 5, y + (Math.floor(tick / 6) % 8), 1, 1);
}

/** A puffy cloud with a soft blue rim and a shaded underside. */
function cloud(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const puffs = [[0, 8, 36, 10], [4, 4, 12, 6], [12, 0, 14, 10], [24, 4, 10, 6]];
  ctx.fillStyle = CLOUD_RIM;
  for (const [dx, dy, w, h] of puffs) ctx.fillRect(x + dx - 1, y + dy - 1, w + 2, h + 2);
  ctx.fillStyle = INK;
  for (const [dx, dy, w, h] of puffs) ctx.fillRect(x + dx, y + dy, w, h);
  ctx.fillStyle = CLOUD_SHADE;
  ctx.fillRect(x + 2, y + 15, 32, 3);
}

/** Bushes sitting on the ground, spaced by a fixed rule so they stay put as the camera moves. */
function bushes(ctx: CanvasRenderingContext2D, world: World, cam: number) {
  const first = Math.floor(cam / TILE) - 3;
  for (let col = first; col <= first + W / TILE + 6; col++) {
    if (col < 0 || (col * 7) % 11 !== 3) continue;
    if (world.map[12]?.[col] !== "." || world.map[13]?.[col] !== "#") continue;
    const x = col * TILE - cam;
    const base = 13 * TILE;
    const lumps = 1 + (col % 3);
    for (const [colour, grow] of [[world.theme.groundDark, 1], [world.theme.groundTop, 0]] as const) {
      ctx.fillStyle = colour;
      for (let i = 0; i < lumps; i++) {
        ctx.beginPath();
        ctx.ellipse(x + 8 + i * 12, base, 9 + grow, 9 + grow, 0, Math.PI, 0);
        ctx.fill();
      }
    }
  }
}

function coin(ctx: CanvasRenderingContext2D, x: number, y: number, tick: number) {
  const width = [8, 6, 2, 6][Math.floor(tick / 8) % 4];
  const left = x + (8 - width) / 2;
  ctx.fillStyle = COIN_EDGE;
  ctx.fillRect(left, y, width, 12);
  ctx.fillStyle = COIN;
  ctx.fillRect(left + 1, y + 1, Math.max(1, width - 2), 10);
}

/** The pole with its pennant and ball, and the stone gate the hero walks into after it. */
function goal(ctx: CanvasRenderingContext2D, world: World, cam: number) {
  const x = world.goal - cam;
  if (x < -8 * TILE || x > W + 8 * TILE) return;
  const top = 3 * TILE;
  ctx.fillStyle = POLE;
  ctx.fillRect(x - 1, top + 6, 2, 12 * TILE - top - 6);
  ctx.beginPath();
  ctx.arc(x, top + 4, 4, 0, Math.PI * 2);
  ctx.fill();
  const drop = world.phase === "clear" ? Math.min(world.hero.y - top, 8 * TILE) : 0;
  ctx.fillStyle = PENNANT;
  ctx.beginPath();
  ctx.moveTo(x + 1, top + 10 + Math.max(0, drop));
  ctx.lineTo(x + 15, top + 15 + Math.max(0, drop));
  ctx.lineTo(x + 1, top + 20 + Math.max(0, drop));
  ctx.fill();

  const gate = x + 4 * TILE;
  const base = 13 * TILE;
  ctx.fillStyle = GATE;
  ctx.fillRect(gate, base - 4 * TILE, 3 * TILE, 4 * TILE);
  for (let i = 0; i < 3; i++) ctx.fillRect(gate + i * TILE + 2, base - 4 * TILE - 6, TILE - 4, 6);
  ctx.fillStyle = GATE_DARK;
  ctx.fillRect(gate + TILE, base - 2 * TILE, TILE, 2 * TILE);
  ctx.beginPath();
  ctx.arc(gate + TILE * 1.5, base - 2 * TILE, TILE / 2, Math.PI, 0);
  ctx.fill();
}

function sprite(ctx: CanvasRenderingContext2D, image: HTMLCanvasElement, x: number, y: number, facing: number, upsideDown: boolean) {
  ctx.save();
  ctx.translate(x + (facing < 0 ? image.width : 0), y + (upsideDown ? image.height : 0));
  ctx.scale(facing < 0 ? -1 : 1, upsideDown ? -1 : 1);
  ctx.drawImage(image, 0, 0);
  ctx.restore();
}

function text(ctx: CanvasRenderingContext2D, words: string, x: number, y: number, size: number, align: CanvasTextAlign) {
  ctx.font = `bold ${size}px ui-monospace, Menlo, monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = "top";
  ctx.fillStyle = SHADOW;
  ctx.fillText(words, x + 1, y + 1);
  ctx.fillStyle = INK;
  ctx.fillText(words, x, y);
}

function hud(ctx: CanvasRenderingContext2D, world: World) {
  const columns: [string, string, number][] = [
    ["SCORE", String(world.score).padStart(6, "0"), 10],
    ["COINS", `x${String(world.coins).padStart(2, "0")}`, 72],
    ["LEVEL", String(world.level + 1), 124],
    ["TIME", world.phase === "title" ? "" : String(Math.max(0, world.time)).padStart(3, "0"), 172],
    ["LIVES", String(world.lives), 216],
  ];
  for (const [label, value, x] of columns) {
    text(ctx, label, x, 6, 8, "left");
    text(ctx, value, x, 16, 8, "left");
  }
  ctx.fillStyle = COIN_EDGE;
  ctx.fillRect(64, 16, 5, 8);
  ctx.fillStyle = COIN;
  ctx.fillRect(65, 17, 3, 6);
}

function banner(ctx: CanvasRenderingContext2D, title: string, line: string) {
  ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
  ctx.fillRect(0, H / 2 - 26, W, 52);
  text(ctx, title, W / 2, H / 2 - 16, 16, "center");
  text(ctx, line, W / 2, H / 2 + 6, 8, "center");
}

function titleFrame(ctx: CanvasRenderingContext2D, world: World) {
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.fillRect(24, 52, W - 48, 104);
  text(ctx, "MARIO", W / 2, 64, 24, "center");
  text(ctx, "← → MOVE  SPACE JUMP  SHIFT RUN  C THROW", W / 2, 104, 8, "center");
  text(ctx, "STOMP WALKERS · NEVER SPIKIES", W / 2, 118, 8, "center");
  if (Math.floor(world.tick / 30) % 2 === 0) text(ctx, "PRESS ENTER", W / 2, 138, 8, "center");
}

function cardFrame(ctx: CanvasRenderingContext2D, world: World, art: Art) {
  ctx.fillStyle = NIGHT;
  ctx.fillRect(0, 0, W, H);
  if (world.phase === "card") {
    text(ctx, `LEVEL ${world.level + 1}`, W / 2, 84, 16, "center");
    text(ctx, LEVELS[world.level].name.toUpperCase(), W / 2, 106, 8, "center");
    ctx.drawImage(art.stand, W / 2 - 24, 128);
    text(ctx, `x ${world.lives}`, W / 2 + 2, 132, 8, "left");
  } else if (world.phase === "over") {
    text(ctx, "GAME OVER", W / 2, 96, 16, "center");
    if (world.timer <= 0) text(ctx, "PRESS ENTER", W / 2, 128, 8, "center");
  } else {
    text(ctx, "YOU MADE IT", W / 2, 84, 16, "center");
    text(ctx, `SCORE ${world.score}`, W / 2, 112, 8, "center");
    if (world.timer <= 0) text(ctx, "PRESS ENTER", W / 2, 132, 8, "center");
  }
}
