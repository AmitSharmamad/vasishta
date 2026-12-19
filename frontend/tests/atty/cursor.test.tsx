// The agent's pointer drawn over the desktop: a ring where it clicked, and the keys it pressed as keycaps.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { act, render } from "@testing-library/react";
import { Cursor, show, told } from "@/atty/cursor";

class QuietSocket {
  static OPEN = 1;
  readyState = 0;
  onclose: ((event: { code: number }) => void) | null = null;
  send() {}
  close() {
    this.onclose?.({ code: 1000 });
  }
}

const realSocket = globalThis.WebSocket;
const realTimeout = globalThis.setTimeout;

beforeEach(() => {
  globalThis.WebSocket = QuietSocket as unknown as typeof WebSocket;
  // The pointer leaves after the agent is still for a while; here that while is over at once.
  globalThis.setTimeout = ((run: () => void) => realTimeout(run, 0)) as typeof setTimeout;
});

afterEach(async () => {
  await new Promise((resolve) => realTimeout(resolve, 5));
  globalThis.setTimeout = realTimeout;
  globalThis.WebSocket = realSocket;
});

test("nothing is drawn before the agent acts", () => {
  render(<Cursor />);
  expect(document.querySelector("img")).toBeNull();
});

test("a click is drawn as rings at the point it landed", () => {
  render(<Cursor />);
  act(() => show({ kind: "click", x: 40, y: 50 }, { name: "Save", secret: false, x: 40, y: 50 }));
  expect(document.querySelectorAll("circle")).toHaveLength(2);
  expect(document.querySelector("img")?.getAttribute("src")).toBe("/rishi.svg");
});

test("keys pressed show as keycaps, a letter in a password as a dot", () => {
  render(<Cursor />);
  act(() => show({ kind: "key", keys: ["Meta", "a"] }, { name: "Notes", secret: false, x: 1, y: 1 }));
  expect([...document.querySelectorAll("kbd")].map((one) => one.textContent)).toEqual(["⌘", "a"]);
  act(() => show({ kind: "key", keys: ["b"] }, { name: "Password", secret: true, x: 1, y: 1 }));
  expect([...document.querySelectorAll("kbd")].map((one) => one.textContent)).toEqual(["•"]);
});

test("what the agent did to a window points at its middle", () => {
  render(<Cursor />);
  act(() => told("open", "Notes", { x: 2000, y: 10 }));
  const pointer = document.querySelector<HTMLElement>("[style*=translate]");
  expect(pointer?.style.transform).toBe("translate(2000px, 10px)");
  act(() => show({ kind: "type", text: "a very long text that goes on and on past forty characters" }, null));
  expect(pointer?.style.transform).toBe("translate(2000px, 10px)");
});
