"use client";

// Throttle, as a desktop app: an original street-bike brawler in the old
// pixel style, a road race at 320 by 240 blown up to fit the window. Its art
// is paint.ts and sprites.ts, its courses road.ts, its rules game.ts, its
// drawing draw.ts, its lettering font.ts, its sound sound.ts and its music tune.ts; this file
// runs the clock, hands the keyboard to the game while the window has the
// focus, and keeps the season in the browser between visits.
import { useEffect, useRef } from "react";
import { H, W, draw } from "./draw";
import { COURSES } from "./road";
import { MAX, fresh, gearOf, newWorld, step, type Keys, type Save } from "./game";
import { Sound } from "./sound";
import { bake } from "./sprites";

const FRAME = 1000 / 60;
const SAVED = "throttle-season";

type Held = "left" | "right" | "up" | "down";

const HELD: Record<string, Held> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
const TAPS: Record<string, "tapL" | "tapR" | "tapU" | "tapD"> = { ArrowLeft: "tapL", ArrowRight: "tapR", ArrowUp: "tapU", ArrowDown: "tapD" };
const PRESSES: Record<string, "hitL" | "hitR" | "kickL" | "kickR" | "enter" | "back"> = {
  KeyZ: "hitL",
  KeyX: "hitR",
  KeyC: "kickL",
  KeyV: "kickR",
  Enter: "enter",
  Space: "enter",
  Escape: "back",
  Backspace: "back",
};

/** The season saved before, if it reads as one. */
function load(): Save {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED) ?? "null") as Save | null;
    if (raw && Array.isArray(raw.qualified) && raw.qualified.length === COURSES.length) return raw;
  } catch {
    // A save that does not read starts a new season.
  }
  return fresh();
}

/** Keeps the season for the next visit. */
function keep(save: Save) {
  try {
    localStorage.setItem(SAVED, JSON.stringify(save));
  } catch {
    // With no room to save, the race goes on.
  }
}

export function ThrottleApp() {
  const box = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const frame = box.current;
    const canvas = screen.current;
    const ctx = canvas?.getContext("2d");
    if (!frame || !canvas || !ctx) return;
    const art = bake();
    const world = newWorld(load());
    const sound = new Sound();
    const keys: Keys = { left: false, right: false, up: false, down: false, hitL: false, hitR: false, kickL: false, kickR: false, enter: false, back: false, tapL: false, tapR: false, tapU: false, tapD: false };
    let focused = false;
    let phase = world.phase;

    const onDown = (event: KeyboardEvent) => {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      sound.wake();
      const held = HELD[event.code];
      const press = PRESSES[event.code];
      if (event.code === "KeyM") sound.muted = !sound.muted;
      else if (press) {
        if (!event.repeat) keys[press] = true;
      } else if (held) {
        if (!event.repeat) keys[TAPS[event.code]] = true;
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

    // The canvas keeps its 320 by 240 pixels and the window blows it up as large as keeps its shape, every pixel a hard square.
    const fit = new ResizeObserver(() => {
      const room = Math.min(frame.clientWidth / W, frame.clientHeight / H);
      canvas.style.width = `${Math.max(1, Math.floor(W * room))}px`;
      canvas.style.height = `${Math.max(1, Math.floor(H * room))}px`;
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
      if (world.phase !== phase) {
        phase = world.phase;
        if (phase === "select" || phase === "result") keep(world.save);
      }
      const p = world.player;
      const riding = world.phase === "grid" || world.phase === "race" || world.phase === "finish";
      const speed = p.speed / MAX;
      // On the grid the engine revs with the throttle; down, it idles.
      const rev = world.phase === "grid" ? (keys.up ? 0.75 : 0.12) : p.crash ? 0.1 : gearOf(world).rev;
      const racing = world.phase === "race" && !p.crash;
      sound.ride(rev, p.crash ? 0 : speed, keys.up && riding, racing && !p.air && Math.abs(p.x) > 1, racing && keys.down && speed > 0.35, focused && riding);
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
      <canvas ref={screen} width={W} height={H} style={{ imageRendering: "pixelated" }} />
    </div>
  );
}
