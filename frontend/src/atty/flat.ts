// A window laid flat for the agent. Under a theme with a scene of its own (themes/scene.ts) a
// window is drawn tilted while the user is stepped back; the agent's points are the flat window's,
// so for a look or an act it lies as it does on the desktop (themes/earth/scene.css, data-os-flat). It is put
// back before the browser draws, so nobody sees it. Everywhere else a window is flat already, and
// this only runs what it is given.
export const tilted = (at: Element) => at.closest("[data-os-apart]") !== null;

/** Once the page has been drawn again: the frame that starts now, and the one after. */
const drawn = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

/** What `run` answers, with the window flat until `run` first waits. */
export function flat<Answer>(at: Element, run: () => Answer): Answer {
  if (!tilted(at)) return run();
  at.setAttribute("data-os-flat", "");
  try {
    return run();
  } finally {
    at.removeAttribute("data-os-flat");
  }
}

/** The same through every wait, for a picture, which is taken of what shows. */
export async function flatUntil<Answer>(at: Element, run: () => Promise<Answer>): Promise<Answer> {
  if (!tilted(at)) return run();
  at.setAttribute("data-os-flat", "");
  try {
    await drawn();
    return await run();
  } finally {
    at.removeAttribute("data-os-flat");
  }
}

/** A window fainter than this has been walked past: nothing is pointed at in it. */
const SEEN_FROM = 0.3;

/** Where a point of the flat window is drawn on the tilted one; null when that window is not in sight. */
export function drawnAt(at: HTMLElement, point: { x: number; y: number }): { x: number; y: number } | null {
  if (Number(at.style.opacity) < SEEN_FROM) return null;
  const box = flat(at, () => at.getBoundingClientRect());
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const drawn = new DOMMatrix(at.style.transform).transformPoint({ x: point.x - middle.x, y: point.y - middle.y });
  return { x: drawn.x / drawn.w + middle.x, y: drawn.y / drawn.w + middle.y };
}
