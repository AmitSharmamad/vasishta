// A timer's line says when it fires, in words where the schedule has a plain reading, and what a fire does.
import { expect, test } from "bun:test";
import { firesDoes, firesWhen } from "@/components/vasishta/timer-line";
import type { TimerRow } from "@/lib/agent";
import { cronToEnglish } from "@/lib/cron";

function timer(cron: string, kind: string): TimerRow {
  return { id: "t1", user_id: "u1", label: "x", state: "live", config: { cron, outcome: { kind } }, created_at: "", similarity: null };
}

test("each kind of fire says what it does", () => {
  expect(firesDoes("notify")).toBe("notifies you");
  expect(firesDoes("action")).toBe("runs code");
  expect(firesDoes("agent")).toBe("asks the agent");
  expect(firesDoes("webhook")).toBe("starts a webhook");
});

test("a schedule with a plain reading is said in words, in UTC", () => {
  expect(firesWhen(timer("0 9 * * *", "notify"))).toBe(`${cronToEnglish("0 9 * * *")} (UTC) · notifies you`);
});

test("a schedule nobody reads is given as written, in UTC", () => {
  const odd = "*/7 3-5 1,15 */2 1-5";
  expect(cronToEnglish(odd)).toBe(odd);
  expect(firesWhen(timer(odd, "agent"))).toBe(`at ${odd} (UTC) · asks the agent`);
});
