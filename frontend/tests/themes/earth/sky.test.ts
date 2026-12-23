// How sharp the sky is drawn: as the screen, and never more than a laptop's whole screen of pixels.
import { expect, test } from "bun:test";
import { sharpnessOf } from "@/themes/earth/sky/sky";

test("a laptop's screen is drawn in full, a larger one with no more pixels than that", () => {
  expect(sharpnessOf(1440, 820, 2)).toBe(2);
  expect(sharpnessOf(1440, 820, 1)).toBe(1);
  const large = sharpnessOf(3840, 2116, 1);
  expect(Math.round(3840 * large * 2116 * large)).toBe(5_000_000);
});
