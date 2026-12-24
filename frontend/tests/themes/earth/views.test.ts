// The views, one step at a time, and the keys that step.
import { expect, test } from "bun:test";
import { wayOf } from "@/themes/earth/hands";
import { stationsOf } from "@/themes/earth/story";
import { DESKTOP, HOUSE, TIMELINE, UNIVERSE, stepFrom } from "@/themes/earth/views";

test("out goes from the desktop to the house, the universe and the timeline and stops there; in comes back", () => {
  expect([DESKTOP, HOUSE, UNIVERSE, TIMELINE].map((view) => stepFrom(view, "out"))).toEqual([HOUSE, UNIVERSE, TIMELINE, TIMELINE]);
  expect([TIMELINE, UNIVERSE, HOUSE, DESKTOP].map((view) => stepFrom(view, "in"))).toEqual([UNIVERSE, HOUSE, DESKTOP, DESKTOP]);
  expect(stepFrom({ at: "service", name: "slack" }, "in")).toEqual(UNIVERSE);
});

test("Alt with minus steps out and with plus steps in, and no other keys do", () => {
  const press = (code: string, altKey = true, ctrlKey = false) => wayOf(new KeyboardEvent("keydown", { code, altKey, ctrlKey }));
  expect([press("Minus"), press("Equal"), press("Minus", false), press("Minus", true, true), press("KeyA")]).toEqual(["out", "in", null, null, null]);
});

test("what the agent calls now always stands there, then the services used most", () => {
  const cited = [{ chat: "a", service: "slack", key: "k" }];
  const services = Array.from({ length: 12 }, (_, n) => `s${n}`).concat("slack");
  const all = stationsOf(["Sandbox"], { services, journey: { links: [], seen: [], cited } });
  expect(all).toHaveLength(9);
  expect(all).toContain("Sandbox");
  expect(all).toContain("slack");
});
