// The embedded players' frames, app-wide. An iframe that remounts reloads, so
// a player that should float, keep playing while the reader scrolls, and
// survive leaving the chat cannot live inside the transcript's tree. Each
// embed host in an answer claims a frame here by its source; the shell mounts
// one layer (components/chat/render/floating-layer.tsx) that draws every
// frame fixed over the viewport — over its host's box while docked, in a
// draggable card once popped out — so the iframe node never moves. A tiny
// external store, like lib/viewer.ts: hosts write, the layer reads.
import { useSyncExternalStore } from "react";

/** A viewport-relative box, as getBoundingClientRect reports it. */
export type Box = { left: number; top: number; width: number; height: number };

export type Frame = {
  /** The embed source — one frame per source, however many hosts name it. */
  key: string;
  src: string;
  title: string;
  allow: string;
  /** A fixed-height card (Spotify); undefined keeps 16:9. */
  height?: number;
  /** Over its host in the transcript, or in the floating card. */
  mode: "docked" | "floating";
  /** The host's box and the box it is clipped to (its scroll container). */
  box: Box | null;
  clip: Box | null;
  /** An inline host currently claims it — false once the reader leaves the chat. */
  hosted: boolean;
  /** Where the floating card was dropped; null is the opening spot. */
  spot: { x: number; y: number } | null;
};

export type FrameMeta = Pick<Frame, "src" | "title" | "allow" | "height">;

const listeners = new Set<() => void>();
const EMPTY: ReadonlyMap<string, Frame> = new Map();
let frames: ReadonlyMap<string, Frame> = EMPTY;

function set(next: ReadonlyMap<string, Frame>): void {
  frames = next;
  listeners.forEach((fn) => fn());
}

function patch(key: string, change: Partial<Frame>): void {
  const frame = frames.get(key);
  if (!frame) return;
  const next = new Map(frames);
  next.set(key, { ...frame, ...change });
  set(next);
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useFrames(): ReadonlyMap<string, Frame> {
  return useSyncExternalStore(subscribe, () => frames, () => EMPTY);
}

/** A host mounted: the frame exists (docked, unless it was already floating)
 *  and knows it has a host again. */
export function claimFrame(key: string, meta: FrameMeta): void {
  const frame = frames.get(key);
  if (frame) {
    patch(key, { ...meta, hosted: true });
    return;
  }
  const next = new Map(frames);
  next.set(key, { key, ...meta, mode: "docked", box: null, clip: null, hosted: true, spot: null });
  set(next);
}

const same = (a: Box | null, b: Box | null) =>
  a === b || (!!a && !!b && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height);

/** Where the host sits now; a no-op when nothing moved, so scroll ticks are cheap. */
export function placeFrame(key: string, box: Box, clip: Box): void {
  const frame = frames.get(key);
  if (!frame || (same(frame.box, box) && same(frame.clip, clip))) return;
  patch(key, { box, clip });
}

/** A host unmounted (the reader left the chat, or the answer was redrawn): a
 *  docked frame has nothing to sit on and goes; a floating one plays on. */
export function releaseFrame(key: string): void {
  const frame = frames.get(key);
  if (!frame) return;
  if (frame.mode === "docked") {
    const next = new Map(frames);
    next.delete(key);
    set(next);
  } else patch(key, { hosted: false, box: null, clip: null });
}

export function popOut(key: string): void {
  patch(key, { mode: "floating" });
}

/** Back over its host — only while one is there to return to. */
export function dock(key: string): void {
  const frame = frames.get(key);
  if (frame?.hosted) patch(key, { mode: "docked", spot: null });
}

export function closeFrame(key: string): void {
  if (!frames.has(key)) return;
  const next = new Map(frames);
  next.delete(key);
  set(next);
}

export function dropAt(key: string, spot: { x: number; y: number }): void {
  patch(key, { spot });
}
