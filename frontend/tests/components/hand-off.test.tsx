// The hand-off's flying layer: a chip flies to the page's icon, and the icon keeps a dot after it lands.
import { afterEach, expect, test } from "bun:test";
import { act, render, waitFor } from "@testing-library/react";
import { HandOffLayer } from "@/components/hand-off";
import { doneArrivals, handOff, hasDot, seen, type Flight } from "@/lib/hand-off";

const realAnimate = HTMLElement.prototype.animate;

afterEach(async () => {
  // A landing takes the next flight a beat later; that beat passes before the next test.
  await new Promise((resolve) => setTimeout(resolve, 100));
  HTMLElement.prototype.animate = realAnimate;
  for (const dest of ["/memories", "/webhooks", "/clock", "/services"]) {
    seen(dest);
    doneArrivals(dest);
  }
});

function onScreen(element: Element) {
  element.getBoundingClientRect = () => new DOMRect(10, 10, 40, 20);
}

function flight(overrides: Partial<Flight> = {}): Flight {
  return { at: document.body, dest: "/memories", label: "Tea is green", direction: "out", ...overrides };
}

test("with no icon to fly to, the flight lands at once and leaves a dot", async () => {
  render(<HandOffLayer />);
  act(() => handOff(flight()));
  await waitFor(() => expect(hasDot("/memories")).toBe(true));
});

test("a fading flight leaves no dot, and the next one follows a beat later", async () => {
  render(<HandOffLayer />);
  act(() => {
    handOff(flight({ dest: "/clock", dissolve: true }));
    handOff(flight({ dest: "/webhooks" }));
  });
  await waitFor(() => expect(hasDot("/webhooks")).toBe(true));
  expect(hasDot("/clock")).toBe(false);
});

test("a chip flies along an arc to the page's icon and bumps it on landing", async () => {
  document.body.innerHTML = '<a data-nav="/services">Services</a><p id="row">row</p>';
  const icon = document.querySelector('[data-nav="/services"]')!;
  const row = document.getElementById("row")!;
  onScreen(icon);
  onScreen(row);
  const runs: { frames: Keyframe[]; onfinish: (() => void) | null; cancel: () => void }[] = [];
  HTMLElement.prototype.animate = function (frames) {
    const run = { frames: frames as Keyframe[], onfinish: null, cancel() {} };
    runs.push(run);
    return run as unknown as Animation;
  };
  handOff(flight({ at: row, dest: "/services", label: "github" }));
  handOff(flight({ at: row, dest: "/services", label: "slack" }));
  const { container } = render(<HandOffLayer />);
  expect(container.textContent).toBe("2 services");
  expect(runs[0]?.frames).toHaveLength(17);
  act(() => runs[0]!.onfinish!());
  expect(icon.classList.contains("nav-bump")).toBe(true);
  expect(hasDot("/services")).toBe(true);
});

test("a flight in from a page fades on the way when it is a forget", () => {
  document.body.innerHTML = '<a data-nav="menu">Menu</a><p id="row">row</p>';
  onScreen(document.querySelector('[data-nav="menu"]')!);
  const row = document.getElementById("row")!;
  onScreen(row);
  const runs: Keyframe[][] = [];
  HTMLElement.prototype.animate = function (frames) {
    runs.push(frames as Keyframe[]);
    return { onfinish: null, cancel() {} } as unknown as Animation;
  };
  const { container, unmount } = render(<HandOffLayer />);
  act(() => handOff(flight({ at: row, direction: "in", dissolve: true, label: "Forgot tea" })));
  expect(container.textContent).toBe("Forgot tea");
  expect(runs[0]?.at(-1)?.opacity).toBeCloseTo(0.05);
  unmount();
});
