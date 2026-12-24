// Your hands in the house: a drag looks round, a press on the floor goes there, the arrows walk.
import { useEffect, type RefObject } from "react";
import type { House } from "./house";
import type { Push } from "./you";

/** A press that moved less than this is a press. */
const STILL = 5;
/** How far a drag turns you: what is under the pointer stays about there. */
const DRAG = 1.25;
const PUSHES: Record<string, Push> = { ArrowUp: "ahead", ArrowDown: "back", ArrowLeft: "left", ArrowRight: "right" };
/** Over these a press is theirs. */
const THEIRS = "[data-earth-choice], [data-os-system], button, input";

export function useWalk(desk: RefObject<HTMLElement | null>, house: House | null, on: boolean, wake: () => void): void {
  useEffect(() => {
    const at = desk.current;
    if (!at || !house || !on) return;
    let held: { x: number; y: number; moved: boolean } | null = null;
    const pointOf = (event: PointerEvent) => {
      const { left, top } = at.getBoundingClientRect();
      return { x: event.clientX - left, y: event.clientY - top };
    };
    const theirs = (event: Event) => event.target instanceof Element && event.target.closest(THEIRS) !== null;
    const down = (event: PointerEvent) => {
      if (!theirs(event) || (event.target as Element).closest("[data-earth-choice]")) held = { ...pointOf(event), moved: false };
    };
    const move = (event: PointerEvent) => {
      const point = pointOf(event);
      if (!held) {
        if (event.pointerType === "mouse") house.floorAt(theirs(event) ? null : point);
        return wake();
      }
      held.moved ||= Math.hypot(point.x - held.x, point.y - held.y) > STILL;
      if (!held.moved) return;
      const each = ((house.you.at.wide * Math.PI) / 180 / at.clientHeight) * DRAG;
      house.floorAt(null);
      house.you.turnBy((point.x - held.x) * each, (point.y - held.y) * each);
      held = { ...point, moved: true };
      wake();
    };
    const up = (event: PointerEvent) => {
      const pressed = held && !held.moved && !theirs(event);
      // The click a drag ends with opens nothing.
      if (held?.moved) at.addEventListener("click", (click) => click.stopPropagation(), { capture: true, once: true });
      held = null;
      const to = pressed ? house.floorAt(pointOf(event)) : null;
      if (to) house.you.walkTo(to);
      wake();
    };
    const key = (event: KeyboardEvent) => {
      const push = PUSHES[event.key];
      const typing = event.target instanceof HTMLInputElement;
      if (!push || typing || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      house.you.push(push, event.type === "keydown");
      wake();
    };
    const release = () => house.you.release();
    at.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    window.addEventListener("blur", release);
    return () => {
      at.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      window.removeEventListener("blur", release);
      release();
    };
  }, [desk, house, on, wake]);
}
