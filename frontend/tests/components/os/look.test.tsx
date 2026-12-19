// The desktop's look on the body while a desktop is mounted: its faces and its pointers, gone when it leaves.
import { expect, test } from "bun:test";
import { renderHook } from "@testing-library/react";
import { ARCH_VARIABLE, useDesktopLook } from "@/components/os/look";

test("the faces and the pointers go on the body, and come off when the desktop leaves", () => {
  const { unmount } = renderHook(() => useDesktopLook());
  expect(document.body.classList.contains(ARCH_VARIABLE)).toBe(true);
  expect(document.body.style.getPropertyValue("--cursor-arrow")).toContain("data:image/svg+xml");
  unmount();
  expect(document.body.classList.contains(ARCH_VARIABLE)).toBe(false);
  expect(document.body.style.getPropertyValue("--cursor-arrow")).toBe("");
});
