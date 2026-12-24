// What of the page lies in the house: a button over each thing that can be gone into, laid on it as the
// lens sees it, and the words beside each of Vasishta's lights. Measured by what is known of them,
// never read back from the page, so a frame never waits for it.
import { Vector3 } from "three";
import type { Size } from "../places";
import { matrixOf, numbersOf } from "../view";
import type { House } from "./house";
import { FRAMES, roomAt, TILES, type Panel } from "./plan";
import { laidOn } from "./wall";

/** How wide such a button is on the page, in pixels; its height is the thing's own share of it. */
export const BUTTON = 160;
/** The words' room on the page, and how far over the light they stand. */
export const WORDS: Size = { width: 260, height: 64 };
const OVER = 26;
const UNDER = 30;
/** The room kept free at the page's edge, and at its foot for the field there. */
const EDGE = 12;
const FOOT = 92;

/** The letter lies on the table; its button stands up to face you. */
const LETTER_PANEL: Panel = { at: { x: -5.35, y: 0.98, z: 1.36 }, wide: 0.42, high: 0.2 };

export function panelOf(name: string): Panel | null {
  if (name === "letter") return LETTER_PANEL;
  const [kind, n] = name.split("-");
  return (kind === "tile" ? TILES : FRAMES)[Number(n)] ?? null;
}

function layPanel(at: HTMLElement, house: House, size: Size, on: boolean): void {
  const panel = panelOf(at.dataset.housePanel!);
  const near = on && panel !== null && roomAt(house.you.at.x) === roomAt(panel.at.x);
  const laid = near ? laidOn(panel, panel.wide / BUTTON, house.camera, size) : null;
  at.style.visibility = laid ? "visible" : "hidden";
  if (!laid || !panel) return;
  const high = (BUTTON * panel.high) / panel.wide;
  at.style.transform = matrixOf(numbersOf(laid, { x: (BUTTON - size.width) / 2, y: (high - size.height) / 2 }, { x: 0, y: 0 }));
}

const seen = new Vector3();
/** The words over their light, under it where they would hide the screen it works at, or at the page's edge when the light is not in sight. */
function layWords(at: HTMLElement, house: House, { width, height }: Size): void {
  const flame = house.flames[Number(at.dataset.houseWords)];
  if (!flame) return;
  seen.copy(flame.seen).applyMatrix4(house.camera.matrixWorldInverse);
  const behind = seen.z > -0.05;
  const side = seen.x;
  seen.applyMatrix4(house.camera.projectionMatrix);
  const across = behind ? (side < 0 ? 0 : width) : ((seen.x + 1) / 2) * width;
  const down = behind ? height / 2 : ((1 - seen.y) / 2) * height;
  const x = Math.min(width - WORDS.width / 2 - EDGE, Math.max(WORDS.width / 2 + EDGE, across));
  const y = Math.min(height - FOOT, Math.max(WORDS.height + EDGE, at.dataset.under === undefined ? down - OVER : down + UNDER + WORDS.height));
  at.style.transform = `translate(${(x - WORDS.width / 2).toFixed(1)}px, ${(y - WORDS.height).toFixed(1)}px)`;
}

/** Everything of the page that lies in the house, for this frame; `on` while you are in it to stay. */
export function layOut(desk: HTMLElement, house: House, size: Size, on: boolean): void {
  for (const at of desk.querySelectorAll<HTMLElement>("[data-house-panel]")) layPanel(at, house, size, on);
  for (const at of desk.querySelectorAll<HTMLElement>("[data-house-words]")) layWords(at, house, size);
}
