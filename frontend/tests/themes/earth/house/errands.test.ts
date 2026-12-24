// What a call looks like in the house: where its light goes, how it looks, and what is said beside it.
import { expect, test } from "bun:test";
import { heard, type Call } from "@/themes/earth/calls";
import { errandsOf, type Standing } from "@/themes/earth/house/errands";
import { HOVERS, keysAt } from "@/themes/earth/house/plan";
import { stationFor } from "@/themes/earth/house/tools";

const standing: Standing = { screenOf: () => 1, boxOf: (service) => (service === "slack" ? 21 : null), waits: () => false, waiting: false, running: [] };
const asked = (name: string, call: Record<string, unknown>, chat = "c1", id = "1") => heard([], chat, { kind: "tool_call", id, name, call: { reason: "Because.", ...call } }, 0);
const refused = (calls: Call[]) => heard(calls, "c1", { kind: "tool_result", id: "1", name: "rest", result: '[result#aaaaaaaaaaaa]\n{"refusal": "not_allowed", "message": "no"}' }, 1500);

test("each tool has its place, one with a service asks it by telephone, and any other has none", () => {
  expect([stationFor("python", {}), stationFor("web", {}), stationFor("schedule", {}), stationFor("mongodb", { service: "shop" }), stationFor("fold", {})]).toEqual(["bench", "globe", "clock", "phone", null]);
});

test("a call the universe has no place for is still heard, for the house", () => {
  expect(asked("schedule", {})).toMatchObject([{ tool: "schedule", station: null }]);
});

test("a request goes to the telephone, takes its service's box, and says why", () => {
  expect(errandsOf(asked("rest", { service: "slack" }), standing, 2000)).toEqual([
    { chat: "c1", station: "phone", at: HOVERS.phone, state: "works", box: 21, screen: null, busy: true, reason: "Because.", call: "rest slack" },
  ]);
});

test("typing goes to the keys before the chat's own screen", () => {
  expect(errandsOf(asked("keyboard", {}), standing, 2000)).toMatchObject([{ at: keysAt(1), screen: 1 }]);
});

test("a refused call is red and moves nothing, and one that waits for you is neither at work", () => {
  expect(errandsOf(refused(asked("rest", { service: "slack" })), standing, 2000)).toMatchObject([{ state: "refused", busy: false, call: "rest slack · refused" }]);
  expect(errandsOf(asked("python", {}), { ...standing, waits: () => true }, 2000)).toMatchObject([{ state: "waits", busy: false }]);
});

test("what waits for you is shown by the letter on the table, before all else", () => {
  const errands = errandsOf(asked("web", {}), { ...standing, waiting: true }, 2000);
  expect(errands.map(({ chat, station, state }) => [chat, station, state])).toEqual([[null, "table", "waits"], ["c1", "globe", "works"]]);
});

test("each chat has one light, at its newest call, until that is over", () => {
  const calls = [...asked("python", {}), ...asked("web", {}, "c2", "2"), ...asked("search", {}, "c1", "3")];
  expect(errandsOf(calls, standing, 2000).map(({ chat, station }) => [chat, station])).toEqual([["c1", "cabinet"], ["c2", "globe"]]);
  expect(errandsOf(refused(asked("rest", { service: "slack" })), standing, 20_000)).toEqual([]);
});

test("a chat that thinks says what it was asked, until its next call says more", () => {
  const thinking: Standing = { ...standing, running: [{ hash: "c1", asked: "Plan my week", doing: "working" }] };
  expect(errandsOf([], thinking, 0)).toMatchObject([{ chat: "c1", station: "rest", reason: "Plan my week", call: "Thinking" }]);
  expect(errandsOf(asked("web", {}), thinking, 2000)).toMatchObject([{ chat: "c1", station: "globe", reason: "Because." }]);
});
