"use client";

// Mario, as a desktop app: an original side-scrolling platformer drawn on a
// canvas that fits the window. Its levels are levels.ts, its pixel art
// sprites.ts, its rules game.ts and its drawing draw.ts; this file runs the
// clock and hands the keyboard to the game while the window has the focus.
// Losing the focus pauses it.
import { useEffect, useRef } from "react";
import { draw } from "./draw";
import { H, W, newWorld, step, type Held, type Keys } from "./game";
import { bake } from "./sprites";

const FRAME = 1000 / 60;

const HELD: Record<string, Held> = {
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  Space: "jump",
  ArrowUp: "jump",
  KeyW: "jump",
  KeyZ: "jump",
  ShiftLeft: "run",
  ShiftRight: "run",
  KeyX: "run",
  KeyC: "throw",
  KeyF: "throw",
};

export function MarioApp() {
  const box = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const frame = box.current;
    const canvas = screen.current;
    const ctx = canvas?.getContext("2d");
    if (!frame || !canvas || !ctx) return;
    const art = bake();
    const world = newWorld();
    const keys: Keys = { left: false, right: false, jump: false, run: false, throw: false, jumped: false, thrown: false, start: false };
    let focused = false;

    const onDown = (event: KeyboardEvent) => {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      const held = HELD[event.code];
      if (event.code === "Enter") keys.start = true;
      else if (!held) return;
      else {
        if (held === "jump" && !keys.jump) keys.jumped = true;
        if (held === "throw" && !keys.throw) keys.thrown = true;
        keys[held] = true;
      }
      event.preventDefault();
      event.stopPropagation();
    };
    const onUp = (event: KeyboardEvent) => {
      const held = HELD[event.code];
      if (held) keys[held] = false;
    };
    const onFocus = () => (focused = true);
    const onBlur = () => {
      focused = false;
      Object.assign(keys, { left: false, right: false, jump: false, run: false, throw: false });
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
      aria-label="Mario"
      onPointerDown={() => box.current?.focus({ preventScroll: true })}
      className="flex h-full w-full items-center justify-center overflow-hidden bg-canvas outline-none"
    >
      <canvas ref={screen} width={W} height={H} style={{ imageRendering: "pixelated" }} />
    </div>
  );
}
