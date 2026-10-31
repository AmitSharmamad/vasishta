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
const BONUS_DARK = "#8a5410";
const SPENT = "#8a5a3a";
const SPENT_DARK = "#4e301c";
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

  const hero = world.hero;
  if (!hero.hidden) {
    const running = Math.abs(hero.vx) > 0.2;
    const image =
      world.phase === "dying" || !hero.ground ? art.jump : running ? (Math.floor(hero.stride) % 2 === 0 ? art.run1 : art.run2) : art.stand;
    sprite(ctx, image, Math.round(hero.x - 2 - cam), Math.round(hero.y - 1), hero.facing, false);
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
  if (theme.clouds) {
    ctx.fillStyle = INK;
    for (let i = -1; i < 4; i++) {
      const x = i * 120 - ((cam * 0.15) % 120) + 30;
      const y = 40 + ((i + 4) % 3) * 14;
      ctx.fillRect(x, y, 32, 8);
      ctx.fillRect(x + 6, y - 6, 18, 6);
      ctx.fillRect(x + 4, y + 8, 26, 2);
    }
  }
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
  } else if (letter === "*") {
    ctx.fillStyle = BONUS_DARK;
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = BONUS;
    ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
    const glint = Math.floor(world.tick / 12) % 4 === 0 ? INK : BONUS_DARK;
    ctx.fillStyle = glint;
    ctx.fillRect(x + 7, y + 3, 2, 10);
    ctx.fillRect(x + 3, y + 7, 10, 2);
    ctx.fillRect(x + 5, y + 5, 6, 6);
  } else if (letter === "u") {
    ctx.fillStyle = SPENT_DARK;
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = SPENT;
    ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
    ctx.fillStyle = SPENT_DARK;
    for (const [dx, dy] of [[3, 3], [11, 3], [3, 11], [11, 11]]) ctx.fillRect(x + dx, y + dy, 2, 2);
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
  text(ctx, "← → MOVE   SPACE JUMP   SHIFT RUN", W / 2, 104, 8, "center");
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
