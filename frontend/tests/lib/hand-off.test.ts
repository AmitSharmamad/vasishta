// The hand-off store: flights asked for and merged, the rail's dots, and which page a finished call lands on.
import { afterEach, expect, test } from "bun:test";
import {
  arrivalsSince,
  destOf,
  doneArrivals,
  handOff,
  hasDot,
  landed,
  nextFlight,
  onFlight,
  seen,
  subscribe,
  type Flight,
} from "@/lib/hand-off";

afterEach(() => {
  while (nextFlight()) {
    // empties the queue a test left
  }
  for (const dest of ["/memories", "/webhooks", "/clock", "/services"]) {
    seen(dest);
    doneArrivals(dest);
  }
});

function flight(overrides: Partial<Flight> = {}): Flight {
  return { at: document.body, dest: "/memories", label: "a memory", direction: "out", ...overrides };
}

test("a burst to the same page merges into the flight already waiting", () => {
  const later = document.createElement("p");
  handOff(flight());
  handOff(flight({ at: later }));
  handOff(flight({ dissolve: true }));
  const first = nextFlight();
  expect(first?.count).toBe(2);
  expect(first?.at).toBe(later);
  expect(nextFlight()?.dissolve).toBe(true);
  expect(nextFlight()).toBeUndefined();
});

test("the layer is told of each new flight until it lets go", () => {
  const told: string[] = [];
  const off = onFlight((one) => told.push(one.label));
  handOff(flight({ label: "first" }));
  off();
  handOff(flight({ label: "second", dest: "/clock" }));
  expect(told).toEqual(["first"]);
});

test("a landing leaves a dot until the page is visited, and its arrivals until the page lets them go", () => {
  let heard = 0;
  const stop = subscribe(() => {
    heard += 1;
  });
  expect(hasDot("/clock")).toBe(false);
  landed("/clock");
  expect(hasDot("/clock")).toBe(true);
  expect(arrivalsSince("/clock")).toBeLessThan(Date.now() / 1000);
  seen("/clock");
  expect(hasDot("/clock")).toBe(false);
  doneArrivals("/clock");
  expect(arrivalsSince("/clock")).toBeNull();
  stop();
  landed("/clock");
  expect(heard).toBe(3);
});

test("memory calls land on Memories, a forget fading, a recall flying in", () => {
  expect(destOf("remember", {}, null)).toEqual({ dest: "/memories", direction: "out" });
  expect(destOf("revise", {}, null)).toEqual({ dest: "/memories", direction: "out" });
  expect(destOf("forget", {}, null)).toEqual({ dest: "/memories", direction: "out", dissolve: true });
  expect(destOf("recall", {}, null)).toEqual({ dest: "/memories", direction: "in" });
});

test("a webhook or timer lands only once it is live, an unschedule fades", () => {
  expect(destOf("webhook", {}, { state: "pending_handshake" })).toEqual({ dest: "/webhooks", direction: "out" });
  expect(destOf("webhook", {}, { state: "refused" })).toBeNull();
  expect(destOf("schedule", {}, { state: "live" })).toEqual({ dest: "/clock", direction: "out" });
  expect(destOf("schedule", {}, null)).toBeNull();
  expect(destOf("unschedule", {}, null)).toEqual({ dest: "/clock", direction: "out", dissolve: true });
});

test("an install lands on Services only when it wrote something for real", () => {
  const wrote = { rows: [null, { installed: { written: true } }] };
  expect(destOf("install", {}, wrote)).toEqual({ dest: "/services", direction: "out" });
  expect(destOf("install", { dry_run: true }, wrote)).toBeNull();
  expect(destOf("install", {}, { rows: [{ installed: { written: false } }] })).toBeNull();
  expect(destOf("install", {}, null)).toBeNull();
  expect(destOf("search", {}, null)).toBeNull();
});
