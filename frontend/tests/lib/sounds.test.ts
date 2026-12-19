// The sounds of the user's own typing and clicks: what plays, and what stays silent.
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { renderHook } from "@testing-library/react";
import { answer, json } from "../fetch";
import { PREF_DEFAULTS, setPref } from "@/lib/prefs";
import { useSounds } from "@/lib/sounds";

/** What the page asked the speakers to play: one word for each source started. */
const played: string[] = [];

function param() {
  return { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} };
}

function node(kind: string) {
  return {
    gain: param(),
    frequency: param(),
    Q: param(),
    threshold: param(),
    ratio: param(),
    type: "",
    buffer: null as unknown,
    connect<T>(next: T): T {
      return next;
    },
    start() {
      played.push(kind);
    },
    stop() {},
  };
}

class FakeAudioContext {
  state = "suspended";
  currentTime = 0;
  sampleRate = 8;
  destination = node("speakers");
  resume() {
    this.state = "running";
    return Promise.resolve();
  }
  createGain() {
    return node("gain");
  }
  createDynamicsCompressor() {
    return node("compressor");
  }
  createBiquadFilter() {
    return node("filter");
  }
  createOscillator() {
    return node("tone");
  }
  createBufferSource() {
    return node("noise");
  }
  createBuffer(_: number, length: number) {
    const samples = new Float32Array(length);
    return { getChannelData: () => samples };
  }
  decodeAudioData() {
    return Promise.resolve({ recorded: true });
  }
}

beforeAll(() => {
  Object.defineProperty(globalThis, "AudioContext", { configurable: true, value: FakeAudioContext });
});

afterAll(() => {
  Reflect.deleteProperty(globalThis, "AudioContext");
});

afterEach(() => {
  played.length = 0;
  setPref("theme", PREF_DEFAULTS.theme);
});

function trusted<T extends Event>(event: T): T {
  Object.defineProperty(event, "isTrusted", { value: true });
  return event;
}

function key(type: "keydown" | "keyup", target: EventTarget, init: KeyboardEventInit) {
  target.dispatchEvent(trusted(new KeyboardEvent(type, { bubbles: true, code: "KeyA", ...init })));
}

function field(html = "<input>"): HTMLElement {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
}

test("a letter typed in a field clicks going down and again coming up", () => {
  const hook = renderHook(() => useSounds());
  const input = field();
  key("keydown", input, { key: "a" });
  expect(played).toEqual(["noise", "noise", "tone", "noise", "noise", "tone"]);
  played.length = 0;
  key("keyup", input, { key: "a" });
  expect(played).toEqual(["noise", "noise"]);
  hook.unmount();
});

test("keys that write nothing, or land outside a field, are silent", () => {
  const hook = renderHook(() => useSounds());
  const input = field();
  key("keydown", input, { key: "Shift" });
  key("keydown", input, { key: "a", ctrlKey: true });
  key("keydown", input, { key: "a", repeat: true });
  key("keydown", field('<input type="checkbox">'), { key: " " });
  key("keydown", field("<p>text</p>"), { key: "a" });
  key("keyup", input, { key: "a", code: "KeyB" });
  window.dispatchEvent(trusted(new KeyboardEvent("keydown", { key: "a" })));
  expect(played).toEqual([]);
  hook.unmount();
});

test("a script's key and sounds turned off play nothing", () => {
  const hook = renderHook(() => useSounds());
  const input = field("<textarea></textarea>");
  input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "a" }));
  setPref("theme", { ...PREF_DEFAULTS.theme, sounds: false });
  key("keydown", input, { key: "Enter" });
  expect(played).toEqual([]);
  hook.unmount();
});

test("a mouse button clicks down and up, a touch does not", () => {
  const hook = renderHook(() => useSounds());
  window.dispatchEvent(trusted(new PointerEvent("pointerdown", { pointerType: "mouse" })));
  expect(played).toEqual(["noise", "tone", "tone"]);
  played.length = 0;
  window.dispatchEvent(trusted(new PointerEvent("pointerup", { pointerType: "mouse" })));
  expect(played).toEqual(["noise", "tone"]);
  played.length = 0;
  window.dispatchEvent(trusted(new PointerEvent("pointerdown", { pointerType: "touch" })));
  expect(played).toEqual([]);
  hook.unmount();
});

test("the recorded keyboard plays each key's own press and release from one recording", async () => {
  answer("/sounds/blue-switch.wav", new Response(new Uint8Array([1, 2])));
  answer("/sounds/blue-switch.json", json({ KeyA: [[0, 10], [20, 30]] }));
  setPref("theme", { ...PREF_DEFAULTS.theme, keys: "recorded" });
  const hook = renderHook(() => useSounds());
  const input = field('<div contenteditable="true"></div>');
  Object.defineProperty(input, "isContentEditable", { value: true });
  key("keydown", input, { key: "q", code: "KeyQ" });
  key("keyup", input, { key: "q", code: "KeyQ" });
  await new Promise((resolve) => setTimeout(resolve, 5));
  expect(played).toEqual(["noise", "noise"]);
  hook.unmount();
});
