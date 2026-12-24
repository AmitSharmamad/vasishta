// The rooms as they come from their files (files.ts): the shapes, their surfaces' pictures and
// their saved light. Everything still is one piece for each surface; what moves is a piece of its own.
import { BufferAttribute, BufferGeometry, Group, ImageBitmapLoader, Matrix4, Mesh, RepeatWrapping, SRGBColorSpace, Texture, type MeshStandardMaterial } from "three";
import { FILES } from "./files";
import type { RoomName } from "./plan";
import { surfaceOf, type Kind, type Mirrors, type SavedLight } from "./surface";

/** Where a file of the house lies. */
function addressOf(name: string): string {
  const at = FILES[name];
  if (!at) throw new Error(`the house has no ${name}`);
  return at;
}

/** Where an array lies in the file, and how many numbers it has. */
type Lying = [start: number, count: number];
type Part = {
  /** What the page itself dresses: an app's front, a memory, the globe, a dark screen. */
  name: string | null;
  /** What moves by itself, and where it stands. */
  moves: string | null;
  pivot: number[] | null;
  position: Lying; normal: Lying; uv: Lying; uv1: Lying; index: Lying;
  colour: string; roughness: number; metalness: number; both: boolean;
  /** What a lamp's shade shines in. */
  glow: string | null;
  map: string | null; bumps: string | null;
};
type Tops = Record<Kind, { top: number; middle: number }>;

export type Piece = Mesh<BufferGeometry, MeshStandardMaterial>;
export type Room = { group: Group; pieces: { mesh: Piece; name: string | null; moves: string | null }[]; mirrors: Mirrors; pictures: Texture[] };

async function answer(name: string): Promise<Response> {
  const res = await fetch(addressOf(name));
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return res;
}

/** Unpacks a picture away from the page: unpacked as it goes to the graphics card, it would hold the page still. */
const loader = new ImageBitmapLoader().setOptions({ imageOrientation: "flipY", premultiplyAlpha: "none" });
async function picture(name: string): Promise<Texture> {
  const texture = new Texture(await loader.loadAsync(addressOf(name)));
  // It is turned over as it is unpacked.
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}
async function pattern(name: string, coloured: boolean): Promise<Texture> {
  const texture = await picture(name);
  if (coloured) texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}
/** The rooms share their wood and their leather. */
const patterns = new Map<string, Promise<Texture>>();
function patternOf(name: string | null, coloured: boolean): Promise<Texture> | null {
  if (!name) return null;
  const known = patterns.get(name) ?? pattern(name, coloured);
  patterns.set(name, known);
  return known;
}

async function savedIn(room: RoomName, kind: Kind): Promise<Texture> {
  const texture = await picture(`light-${room}-${kind}.webp`);
  // Saved light has places of its own on each surface, apart from the pattern's.
  texture.channel = 1;
  return texture;
}

function shapeOf(bytes: ArrayBuffer, { position, normal, uv, uv1, index }: Part): BufferGeometry {
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(new Float32Array(bytes, ...position), 3));
  shape.setAttribute("normal", new BufferAttribute(new Int8Array(bytes, ...normal), 3, true));
  shape.setAttribute("uv", new BufferAttribute(new Float32Array(bytes, ...uv), 2));
  shape.setAttribute("uv1", new BufferAttribute(new Uint16Array(bytes, ...uv1), 2, true));
  shape.setIndex(new BufferAttribute(new Uint32Array(bytes, ...index), 1));
  return shape;
}

/** A piece that moves turns about its own middle, and takes its saved light with it. */
function standAt(mesh: Piece, pivot: number[]): void {
  const stands = new Matrix4().fromArray(pivot);
  mesh.geometry.applyMatrix4(stands.clone().invert());
  stands.decompose(mesh.position, mesh.quaternion, mesh.scale);
}

/** A thing this small and low throws no shadow anyone would see. */
const shadowless = (moves: string | null) => moves !== null && !moves.startsWith("wheel");

export async function roomOf(room: RoomName): Promise<Room> {
  const [plan, bytes, tops, sky, east, south, west, lamps] = await Promise.all([
    answer(`${room}.json`).then((res) => res.json() as Promise<{ parts: Part[] }>),
    answer(`${room}.bin`).then((res) => res.arrayBuffer()),
    answer(`light-${room}.json`).then((res) => res.json() as Promise<Tops>),
    savedIn(room, "sky"), savedIn(room, "east"), savedIn(room, "south"), savedIn(room, "west"), savedIn(room, "lamps"),
  ]);
  const saved: SavedLight = {
    sky, east, south, west, lamps,
    tops: { sky: tops.sky.top, east: tops.east.top, south: tops.south.top, west: tops.west.top, lamps: tops.lamps.top },
    usual: { day: tops.sky.middle, evening: tops.lamps.middle },
  };
  const mirrors: Mirrors = { day: { value: null }, evening: { value: null } };
  const group = new Group();
  const pieces = await Promise.all(
    plan.parts.map(async (part) => {
      const [map, bumps] = await Promise.all([patternOf(part.map, true), patternOf(part.bumps, false)]);
      const mesh: Piece = new Mesh(shapeOf(bytes, part), surfaceOf(room, { ...part, map, bumps }, saved, mirrors));
      if (part.pivot) standAt(mesh, part.pivot);
      mesh.castShadow = !shadowless(part.moves);
      mesh.receiveShadow = true;
      return { mesh, name: part.name, moves: part.moves, worn: [map, bumps] };
    }),
  );
  const worn = pieces.flatMap((piece) => piece.worn).filter((one) => one !== null);
  for (const { mesh } of pieces) group.add(mesh);
  return { group, pieces, mirrors, pictures: [...new Set([sky, east, south, west, lamps, ...worn])] };
}

/** Lets go of all a room holds on the graphics card. */
export function endRoom({ group, pieces, mirrors }: Room): void {
  for (const { mesh } of pieces) {
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  mirrors.day.value?.dispose();
  mirrors.evening.value?.dispose();
  group.clear();
}
export async function endPatterns(): Promise<void> {
  const all = [...patterns.values()];
  patterns.clear();
  for (const one of await Promise.all(all)) one.dispose();
}
