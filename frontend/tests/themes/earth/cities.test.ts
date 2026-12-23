// The cities that shine at night stand where they are on the Earth, each once.
import { expect, test } from "bun:test";
import { CITIES } from "@/themes/earth/sky/cities";

test("Paris, Tokyo and Sydney are where they are", () => {
  const placeOf = (wanted: string) => CITIES.find(([name]) => name === wanted)!.slice(1, 3);
  expect(placeOf("Paris")).toEqual([2.35, 48.85]);
  expect(placeOf("Tokyo")).toEqual([139.7, 35.7]);
  expect(placeOf("Sydney")).toEqual([151.2, -33.9]);
});

test("no city is named twice, and each is a place on the Earth", () => {
  expect(new Set(CITIES.map(([name]) => name)).size).toBe(CITIES.length);
  for (const [, longitude, latitude] of CITIES) {
    expect(Math.abs(longitude)).toBeLessThan(180);
    expect(Math.abs(latitude)).toBeLessThan(65);
  }
});
