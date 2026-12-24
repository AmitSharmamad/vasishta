// How a flat thing of the page is laid on a wall of the house: the desktops on their screens, and the
// buttons over what can be gone into. The page draws it, by the same lens the house is drawn by.
import { PerspectiveCamera, Vector4 } from "three";
import type { Size } from "../places";
import type { Columns } from "../view";
import type { Panel, Spot } from "./plan";

/** A panel as the lens sees it: where one pixel to the right goes, one down, and its middle. Null behind you. */
export type Laid = Columns | null;

/** So close before the lens nothing is laid out: it would be larger than the page. */
const NEAREST = 0.12;

/** `each` is how many metres one pixel of the thing is. */
export function laidOn({ at }: { at: Spot }, each: number, camera: PerspectiveCamera, { width, height }: Size): Laid {
  const seen = (x: number, y: number, z: number, w: number) => {
    const { x: across, y: up, w: far } = new Vector4(x, y, z, w).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    return { x: (across * width) / 2, y: (-up * height) / 2, z: far };
  };
  const middle = seen(at.x, at.y, at.z, 1);
  return middle.z < NEAREST ? null : { right: seen(each, 0, 0, 0), down: seen(0, -each, 0, 0), middle };
}

/** The largest a desk is on a screen without being cut. */
export const metresAPixel = ({ wide, high }: Panel, desk: Size) => Math.min(wide / desk.width, high / desk.height);
