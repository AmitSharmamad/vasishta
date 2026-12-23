// Where things stand: inside the screen in every view, whatever its size, and the desktop exactly as it lies.
import { expect, test } from "bun:test";
import { AGENT_NAME, CARD, STATION, cardKey, deskKey, desktop, found, service, stationKey, timeline, universe, type Places, type Size } from "@/themes/earth/places";
import { FLAT, focalOf, seenAt, transformOf } from "@/themes/earth/view";

const SCREENS: Size[] = [{ width: 800, height: 700 }, { width: 1440, height: 820 }, { width: 3840, height: 2100 }];
const AHEAD = { yaw: 0, tilt: 0 };
const NAMES = Array.from({ length: 9 }, (_, n) => `s${n}`);

/** Every thing of this kind, whole, on the screen. */
function allInside(places: Places, keys: string[], size: Size, screen: Size) {
  for (const key of keys) {
    const { x, y, scale } = seenAt(places.get(key)!, AHEAD, focalOf(screen.height));
    expect(Math.abs(x) + (size.width * scale) / 2).toBeLessThanOrEqual(screen.width / 2 + 1);
    expect(Math.abs(y) + (size.height * scale) / 2).toBeLessThanOrEqual(screen.height / 2 + 1);
  }
}

for (const screen of SCREENS) {
  test(`everything stands inside a screen ${screen.width} wide`, () => {
    const desks = [1, 2, 3, 4].map((n) => ({ key: deskKey(n), size: screen }));
    const outside = universe(screen, NAMES, desks);
    allInside(outside, NAMES.map(stationKey), { width: STATION.width * 0.7, height: STATION.height }, screen);
    allInside(outside, desks.map(({ key }) => key), screen, screen);
    const days = ["a", "b", "c"].map((name) => ({ name, cards: Array.from({ length: 6 }, (_, n) => `${name}${n}`) }));
    allInside(timeline(screen, days), days.flatMap(({ cards }) => cards.map(cardKey)), CARD, screen);
    allInside(found(screen, NAMES.slice(0, 6)), NAMES.slice(0, 6).map(cardKey), CARD, screen);
    allInside(service(screen, "slack", ["a", "b", "c", "d"]), ["a", "b", "c", "d"].map(cardKey), CARD, screen);
  });
}

test("a desktop before the agent never reaches the agent's name, in a square window too", () => {
  for (const screen of [{ width: 900, height: 656 }, ...SCREENS]) {
    const outside = universe(screen, NAMES, [{ key: deskKey(1), size: screen }]);
    const [name, desk] = [AGENT_NAME, deskKey(1)].map((key) => outside.get(key)!);
    expect(desk!.y - (screen.height * desk!.scale) / 2).toBeGreaterThan(name!.y + 20 * name!.scale);
  }
});

test("the desktop is drawn exactly as it lies on the page", () => {
  expect(desktop(2).get(deskKey(2))).toEqual(FLAT);
  const window = { x: -120, y: 45 };
  const drawn = transformOf(FLAT, AHEAD, focalOf(820), window, window);
  expect(new DOMMatrix(drawn).isIdentity).toBe(true);
});

test("a plate that lies four times smaller on the page is drawn as large as the desktop", () => {
  const drawn = new DOMMatrix(transformOf(FLAT, AHEAD, focalOf(820), { x: -540, y: -307 }, { x: 0, y: 0 }, 4));
  const corner = drawn.transformPoint({ x: 180, y: 102.5 });
  expect([corner.x - 540, corner.y - 307]).toEqual([720, 410]);
});

test("a thing farther off moves less than a nearer one as you look round, and the other way", () => {
  const at = (depth: number) => seenAt({ ...FLAT, depth }, { yaw: 0.1, tilt: 0 }, 1000).x;
  expect(at(1)).toBeLessThan(0);
  expect(at(2)).toBeGreaterThan(0);
});
