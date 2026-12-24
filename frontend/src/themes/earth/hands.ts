// How you move here: Alt with minus or plus, the wheel and a pinch go one view out or in, a drag
// looks round, the arrows go from thing to thing, Esc comes back. Only your own hands: what the agent
// does in a window reaches that window as it always did.
import { useEffect, useRef, type RefObject } from "react";
import type { Flight } from "./flight";

/** A wheel this long at rest has ended its gesture. */
const RESTED_MS = 170;
/** How far a gesture goes before it counts; a pinch comes as a wheel's steps, much smaller. */
const ENOUGH = 45;
const PINCH = 5;
/** How far round the pointer alone looks, from one side of the screen to the other, and how far a drag does. */
const GLANCE = { yaw: 0.17, tilt: 0.09 };
const ROUND = { yaw: 1.5, tilt: 0.9 };
const FARTHEST = { yaw: 0.7, tilt: 0.3 };
/** A press that moved less than this is a press. */
const STILL = 5;

export type Way = "out" | "in";

const within = (value: number, most: number) => Math.min(most, Math.max(-most, value));

/** One gesture of the wheel, however long it glides on, is one step. On the desktop only a pinch off every window steps out. */
export function useWheel(desk: RefObject<HTMLElement | null>, out: boolean, onStep: (way: Way, at: Element) => void): void {
  const step = useLatest(onStep);
  useEffect(() => {
    const at = desk.current;
    if (!at) return;
    let gesture = { far: 0, done: false, last: 0 };
    const wheel = (event: WheelEvent) => {
      const target = event.target as Element;
      if (!out && (!event.ctrlKey || target.closest("[data-os-window]"))) return;
      event.preventDefault();
      if (event.timeStamp - gesture.last > RESTED_MS) gesture = { far: 0, done: false, last: 0 };
      gesture.last = event.timeStamp;
      gesture.far += event.deltaY * (event.ctrlKey ? PINCH : 1);
      if (gesture.done || Math.abs(gesture.far) < ENOUGH) return;
      gesture.done = true;
      step.current(gesture.far > 0 ? "out" : "in", target);
    };
    at.addEventListener("wheel", wheel, { passive: false });
    return () => at.removeEventListener("wheel", wheel);
  }, [desk, out, step]);
}

/** The pointer looks round a little by itself, and a drag looks farther; let go, you look ahead again. */
export function useLook(desk: RefObject<HTMLElement | null>, flight: RefObject<Flight | null>, out: boolean): void {
  useEffect(() => {
    const at = desk.current;
    if (!at || !out) return;
    let press: { x: number; y: number; moved: boolean } | null = null;
    const glance = (event: PointerEvent) => ({ yaw: -(event.clientX / innerWidth - 0.5) * GLANCE.yaw, tilt: -(event.clientY / innerHeight - 0.5) * GLANCE.tilt });
    const down = (event: PointerEvent) => (press = { x: event.clientX, y: event.clientY, moved: false });
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" && !press) return;
      if (!press) return flight.current?.turn(glance(event));
      const [across, along] = [event.clientX - press.x, event.clientY - press.y];
      press.moved ||= Math.hypot(across, along) > STILL;
      if (press.moved) flight.current?.turn({ yaw: within((across / innerWidth) * ROUND.yaw, FARTHEST.yaw), tilt: within((along / innerHeight) * ROUND.tilt, FARTHEST.tilt) });
    };
    const up = (event: PointerEvent) => {
      if (press?.moved) flight.current?.turn(event.pointerType === "mouse" ? glance(event) : { yaw: 0, tilt: 0 });
      // The click a drag ends with opens nothing.
      if (press?.moved) at.addEventListener("click", (click) => click.stopPropagation(), { capture: true, once: true });
      press = null;
    };
    at.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      at.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [desk, flight, out]);
}

/** The keys that go one view out and in from anywhere: Alt with the minus key, and with the plus key. */
export function wayOf(event: KeyboardEvent): Way | null {
  if (!event.altKey || event.ctrlKey || event.metaKey) return null;
  if (event.code === "Minus" || event.code === "NumpadSubtract") return "out";
  if (event.code === "Equal" || event.code === "NumpadAdd") return "in";
  return null;
}

export type Keys = {
  onStep: (way: Way) => void;
  /** To the next thing, or the one before. */
  onNext: (by: 1 | -1) => void;
  onBack: () => void;
  onType: () => void;
  /** In the house the arrows walk (house/use-walk.ts) instead of going from thing to thing. */
  walks: boolean;
};

/** The keys while you are stepped back, heard before any window; on the desktop only the two that step. */
export function useKeys(out: boolean, keys: Keys): void {
  const latest = useLatest(keys);
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      const { onStep, onNext, onBack, onType, walks } = latest.current;
      const way = wayOf(event);
      if (!way && (!out || !yours(event))) return;
      const acts: Record<string, (() => void) | undefined> = {
        ...(walks ? {} : { ArrowRight: () => onNext(1), ArrowDown: () => onNext(1), ArrowLeft: () => onNext(-1), ArrowUp: () => onNext(-1) }),
        Tab: () => onNext(event.shiftKey ? -1 : 1),
        Escape: onBack,
      };
      const act = way ? () => onStep(way) : acts[event.key];
      if (act) {
        event.preventDefault();
        event.stopImmediatePropagation();
        act();
      } else if (!(event.target instanceof HTMLInputElement) && event.key.length === 1 && event.key !== " ") onType();
    };
    window.addEventListener("keydown", down, true);
    return () => window.removeEventListener("keydown", down, true);
  }, [out, latest]);
}

/** A key of yours for the scene: the agent's land in a window, and one with Ctrl, ⌘ or Alt is the desktop's. */
function yours(event: KeyboardEvent): boolean {
  const inWindow = event.target instanceof Element && event.target.closest("[data-os-window], [role=dialog]") !== null;
  return !inWindow && !event.ctrlKey && !event.metaKey && !event.altKey;
}

function useLatest<Value>(value: Value): RefObject<Value> {
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });
  return latest;
}
