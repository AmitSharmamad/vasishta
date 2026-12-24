// A desktop on its screen in the house: from the seat before it, it lies exactly as it does on the page.
import { expect, test } from "bun:test";
import { PerspectiveCamera } from "three";
import { SCREENS, screensOf } from "@/themes/earth/house/plan";
import { laidOn, metresAPixel } from "@/themes/earth/house/wall";
import { seatAt, youIn } from "@/themes/earth/house/you";
import { numbersOf } from "@/themes/earth/view";

const DESKS = [{ width: 1440, height: 816 }, { width: 3840, height: 2116 }, { width: 900, height: 1200 }];
const FLAT = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function lensAt({ x, y, z, turn, nod, wide }: ReturnType<typeof seatAt>, desk: (typeof DESKS)[number]) {
  const camera = new PerspectiveCamera(wide, desk.width / desk.height, 0.05, 200);
  camera.rotation.order = "YXZ";
  camera.position.set(x, y, z);
  camera.rotation.set(nod, turn, 0);
  camera.updateMatrixWorld();
  return camera;
}

test("from its seat every screen shows the desktop pixel for pixel, on any desk", () => {
  for (const desk of DESKS) {
    SCREENS.forEach((panel, n) => {
      const laid = laidOn(panel, metresAPixel(panel, desk), lensAt(seatAt(n, desk), desk), desk)!;
      const window = { x: -120, y: 64 };
      numbersOf(laid, window, window).forEach((value, k) => expect(value).toBeCloseTo(FLAT[k]!, 4));
    });
  }
});

test("a screen behind you is not laid out", () => {
  const desk = DESKS[0]!;
  const away = { ...seatAt(0, desk), turn: Math.PI };
  expect(laidOn(SCREENS[0]!, metresAPixel(SCREENS[0]!, desk), lensAt(away, desk), desk)).toBeNull();
});

test("you stand up from a screen, and sit down at it exactly", () => {
  const desk = DESKS[0]!;
  const you = youIn();
  const stood = { ...you.at };
  you.sit(0, desk);
  expect(you.seated()).toBe(true);
  you.standUp();
  while (you.step(1 / 60, false));
  expect(you.at.x).toBeCloseTo(stood.x);
  you.goToScreen(1, desk);
  while (you.step(1 / 60, false));
  expect(you.seated()).toBe(true);
  expect(you.at).toEqual(seatAt(1, desk));
});

test("three desktops hang there: always the one in view, then yours, then those that need you", () => {
  const spaces = [{ n: 1, doing: null }, { n: 2, doing: null }, { n: 3, doing: "working" as const }, { n: 4, doing: "waiting" as const }, { n: 5, doing: null }];
  expect(screensOf(spaces, 5)).toEqual([1, 4, 5]);
  expect(screensOf(spaces.slice(0, 2), 1)).toEqual([1, 2]);
});
