"use client";

// Throttle, as a desktop app: an original street-bike brawler, a pseudo-3D
// road race drawn on a canvas that fits the window. Its courses are road.ts,
// its art sprites.ts, its rules game.ts, its drawing draw.ts and its engine
// note sound.ts; this file runs the clock and hands the keyboard to the game
// while the window has the focus. Losing the focus pauses it.
import { useEffect, useRef } from "react";
import { draw } from "./draw";
import { H, MAX, W, newWorld, step, type Keys } from "./game";
import { Sound } from "./sound";
import { bake } from "./sprites";

const FRAME = 1000 / 60;

type Held = "left" | "right" | "up" | "down";

const HELD: Record<string, Held> = {
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  ArrowUp: "up",
  KeyW: "up",
  Space: "up",
  ArrowDown: "down",
  KeyS: "down",
};

const STRIKES: Record<string, "hitL" | "hitR" | "kickL" | "kickR"> = {
  KeyZ: "hitL",
  KeyJ: "hitL",
  KeyX: "hitR",
  KeyK: "hitR",
  KeyC: "kickL",
  KeyN: "kickL",
  KeyV: "kickR",
  KeyM: "kickR",
};

export function ThrottleApp() {
  const box = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const frame = box.current;
    const canvas = screen.current;
    const ctx = canvas?.getContext("2d");
    if (!frame || !canvas || !ctx) return;
    const art = bake();
    const world = newWorld();
    const sound = new Sound();
    const keys: Keys = { left: false, right: false, up: false, down: false, hitL: false, hitR: false, kickL: false, kickR: false, start: false, tapL: false, tapR: false };
    let focused = false;

    const onDown = (event: KeyboardEvent) => {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      sound.wake();
      const held = HELD[event.code];
      const strike = STRIKES[event.code];
      if (event.code === "Enter") keys.start = true;
      else if (event.code === "KeyQ") sound.muted = !sound.muted;
      else if (strike) {
        if (!event.repeat) keys[strike] = true;
      } else if (held) {
        if (!event.repeat && held === "left") keys.tapL = true;
        if (!event.repeat && held === "right") keys.tapR = true;
        keys[held] = true;
      } else return;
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
      Object.assign(keys, { left: false, right: false, up: false, down: false });
    };
    frame.addEventListener("keydown", onDown);
    frame.addEventListener("keyup", onUp);
    frame.addEventListener("focus", onFocus);
    frame.addEventListener("blur", onBlur);

    // The canvas fills as much of the window as keeps the game's shape, and
    // its pixels are the screen's own (capped, so a huge window stays smooth).
    const fit = new ResizeObserver(() => {
      const room = Math.min(frame.clientWidth / W, frame.clientHeight / H);
      const width = Math.max(1, Math.floor(W * room));
      const height = Math.max(1, Math.floor(H * room));
      const density = Math.min(window.devicePixelRatio || 1, 2400 / width);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      canvas.width = Math.round(width * density);
      canvas.height = Math.round(height * density);
    });
    fit.observe(frame);

    let last = performance.now();
    let owed = 0;
    let raf = 0;
    const tick = (now: number) => {
      owed += Math.min(now - last, 250);
      last = now;
      for (; owed >= FRAME; owed -= FRAME) if (focused) step(world, keys);
      for (const name of world.sounds) sound.play(name);
      world.sounds.length = 0;
      const riding = world.phase === "grid" || world.phase === "race" || world.phase === "finish";
      sound.rev(world.phase === "grid" ? (keys.up ? 0.35 : 0.05) : world.player.speed / MAX, focused && riding);
      sound.music(focused);
      draw(ctx, world, art, focused);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    frame.focus({ preventScroll: true });

    return () => {
      cancelAnimationFrame(raf);
      fit.disconnect();
      sound.close();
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
      aria-label="Throttle"
      onPointerDown={() => box.current?.focus({ preventScroll: true })}
      className="flex h-full w-full items-center justify-center overflow-hidden bg-canvas outline-none"
    >
      <canvas ref={screen} width={W} height={H} />
    </div>
  );
}
