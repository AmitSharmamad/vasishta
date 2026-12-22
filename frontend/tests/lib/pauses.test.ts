// What each chat waits on you for: the buttons in each call's own words, and one pause per chat.
import { expect, test } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import { buttonsOf, isGlobal, showPause, usePauses, type Pause } from "@/lib/pauses";

test("only a call the server says reaches every chat is global", () => {
  expect(isGlobal({ reaches: true })).toBe(true);
  expect(isGlobal({})).toBe(false);
});

test("the buttons say the action in the call's own words", () => {
  const words = (tool: string, args: unknown = {}) => buttonsOf({ tool, args });
  expect(words("install")).toEqual({ no: "Don't install", yes: "Install", deletes: false });
  expect(words("update").yes).toBe("Update");
  expect(words("uninstall")).toEqual({ no: "Keep", yes: "Uninstall", deletes: true });
  expect(words("web").yes).toBe("Switch");
  expect(words("schedule").yes).toBe("Schedule");
  expect(words("schedule", { id: "t1" }).yes).toBe("Reschedule");
  expect(words("unschedule").deletes).toBe(true);
  expect(words("webhook").no).toBe("Don't listen");
  expect(words("mouse", { action: "click" }).yes).toBe("Click");
  expect(words("mouse", { action: "double_click" }).yes).toBe("Double-click");
  expect(words("mouse", { action: "right_click" }).yes).toBe("Right-click");
  expect(words("keyboard", { keys: ["Meta", "a"] }).yes).toBe("Press keys");
  expect(words("keyboard", { text: "hi" }).yes).toBe("Type");
  expect(words("mouse", { action: "scroll" }).yes).toBe("Scroll");
  expect(words("open").yes).toBe("Open");
  expect(words("rest", null)).toEqual({ no: "Don't call", yes: "Call", deletes: false });
  expect(words("grpc").yes).toBe("Call");
  expect(words("graphql").yes).toBe("Call");
  expect(words("elasticsearch").yes).toBe("Call");
  expect(words("postgres")).toEqual({ no: "Don't run", yes: "Run", deletes: false });
});

function pause(chat: string, key: string): Pause {
  return { chat, shownIn: chat, key, entry: { kind: "permission", calls: [] }, decide: () => {} };
}

test("each chat holds its own pause and clears only its own", () => {
  const { result } = renderHook(() => usePauses());
  const first = pause("a", "1");
  act(() => showPause("a", first));
  act(() => showPause("b", pause("b", "1")));
  act(() => showPause("a", first));
  expect(result.current.map((one) => one.chat)).toEqual(["a", "b"]);
  act(() => showPause("a", null));
  expect(result.current.map((one) => one.chat)).toEqual(["b"]);
  act(() => showPause("b", null));
  expect(result.current).toEqual([]);
});
