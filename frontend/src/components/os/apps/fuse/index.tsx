"use client";

// Fuse, as a desktop app: an original bomb maze drawn on a canvas that fits
// the window. Its rules are game.ts, its 8-bit art sprites.ts and its
// drawing draw.ts; this file runs
// the clock and hands the keyboard to the game while the window has the
// focus. Losing the focus pauses it.
import { useEffect, useRef } from "react";
import { draw } from "./draw";
import { H, W, newWorld, step, type Dir, type Keys } from "./game";
import { bake } from "./sprites";

const FRAME = 1000 / 60;

const MOVE: Record<string, Dir> = {
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
};
const DROP = new Set(["Space", "KeyX", "KeyZ"]);

export function FuseApp() {
  const box = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const frame = box.current;
    const canvas = screen.current;
    const ctx = canvas?.getContext("2d");
    if (!frame || !canvas || !ctx) return;
    const world = newWorld();
    const art = bake();
    // The ways held, the latest last: the miner walks the way pressed last.
    const keys: Keys = { held: [], drop: false, start: false };
    let focused = false;

    const onDown = (event: KeyboardEvent) => {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      const dir = MOVE[event.code];
      if (dir) {
        if (!keys.held.includes(dir)) keys.held.push(dir);
      } else if (DROP.has(event.code)) {
        if (!event.repeat) keys.drop = true;
      } else if (event.code === "Enter") keys.start = true;
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    const onUp = (event: KeyboardEvent) => {
      const dir = MOVE[event.code];
      if (dir) keys.held = keys.held.filter((d) => d !== dir);
    };
    const onFocus = () => (focused = true);
    const onBlur = () => {
      focused = false;
      keys.held = [];
    };
    frame.addEventListener("keydown", onDown);
    frame.addEventListener("keyup", onUp);
    frame.addEventListener("focus", onFocus);
    frame.addEventListener("blur", onBlur);

    // The canvas keeps the game's own pixels and grows by whole steps when it
    // can, so every pixel stays square and sharp.
    const fit = new ResizeObserver(() => {
      const room = Math.min(frame.clientWidth / W, frame.clientHeight / H);
      const scale = room >= 1 ? Math.floor(room) : room;
      canvas.style.width = `${W * scale}px`;
      canvas.style.height = `${H * scale}px`;
    });
    fit.observe(frame);

    let last = performance.now();
    let owed = 0;
    let raf = 0;
    const tick = (now: number) => {
      owed += Math.min(now - last, 250);
      last = now;
      for (; owed >= FRAME; owed -= FRAME) if (focused) step(world, keys);
      draw(ctx, world, art, focused);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    frame.focus({ preventScroll: true });

    return () => {
      cancelAnimationFrame(raf);
      fit.disconnect();
      frame.removeEventListener("keydown", onDown);
      frame.removeEventListener("keyup", onUp);
      frame.removeEventListener("focus", onFocus);
      frame.removeEventListener("blur", onBlur);
    };
  }, []);

  return (
    <div
      ref={box}
      tabIndex={0}
      role="application"
      aria-label="Fuse"
      onPointerDown={() => box.current?.focus({ preventScroll: true })}
      className="flex h-full w-full items-center justify-center overflow-hidden bg-canvas outline-none"
    >
      <canvas ref={screen} width={W} height={H} style={{ imageRendering: "pixelated" }} />
    </div>
  );
}
