// Throttle's sound on Web Audio: woken by the first key, each effect by name, the engine as you ride, the music, mute and close.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { Sound } from "@/components/os/apps/throttle/sound";

/** One knob of a node: its value and every change booked on it. */
class Param {
  value = 0;
  booked: { name: string; args: number[] }[] = [];
  setTargetAtTime(...args: number[]) {
    this.booked.push({ name: "setTargetAtTime", args });
  }
  setValueAtTime(...args: number[]) {
    this.booked.push({ name: "setValueAtTime", args });
  }
  exponentialRampToValueAtTime(...args: number[]) {
    this.booked.push({ name: "exponentialRampToValueAtTime", args });
  }
  linearRampToValueAtTime(...args: number[]) {
    this.booked.push({ name: "linearRampToValueAtTime", args });
  }
}

/** Any node the sound makes: every knob it might turn, and connect handing back what it joined. */
class Node {
  gain = new Param();
  frequency = new Param();
  detune = new Param();
  Q = new Param();
  threshold = new Param();
  ratio = new Param();
  attack = new Param();
  release = new Param();
  delayTime = new Param();
  type = "";
  constructor(readonly kind: string) {}
  connect<T>(target: T) {
    return target;
  }
  start() {}
  stop() {}
}

/** A stand-in audio context that keeps the nodes it made, by kind. */
class Context {
  static made: Node[] = [];
  currentTime = 1;
  sampleRate = 100;
  state = "running";
  destination = new Node("destination");
  resumed = false;
  closed = false;
  node(kind: string) {
    const made = new Node(kind);
    Context.made.push(made);
    return made;
  }
  createGain() {
    return this.node("gain");
  }
  createOscillator() {
    return this.node("oscillator");
  }
  createBiquadFilter() {
    return this.node("filter");
  }
  createBufferSource() {
    return this.node("source");
  }
  createWaveShaper() {
    return this.node("shaper");
  }
  createDelay() {
    return this.node("delay");
  }
  createDynamicsCompressor() {
    return this.node("compressor");
  }
  createBuffer(_channels: number, length: number) {
    return { getChannelData: () => new Float32Array(length) };
  }
  async resume() {
    this.resumed = true;
  }
  async close() {
    this.closed = true;
  }
}

let contexts: Context[];

beforeEach(() => {
  contexts = [];
  Context.made = [];
  globalThis.AudioContext = class extends Context {
    constructor() {
      super();
      contexts.push(this);
    }
  } as unknown as typeof AudioContext;
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "AudioContext");
});

function made(kind: string) {
  return Context.made.filter((node) => node.kind === kind).length;
}

function woken() {
  const sound = new Sound();
  sound.wake();
  Context.made = [];
  return sound;
}

test("without Web Audio the sound stays silent and nothing breaks", () => {
  Reflect.deleteProperty(globalThis, "AudioContext");
  const sound = new Sound();
  sound.wake();
  sound.play("crash");
  sound.ride(0.5, 0.5, true, false, false, true);
  sound.music(true);
  sound.close();
  expect(contexts).toHaveLength(0);
});

test("the first key wakes one context with its engine and road noise running", () => {
  const sound = new Sound();
  sound.wake();
  expect(contexts).toHaveLength(1);
  expect(made("oscillator")).toBe(4);
  expect(made("source")).toBe(4);
  sound.wake();
  expect(contexts).toHaveLength(1);
  expect(contexts[0].resumed).toBe(false);
  contexts[0].state = "suspended";
  sound.wake();
  expect(contexts[0].resumed).toBe(true);
});

test("each effect is made of its own tones and bursts of noise", () => {
  const sound = woken();
  const counts: Record<string, number> = {};
  const names = ["beep", "go", "punch", "kick", "club", "chain", "crash", "thud", "land", "horn", "siren", "swish", "hurt", "tick", "nope", "buy", "finish"];
  for (const name of names) {
    Context.made = [];
    sound.play(name);
    counts[name] = made("oscillator") + made("source");
  }
  expect(counts.beep).toBe(1);
  expect(counts.go).toBe(2);
  expect(counts.crash).toBe(9);
  expect(counts.finish).toBe(6);
  expect(Object.values(counts).every((count) => count > 0)).toBe(true);
  Context.made = [];
  sound.play("nothing");
  expect(Context.made).toHaveLength(0);
});

test("muted, the effects make nothing", () => {
  const sound = woken();
  sound.muted = true;
  sound.play("crash");
  sound.play("siren");
  expect(Context.made).toHaveLength(0);
});

test("riding sets the engine louder under throttle and silent when off", () => {
  const sound = new Sound();
  sound.wake();
  // The engine's own level is the twelfth gain made: after the mixer, the guitar, the echo and the engine's bus.
  const engineGain = Context.made.filter((node) => node.kind === "gain")[11];
  sound.ride(0.5, 0.8, true, true, true, true);
  expect(engineGain.gain.booked.at(-1)?.args[0]).toBeCloseTo(0.26);
  sound.ride(0.5, 0.8, false, false, false, true);
  expect(engineGain.gain.booked.at(-1)?.args[0]).toBeCloseTo(0.17);
  sound.ride(0.5, 0.8, true, false, false, false);
  expect(engineGain.gain.booked.at(-1)?.args[0]).toBe(0);
});

test("the music books its notes on a timer while on, and stops when told", async () => {
  const sound = woken();
  sound.music(true);
  const booked = Context.made.length;
  expect(booked).toBeGreaterThan(10);
  contexts[0].currentTime = 3;
  await new Promise((done) => setTimeout(done, 70));
  expect(Context.made.length).toBeGreaterThan(booked);
  sound.music(false);
  const stopped = Context.made.length;
  await new Promise((done) => setTimeout(done, 70));
  expect(Context.made.length).toBe(stopped);
  sound.close();
});

test("closing stops the music and the context", () => {
  const sound = woken();
  sound.music(true);
  sound.close();
  expect(contexts[0].closed).toBe(true);
  Context.made = [];
  sound.play("beep");
  sound.music(true);
  expect(Context.made).toHaveLength(0);
});
