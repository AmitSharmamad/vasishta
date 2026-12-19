// A call's phase: running wins, then failed, else done.
import { expect, test } from "bun:test";
import { phaseOf } from "@/components/chat/tools/types";

test("a running call is running even with an error", () => {
  expect(phaseOf({ running: true, error: { code: "timeout" } })).toBe("running");
});

test("a call with an error failed, and one without is done", () => {
  expect(phaseOf({ error: { code: "HTTP 404" } })).toBe("failed");
  expect(phaseOf({})).toBe("ok");
});
