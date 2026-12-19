// The desktop's pointers as CSS variables, drawn at the size chosen with their hotspot scaled.
import { expect, test } from "bun:test";
import { POINTER_SIZES, pointerVariables } from "@/components/os/cursors";

test("every pointer is a variable named for its shape", () => {
  const names = pointerVariables("24").map(([name]) => name);
  expect(names).toContain("--cursor-arrow");
  expect(names).toContain("--cursor-hand");
  expect(names).toHaveLength(33);
});

test("at 48 pixels the drawing is 48 wide and the hotspot doubles", () => {
  const [, arrow] = pointerVariables("48").find(([name]) => name === "--cursor-arrow")!;
  expect(decodeURIComponent(arrow)).toContain("width='48'");
  expect(arrow.endsWith(" 6 4")).toBe(true);
});

test("the sizes offered are 24, 32 and 48", () => {
  expect([...POINTER_SIZES]).toEqual(["24", "32", "48"]);
});
