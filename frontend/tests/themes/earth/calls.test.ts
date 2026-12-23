// A call as the scene follows it: where it goes, how far along it is, and when it is over.
import { expect, test } from "bun:test";
import { heard, isOver, passingOf, stationOf, type Call } from "@/themes/earth/calls";

const asked = (at: number) => heard([], "c1", { kind: "tool_call", id: "1", name: "rest", call: { service: "slack", reason: "Read the channel." } }, at);
const answered = (result: string, at: number): Call => heard(asked(0), "c1", { kind: "tool_result", id: "1", name: "rest", result }, at)[0]!;

test("a call to a service goes to that service, one of the agent's own to its place, any other nowhere", () => {
  expect(stationOf("rest", { service: "slack" })).toBe("slack");
  expect(stationOf("python", {})).toBe("Sandbox");
  expect(stationOf("fold", {})).toBeNull();
  expect(heard([], "c1", { kind: "tool_call", id: "2", name: "fold", call: {} }, 0)).toEqual([]);
});

test("a call says what it is for", () => {
  expect(asked(0)[0]).toMatchObject({ station: "slack", reason: "Read the channel.", ended: null });
});

test("a call goes out, waits there, comes back with its answer, and is over", () => {
  const waiting = asked(0)[0]!;
  expect(passingOf(waiting, 600)).toEqual({ along: 0.5, way: "going" });
  expect(passingOf(waiting, 60_000)).toEqual({ along: 1, way: "there" });
  const done = answered('[result#aaaaaaaaaaaa]\n{"ok": true}', 5000);
  expect(passingOf(done, 5600)).toEqual({ along: 0.5, way: "coming" });
  expect(isOver(done, 7000)).toBe(true);
});

test("a call answered at once still takes the time an eye needs", () => {
  expect(passingOf(answered('[result#aaaaaaaaaaaa]\n{"ok": true}', 20), 600).way).toBe("going");
});

test("a refused call stays at the service, then is over", () => {
  const refused = answered('[result#aaaaaaaaaaaa]\n{"refusal": "not_allowed", "message": "no"}', 2000);
  expect(passingOf(refused, 3000)).toEqual({ along: 1, way: "refused" });
  expect(isOver(refused, 6000)).toBe(true);
});
