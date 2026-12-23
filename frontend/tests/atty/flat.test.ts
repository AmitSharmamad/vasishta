// A window laid flat for the agent: only while it is drawn tilted, and only for as long as it is looked at.
import { afterEach, expect, test } from "bun:test";
import { drawnAt, flat, flatUntil } from "@/atty/flat";

afterEach(() => {
  document.body.innerHTML = "";
});

function windowIn(scene: boolean): HTMLElement {
  document.body.innerHTML = `<div ${scene ? "data-os-apart" : ""}><section></section></div>`;
  return document.querySelector("section")!;
}

test("a tilted window is flat while it is read, and tilted again after, even when the reading fails", () => {
  const at = windowIn(true);
  expect(flat(at, () => at.hasAttribute("data-os-flat"))).toBe(true);
  expect(at.hasAttribute("data-os-flat")).toBe(false);
  expect(() => flat(at, () => { throw new Error("unread"); })).toThrow("unread");
  expect(at.hasAttribute("data-os-flat")).toBe(false);
});

test("a window on the desktop is not touched", async () => {
  const at = windowIn(false);
  expect(flat(at, () => at.hasAttribute("data-os-flat"))).toBe(false);
  expect(await flatUntil(at, async () => at.hasAttribute("data-os-flat"))).toBe(false);
});

test("for a picture a window stays flat until it is taken", async () => {
  const at = windowIn(true);
  const taken = await flatUntil(at, async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return at.hasAttribute("data-os-flat");
  });
  expect(taken).toBe(true);
  expect(at.hasAttribute("data-os-flat")).toBe(false);
});

test("nothing is pointed at in a window that has been walked past", () => {
  const at = windowIn(true);
  at.style.opacity = "0.1";
  expect(drawnAt(at, { x: 5, y: 5 })).toBeNull();
});
