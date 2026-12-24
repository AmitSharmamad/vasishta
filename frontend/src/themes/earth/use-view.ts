// The view you stand in, and where the focus goes as you step back and come home.
import { useEffect, useRef, useState, type RefObject } from "react";
import { DESKTOP, type View } from "./views";

/** The view you stand in; the desktop again whenever the user goes somewhere on it. */
export function useView(arrivals: number) {
  const [view, setView] = useState<View>(DESKTOP);
  const [seen, setSeen] = useState(arrivals);
  if (seen !== arrivals) {
    setSeen(arrivals);
    setView(DESKTOP);
  }
  return [view, setView] as const;
}

/** The focus goes to the scene as you step back, and to what had it as you come home. */
export function useFocus(scene: RefObject<HTMLElement | null>, out: boolean) {
  const before = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (out) {
      before.current ??= document.activeElement instanceof HTMLElement ? document.activeElement : null;
      scene.current?.focus({ preventScroll: true });
      return;
    }
    if (before.current?.isConnected) before.current.focus({ preventScroll: true });
    before.current = null;
  }, [scene, out]);
}

/** A thing this clear can be gone into. */
const CLEAR = 0.3;

/** The focus to the next thing that can be gone into, in the order they stand on the screen. */
export function focusNext(desk: HTMLElement | null, by: 1 | -1) {
  const choices = [...(desk?.querySelectorAll<HTMLElement>("[data-earth-choice]") ?? [])];
  const across = (one: HTMLElement) => one.getBoundingClientRect().x;
  const onPage = (one: HTMLElement) => one.getBoundingClientRect().right >= 0 && across(one) <= innerWidth;
  // What has no opacity of its own is wholly clear, as the things in the house are.
  const all = choices.filter((one) => one.style.visibility !== "hidden" && Number(one.style.opacity || 1) > CLEAR && onPage(one)).sort((a, b) => across(a) - across(b));
  const now = all.indexOf(document.activeElement as HTMLElement);
  const first = by === 1 ? 0 : all.length - 1;
  all[now === -1 ? first : (now + by + all.length) % all.length]?.focus({ preventScroll: true });
}
