// The install running now, as its window reads it: a new word replaces the old, the same word changes nothing.
import { expect, test } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import { showInstall, useInstall, type Install } from "@/lib/installs";

test("the window reads the latest word of the install", () => {
  const { result } = renderHook(() => useInstall());
  const steps: Install["steps"] = [{ name: "gh", state: "started", index: 0, total: 1 }];
  const running: Install = { key: "k1", tool: "install", packages: false, steps, done: false };
  act(() => showInstall(running));
  expect(result.current).toBe(running);
  act(() => showInstall({ ...running }));
  expect(result.current).toBe(running);
  act(() => showInstall({ ...running, done: true }));
  expect(result.current?.done).toBe(true);
});
