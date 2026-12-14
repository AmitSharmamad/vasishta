"use client";

// The sounds of the user's own typing and clicks (Settings › Appearance › Sound): every key
// the same mechanical blue switch, its click going down and again coming up, and a mouse
// button's click. Made live with Web Audio: filtered noise for the clicks and the cap hitting
// the plate, a short tone for the case; or, for the keys, a real blue switch keyboard's
// recording, each key its own press and release (public/sounds). Only what the user does
// plays: events a script sends (the agent's acts, atty/land.ts) are not trusted.
import { useEffect } from "react";
import { readPrefs } from "./prefs";

/** How much each key differs from the last in pitch and loudness, so typing never sounds looped. */
const VARIATION = 0.25;
/** Master gain at full volume, set by ear against a measured peak of about 0.2 a key. */
const LOUDEST = 2;
/** Seconds from the click to the cap meeting the plate: a blue switch clicks before it bottoms out. */
const TRAVEL_S = 0.011;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
/** The recording and where each key's press and release sit in it, in milliseconds; loaded on the first recorded key. */
let recording: Promise<{ buffer: AudioBuffer; keys: Record<string, [number, number][]> }> | null = null;

/** The one audio context, made on the first sound (a browser allows it only after a press). */
function audio(): { ctx: AudioContext; master: GainNode; noise: AudioBuffer } {
  if (!ctx || !master || !noise) {
    ctx = new AudioContext();
    master = ctx.createGain();
    const soft = ctx.createDynamicsCompressor();
    soft.threshold.value = -14;
    soft.ratio.value = 4;
    master.connect(soft).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
  master.gain.value = readPrefs().theme.volume ** 2 * LOUDEST;
  return { ctx, master, noise };
}

/** A burst of filtered noise: a click, the cap meeting the plate. */
function burst(at: number, hz: number, q: number, seconds: number, gain: number, pass: BiquadFilterType = "bandpass"): void {
  const { ctx, master, noise } = audio();
  const source = ctx.createBufferSource();
  source.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = pass;
  filter.frequency.value = hz;
  filter.Q.value = q;
  const level = ctx.createGain();
  level.gain.setValueAtTime(0, at);
  level.gain.linearRampToValueAtTime(gain, at + 0.0008);
  level.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  source.connect(filter).connect(level).connect(master);
  source.start(at, Math.random() * 0.8);
  source.stop(at + seconds + 0.02);
}

/** A short tone: the case under the plate, the mouse shell. */
function tone(at: number, hz: number, seconds: number, gain: number, wave: OscillatorType = "sine", drop = 1): void {
  const { ctx, master } = audio();
  const osc = ctx.createOscillator();
  osc.type = wave;
  osc.frequency.setValueAtTime(hz, at);
  if (drop !== 1) osc.frequency.exponentialRampToValueAtTime(hz * drop, at + seconds);
  const level = ctx.createGain();
  level.gain.setValueAtTime(0, at);
  level.gain.linearRampToValueAtTime(gain, at + 0.001);
  level.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  osc.connect(level).connect(master);
  osc.start(at);
  osc.stop(at + seconds + 0.02);
}

/** A factor near 1, so no two keys sound quite alike. */
function jitter(amount: number): number {
  return 1 + (Math.random() * 2 - 1) * amount * VARIATION;
}

/** The recording and its key map, fetched once. */
function recorded(): NonNullable<typeof recording> {
  recording ??= (async () => {
    const [sound, map] = await Promise.all([fetch("/sounds/blue-switch.wav"), fetch("/sounds/blue-switch.json")]);
    const buffer = await audio().ctx.decodeAudioData(await sound.arrayBuffer());
    return { buffer, keys: (await map.json()) as Record<string, [number, number][]> };
  })();
  return recording;
}

/** A key's press (0) or release (1) from the recording; a key it lacks plays as A. Straight to
 *  the speakers at the chosen volume: the recording is already a whole keyboard's sound. */
async function play(code: string, which: 0 | 1): Promise<void> {
  const { buffer, keys } = await recorded();
  const { ctx } = audio();
  const [start, end] = (keys[code] ?? keys.KeyA!)[which]!;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const level = ctx.createGain();
  level.gain.value = readPrefs().theme.volume;
  source.connect(level).connect(ctx.destination);
  source.start(0, start / 1000, (end - start) / 1000);
}

/** A key going down: the blue switch's click jacket snaps, then the cap meets the plate. */
function keyDown(): void {
  const at = audio().ctx.currentTime + 0.002;
  const pitch = jitter(0.06);
  const loud = jitter(0.2);
  burst(at, 3000 * pitch, 0.7, 0.007, 0.85 * loud, "highpass");
  burst(at, 4200 * pitch, 2.5, 0.01, 0.5 * loud);
  tone(at, 2900 * pitch, 0.012, 0.07 * loud, "triangle");
  const plate = at + TRAVEL_S * jitter(0.15);
  burst(plate, 1800 * pitch, 1.2, 0.03, 0.5 * loud);
  burst(plate, 650 * pitch, 1, 0.035, 0.35 * loud);
  tone(plate, 230 * pitch, 0.03, 0.18 * loud, "sine", 0.8);
}

/** A key coming back up: the click jacket snaps back, softer, and the cap returns to its top. */
function keyUp(): void {
  const at = audio().ctx.currentTime + 0.002;
  const loud = jitter(0.2);
  burst(at, 3800 * jitter(0.06), 3, 0.005, 0.4 * loud);
  burst(at + 0.004, 1400 * jitter(0.06), 1.2, 0.02, 0.18 * loud);
}

/** A mouse button going down: a sharp click, the hollow shell under it. */
function mouseDown(): void {
  const at = audio().ctx.currentTime + 0.002;
  const loud = jitter(0.15);
  burst(at, 3600 * jitter(0.05), 5, 0.006, 1.4 * loud);
  tone(at, 2400, 0.012, 0.16 * loud, "triangle");
  tone(at, 900, 0.022, 0.28 * loud, "sine", 0.8);
}

/** A mouse button coming up: a smaller click. */
function mouseUp(): void {
  const at = audio().ctx.currentTime + 0.002;
  const loud = jitter(0.15);
  burst(at, 4400 * jitter(0.05), 5, 0.005, 0.64 * loud);
  tone(at, 1100, 0.012, 0.12 * loud);
}

/** Whether the event lands where the user writes: a text field, a text box, or editable text. */
function typing(event: KeyboardEvent): boolean {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLInputElement && !["checkbox", "radio", "range", "button", "submit", "color", "file"].includes(target.type);
}

/** Whether the key writes or rubs out text: a letter, a space, Return, Backspace or Delete; not Shift, an arrow or a shortcut. */
function writes(event: KeyboardEvent): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  return event.key.length === 1 || ["Enter", "Backspace", "Delete"].includes(event.key);
}

/** Whether sounds are on and the event is the user's own, not one a script sent. */
function heard(event: Event): boolean {
  return event.isTrusted && readPrefs().theme.sounds;
}

/** While the desktop shows, the user's typing and mouse clicks make their sounds. */
export function useSounds(): void {
  useEffect(() => {
    const held = new Set<string>();
    const down = (event: KeyboardEvent) => {
      if (!heard(event) || event.repeat || !writes(event) || !typing(event)) return;
      held.add(event.code);
      if (readPrefs().theme.keys === "recorded") void play(event.code, 0);
      else keyDown();
    };
    const up = (event: KeyboardEvent) => {
      if (!held.delete(event.code) || !heard(event)) return;
      if (readPrefs().theme.keys === "recorded") void play(event.code, 1);
      else keyUp();
    };
    const press = (event: PointerEvent) => {
      if (heard(event) && event.pointerType === "mouse") mouseDown();
    };
    const release = (event: PointerEvent) => {
      if (heard(event) && event.pointerType === "mouse") mouseUp();
    };
    const gone = new AbortController();
    const options = { capture: true, signal: gone.signal };
    window.addEventListener("keydown", down, options);
    window.addEventListener("keyup", up, options);
    window.addEventListener("pointerdown", press, options);
    window.addEventListener("pointerup", release, options);
    return () => gone.abort();
  }, []);
}
