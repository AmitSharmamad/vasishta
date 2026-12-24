// What the page itself puts on the house's things: each app's own glyph on its box, the newest
// memories in the frames, and the world on the globe. All of it is the user's own; a place with nothing
// in it is a plain box of wood, or a frame with bare paper.
import { CanvasTexture, SRGBColorSpace } from "three";
import { LANDS } from "../sky/coasts";
import { FRAMES } from "./plan";
import type { Room } from "./rooms";

/** A box's front: its glyph as a picture (SVG), on its app's colour. */
export type Front = { glyph: string; ground: string };
/** What the shelf and the wall show, by place; null leaves the box plain. */
export type Shown = { fronts: (Front | null)[]; memories: string[] };

const BARE_WOOD = "#4a2f1c";
const BARE_PAPER = "#b7ab90";
const FRONT = 160;
const GLYPH = { from: 38, size: 84 };
const PAPER = { wide: 656, high: 432, line: 40, left: 44, most: 8 };

const pieceOf = (rooms: Room[], moves: string | null, name: string) => rooms.flatMap(({ pieces }) => pieces).filter((one) => one.name === name && (moves === null || one.moves === moves));

type Pen = CanvasRenderingContext2D;
function penOf(width: number, height: number): Pen {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  return canvas.getContext("2d")!;
}
function textureOf(pen: Pen): CanvasTexture {
  const texture = new CanvasTexture(pen.canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
function canvasOf(width: number, height: number, draw: (pen: Pen) => void): CanvasTexture {
  const pen = penOf(width, height);
  draw(pen);
  return textureOf(pen);
}

/** The front of a box; the glyph comes a moment later, as pictures do. */
function frontOf({ glyph, ground }: Front, ready: () => void): CanvasTexture {
  const pen = penOf(FRONT, FRONT);
  pen.fillStyle = ground;
  pen.fillRect(0, 0, FRONT, FRONT);
  const texture = textureOf(pen);
  const image = new Image();
  image.onload = () => {
    pen.drawImage(image, GLYPH.from, GLYPH.from, GLYPH.size, GLYPH.size);
    texture.needsUpdate = true;
    ready();
  };
  image.src = `data:image/svg+xml,${encodeURIComponent(glyph)}`;
  return texture;
}

/** The words broken into lines that fit, the last cut short when there are more. */
export function linesOf(words: string, fits: (line: string) => boolean, most: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of words.split(/\s/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (fits(longer) || !line) {
      line = longer;
      continue;
    }
    lines.push(line);
    line = word;
    if (lines.length === most) return [...lines.slice(0, -1), `${lines.at(-1)}…`];
  }
  return line ? [...lines, line] : lines;
}

/** A memory as a note on old paper. */
const noteOf = (memory: string, face: string) =>
  canvasOf(PAPER.wide, PAPER.high, (pen) => {
    pen.fillStyle = "#d9d0ba";
    pen.fillRect(0, 0, PAPER.wide, PAPER.high);
    pen.fillStyle = "#33291f";
    pen.font = `500 28px ${face}`;
    const lines = linesOf(memory, (line) => pen.measureText(line).width < PAPER.wide - PAPER.left * 2, PAPER.most);
    const top = (PAPER.high - (lines.length - 1) * PAPER.line) / 2 + 9;
    lines.forEach((line, n) => pen.fillText(line, PAPER.left, top + n * PAPER.line));
  });

/** The world as an old globe has it: brown land on a paler sea. */
const world = () =>
  canvasOf(1024, 512, (pen) => {
    pen.fillStyle = "#b8a47a";
    pen.fillRect(0, 0, 1024, 512);
    pen.fillStyle = "#6e5230";
    for (const ring of Object.values(LANDS)) {
      pen.beginPath();
      for (let n = 0; n < ring.length; n += 2) pen.lineTo(((ring[n]! + 180) / 360) * 1024, ((90 - ring[n + 1]!) / 180) * 512);
      pen.fill();
    }
    pen.strokeStyle = "rgb(60 40 20 / 0.35)";
    for (let n = 0; n <= 12; n += 1) pen.strokeRect((n / 12) * 1024, -1, 0, 514);
    for (let n = 1; n < 6; n += 1) pen.strokeRect(-1, (n / 6) * 512, 1026, 0);
  });

export type Fronts = { show: (shown: Shown, face: string) => void; end: () => void };

export function frontsIn(rooms: Room[], ready: () => void): Fronts {
  const made: CanvasTexture[] = [];
  const keep = (texture: CanvasTexture) => {
    made.push(texture);
    return texture;
  };
  const globe = keep(world());
  for (const { mesh } of pieceOf(rooms, null, "world")) Object.assign(mesh.material, { map: globe }).color.set("#ffffff");
  // What was drawn is drawn again only when it is another.
  const drawn = new Map<string, string>();
  const changed = (key: string, to: string) => drawn.get(key) !== to && Boolean(drawn.set(key, to));
  return {
    show: ({ fronts, memories }, face) => {
      fronts.forEach((front, n) => {
        const all = [...pieceOf(rooms, `tile${n}`, "tile"), ...pieceOf(rooms, `tile${n}`, "face")];
        if (!changed(`tile${n}`, JSON.stringify(front))) return;
        for (const { mesh, name } of all) {
          mesh.material.color.set(front ? (name === "tile" ? front.ground : "#ffffff") : BARE_WOOD);
          if (name === "face") Object.assign(mesh.material, { map: front ? keep(frontOf(front, ready)) : null, needsUpdate: true });
        }
      });
      for (let n = 0; n < FRAMES.length; n += 1) {
        const memory = memories[n];
        if (!changed(`frame${n}`, memory ?? "")) continue;
        for (const { mesh } of pieceOf(rooms, `frame${n}`, "art")) {
          mesh.material.color.set(memory ? "#ffffff" : BARE_PAPER);
          Object.assign(mesh.material, { map: memory ? keep(noteOf(memory, face)) : null, needsUpdate: true });
        }
      }
      ready();
    },
    end: () => made.forEach((texture) => texture.dispose()),
  };
}
