// Draws a frame of the game in 8-bit style at its own small size, which the
// window blows up in whole steps: the grey bar with the clock, the score and
// the lives left, then the yard (flat green, bevelled stone, brick crates
// casting their shadows) following the miner along, the hatch and prizes
// laid bare, bombs, fire, critters, the miner, and the black cards between
// stages. Reads the world, never changes it.
import { FIELD, H, ROWS, TILE, TOP, W, type Foe, type World } from "./game";
import { GLYPH, NES, write, type Art } from "./sprites";

export function draw(ctx: CanvasRenderingContext2D, world: World, art: Art, focused: boolean) {
  ctx.imageSmoothingEnabled = false;
  if (world.phase === "title") return title(ctx, world, art);
  if (world.phase === "card" || world.phase === "over") return card(ctx, world);

  const cam = camera(world);
  yard(ctx, world, art, cam);
  hud(ctx, world);
  if (world.phase === "clear") box(ctx, "STAGE CLEAR", world.time > 0 ? `BONUS ${world.time * 10}` : "");
  else if (!focused) box(ctx, "PAUSED", "CLICK TO PLAY");
}

/** Where the screen's left edge sits along the yard: centred on the miner, never past an end. */
function camera(world: World) {
  return Math.round(Math.min(Math.max(world.hero.x + TILE / 2 - W / 2, 0), FIELD - W));
}

function yard(ctx: CanvasRenderingContext2D, world: World, art: Art, cam: number) {
  const tick = world.tick;
  ctx.fillStyle = NES.field;
  ctx.fillRect(0, TOP, W, H - TOP);
  const first = Math.floor(cam / TILE);
  const solid = (col: number, row: number) => {
    const cell = world.map[row]?.[col];
    return cell === "wall" || cell === "crate";
  };
  for (let row = 0; row < ROWS; row++)
    for (let col = first; col <= first + W / TILE; col++) {
      const cell = world.map[row]?.[col];
      if (cell === undefined) continue;
      const x = col * TILE - cam;
      const y = row * TILE + TOP;
      if (cell === "wall") ctx.drawImage(art.hard, x, y);
      else if (cell === "crate") {
        const burn = world.burns.find((b) => b.col === col && b.row === row);
        if (!burn) ctx.drawImage(art.brick, x, y);
        else {
          // It glows, flickers, then crumbles from the top down.
          const sprite = burn.t > 20 && burn.t % 4 < 2 ? art.brick : art.ember;
          const keep = burn.t > 14 ? 16 : Math.ceil((burn.t / 14) * 16);
          ctx.drawImage(sprite, 0, 16 - keep, 16, keep, x, y + 16 - keep, 16, keep);
        }
      } else {
        // The blocks above and to the left cast a shadow on the ground.
        ctx.fillStyle = NES.shade;
        if (solid(col, row - 1)) ctx.fillRect(x, y, TILE, 3);
        if (solid(col - 1, row)) ctx.fillRect(x, y, 3, TILE);
        if (world.hatch.col === col && world.hatch.row === row) {
          // Once the critters are gone, its lid comes off and the ladder blinks.
          const open = world.foes.length === 0;
          ctx.drawImage(open && tick % 32 < 20 ? art.open : art.hatch, x, y);
        }
        const prize = world.prizes.get(`${col},${row}`);
        // Prizes blink so they catch the eye.
        if (prize && tick % 16 < 13) ctx.drawImage(art.prizes[prize], x, y);
      }
    }

  for (const bomb of world.bombs) {
    const beat = bomb.fuse < 50 ? 6 : 12;
    const frame = [0, 1, 2, 1][Math.floor(tick / beat) % 4];
    ctx.drawImage(art.bomb[frame], bomb.col * TILE - cam, bomb.row * TILE + TOP);
  }

  for (const flame of world.flames) {
    // Up to full size quickly, held, then shrinking away.
    const age = Math.min(30 - flame.t, flame.t);
    const size = Math.min(3, Math.floor(age / 2.5));
    ctx.drawImage(art.fire[flame.arm][size], flame.col * TILE - cam, flame.row * TILE + TOP);
  }

  for (const foe of world.foes) critter(ctx, foe, art, cam, tick);
  miner(ctx, world, art, cam);
  for (const point of world.points) write(ctx, point.text, point.x - cam, point.y + TOP - (45 - point.t) / 4, NES.white, "center");
}

function critter(ctx: CanvasRenderingContext2D, foe: Foe, art: Art, cam: number, tick: number) {
  const x = Math.round(foe.x) - cam;
  const y = Math.round(foe.y) + TOP;
  if (x < -TILE || x > W) return;
  if (foe.dead > 0) {
    // Caught: a white flash, then it flickers out.
    if (foe.dead > 28) ctx.drawImage(art.flash[foe.kind], x, y);
    else if (foe.dead % 4 < 2) ctx.drawImage(art.foes[foe.kind][0], x, y);
    return;
  }
  const frames = art.foes[foe.kind];
  const pace = foe.kind === "bat" ? 6 : 12;
  ctx.drawImage(frames[Math.floor((foe.stride + tick * 0.2) / pace) % 2], x, y);
}

function miner(ctx: CanvasRenderingContext2D, world: World, art: Art, cam: number) {
  const hero = world.hero;
  const x = Math.round(hero.x) - cam;
  const y = Math.round(hero.y) + TOP;
  if (world.phase === "dying") {
    // A flash, then they sink into the ground.
    const t = world.timer;
    if (t > 60) return ctx.drawImage(t % 8 < 4 ? art.ghost : art.miner.down[0], x, y);
    const keep = Math.ceil((t / 60) * 16);
    ctx.drawImage(art.ghost, 0, 0, 16, keep, x, y + 16 - keep, 16, keep);
    return;
  }
  const frames = art.miner[hero.facing];
  const frame = hero.moving && world.phase === "play" ? Math.floor(hero.stride / 8) % 4 : 0;
  ctx.drawImage(frames[frame], x, y);
}

function hud(ctx: CanvasRenderingContext2D, world: World) {
  ctx.fillStyle = NES.grey;
  ctx.fillRect(0, 0, W, TOP);
  const y = 9;
  const low = world.time <= 30 && world.phase === "play" && world.tick % 30 < 15;
  write(ctx, `TIME ${String(Math.max(world.time, 0)).padStart(3, " ")}`, 8, y, low ? NES.red : NES.white);
  write(ctx, String(world.score), 160, y, NES.white, "right");
  write(ctx, `LEFT ${Math.max(world.lives, 0)}`, W - 8, y, NES.white, "right");
}

function card(ctx: CanvasRenderingContext2D, world: World) {
  ctx.fillStyle = NES.black;
  ctx.fillRect(0, 0, W, H);
  if (world.phase === "card") {
    write(ctx, `STAGE ${world.stage}`, W / 2, H / 2 - 4, NES.white, "center", 1, false);
    return;
  }
  write(ctx, "GAME OVER", W / 2, H / 2 - 16, NES.white, "center", 1, false);
  write(ctx, `SCORE ${world.score}`, W / 2, H / 2 + 4, NES.grey, "center", 1, false);
}

function title(ctx: CanvasRenderingContext2D, world: World, art: Art) {
  ctx.fillStyle = NES.black;
  ctx.fillRect(0, 0, W, H);
  // A band of brick along the top and the foot.
  for (let x = 0; x < W; x += TILE) {
    ctx.drawImage(art.brick, x, 8);
    ctx.drawImage(art.brick, x, H - 24);
  }
  write(ctx, "FUSE", W / 2 + 2, 48, NES.red, "center", 4, false);
  write(ctx, "FUSE", W / 2, 46, NES.yellow, "center", 4, false);
  write(ctx, "A BOMB MAZE", W / 2, 88, NES.grey, "center");

  // The miner beside a lit bomb, on a strip of the yard.
  ctx.fillStyle = NES.field;
  ctx.fillRect(0, 104, W, 24);
  ctx.fillStyle = NES.shade;
  ctx.fillRect(0, 104, W, 3);
  const frame = Math.floor(world.tick / 8) % 4;
  ctx.drawImage(art.miner.right[frame], 96, 108);
  ctx.drawImage(art.bomb[[0, 1, 2, 1][Math.floor(world.tick / 10) % 4]], 140, 108);

  if (world.tick % 60 < 40) write(ctx, "PRESS ENTER", W / 2, 140, NES.white, "center");
  write(ctx, "ARROWS  MOVE", W / 2, 164, NES.grey, "center");
  write(ctx, "SPACE   BOMB", W / 2, 176, NES.grey, "center");
  write(ctx, "CLEAR THE YARD", W / 2, 192, NES.dark, "center");
}

function box(ctx: CanvasRenderingContext2D, head: string, line: string) {
  const width = Math.max(head.length, line.length) * GLYPH + 24;
  const x = Math.round(W / 2 - width / 2);
  const y = TOP + 84;
  const tall = line ? 40 : 28;
  ctx.fillStyle = NES.black;
  ctx.fillRect(x, y, width, tall);
  ctx.fillStyle = NES.white;
  ctx.fillRect(x + 2, y + 2, width - 4, 1);
  ctx.fillRect(x + 2, y + tall - 3, width - 4, 1);
  ctx.fillRect(x + 2, y + 2, 1, tall - 4);
  ctx.fillRect(x + width - 3, y + 2, 1, tall - 4);
  write(ctx, head, W / 2, y + 10, NES.white, "center", 1, false);
  if (line) write(ctx, line, W / 2, y + 24, NES.grey, "center", 1, false);
}
