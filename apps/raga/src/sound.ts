// The sound of a song, made in the page by the browser's own audio: a voice for each
// of MIDI's sixteen families of instruments, and the drums from noise and a falling
// tone. Nothing is loaded, since the sandboxed page can reach nothing.
import type { Note, Song, Track } from "./midi";

/** What a voice is made of: its waves (shape, times the note's pitch, loudness), how it starts, falls and ends, in seconds, and how bright it is. */
type Voice = { name: string; waves: [OscillatorType, number, number][]; attack: number; fall: number; held: number; release: number; bright: number };

/** MIDI's families in its own order: eight programs each. */
const VOICES: Voice[] = [
  { name: "Piano", waves: [["triangle", 1, 1], ["sine", 2, 0.35]], attack: 0.004, fall: 0.5, held: 0.15, release: 0.15, bright: 6 },
  { name: "Bells", waves: [["sine", 1, 1], ["sine", 3.98, 0.3]], attack: 0.002, fall: 0.35, held: 0, release: 0.4, bright: 12 },
  { name: "Organ", waves: [["sine", 1, 1], ["sine", 2, 0.6], ["sine", 3, 0.3]], attack: 0.01, fall: 0.1, held: 0.9, release: 0.05, bright: 10 },
  { name: "Guitar", waves: [["sawtooth", 1, 0.6], ["triangle", 1, 0.6]], attack: 0.003, fall: 0.35, held: 0.08, release: 0.1, bright: 5 },
  { name: "Bass", waves: [["sawtooth", 1, 0.7], ["sine", 1, 0.9]], attack: 0.006, fall: 0.4, held: 0.4, release: 0.06, bright: 4 },
  { name: "Strings", waves: [["sawtooth", 1, 0.5], ["sawtooth", 1.004, 0.5]], attack: 0.09, fall: 0.3, held: 0.8, release: 0.18, bright: 5 },
  { name: "Ensemble", waves: [["sawtooth", 0.997, 0.4], ["sawtooth", 1.003, 0.4], ["triangle", 1, 0.4]], attack: 0.12, fall: 0.3, held: 0.85, release: 0.25, bright: 4 },
  { name: "Brass", waves: [["sawtooth", 1, 0.9]], attack: 0.04, fall: 0.15, held: 0.75, release: 0.08, bright: 6 },
  { name: "Reed", waves: [["square", 1, 0.5], ["triangle", 1, 0.4]], attack: 0.03, fall: 0.2, held: 0.8, release: 0.07, bright: 5 },
  { name: "Flute", waves: [["sine", 1, 1], ["triangle", 2, 0.15]], attack: 0.05, fall: 0.2, held: 0.85, release: 0.1, bright: 8 },
  { name: "Lead", waves: [["square", 1, 0.4], ["sawtooth", 1.005, 0.4]], attack: 0.01, fall: 0.2, held: 0.7, release: 0.08, bright: 7 },
  { name: "Pad", waves: [["triangle", 0.996, 0.6], ["sawtooth", 1.004, 0.3]], attack: 0.3, fall: 0.5, held: 0.9, release: 0.5, bright: 4 },
  { name: "Effects", waves: [["sine", 1, 0.7], ["triangle", 1.5, 0.3]], attack: 0.1, fall: 0.6, held: 0.5, release: 0.5, bright: 6 },
  { name: "Plucked", waves: [["sawtooth", 1, 0.5], ["triangle", 2, 0.4]], attack: 0.002, fall: 0.28, held: 0.03, release: 0.12, bright: 7 },
  { name: "Percussion", waves: [["sine", 1, 1], ["triangle", 2.4, 0.3]], attack: 0.002, fall: 0.12, held: 0, release: 0.08, bright: 8 },
  { name: "Effects", waves: [["triangle", 1, 0.7]], attack: 0.05, fall: 0.5, held: 0.4, release: 0.3, bright: 5 },
];

const voiceOf = (program: number) => VOICES[program >> 3]!;

/** What an instrument is called: the name the file gives it, else its family's. */
export const nameOf = (track: Track) => track.name || familyOf(track);
export const familyOf = (track: Track) => (track.drums ? "Drums" : voiceOf(track.program).name);

const KICKS = new Set([35, 36]);
const SNARES = new Set([37, 38, 39, 40]);
const TOMS = new Set([41, 43, 45, 47, 48, 50]);
const CLOSED_HATS = new Set([42, 44]);

/** How far ahead notes are handed to the browser, in seconds: a window in the background wakes once a second. */
const AHEAD_S = 2;
const WAKE_MS = 200;
/** A moment's room before the first note, so it is not cut. */
const ROOM_S = 0.06;
/** How long a browser that lets sound start takes to start it; one that waits for a click never does. */
const START_MS = 400;
/** One note's loudness of the whole, so that a full chord over a band stays clean. */
const LOUD = 0.16;

export class Player {
  private readonly context = new AudioContext();
  private readonly notes: { note: Note; track: number }[];
  private readonly noise: AudioBuffer;
  /** What is sounding: every instrument's own volume into one; null while nothing plays. */
  private out: { all: GainNode; each: GainNode[] } | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private began = 0;
  private from = 0;
  private next = 0;

  constructor(private readonly song: Song) {
    this.notes = song.tracks.flatMap((one, track) => one.notes.map((note) => ({ note, track }))).sort((a, b) => a.note.at - b.note.at);
    this.noise = this.context.createBuffer(1, this.context.sampleRate, this.context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;
  }

  /** Where the song is, in seconds. */
  get at(): number {
    return this.out ? Math.min(this.song.length, this.from + Math.max(0, this.context.currentTime - this.began)) : this.from;
  }

  /** Play from a second of the song; false when the browser holds sound back until the user clicks here. */
  async play(from: number, muted: Set<number>): Promise<boolean> {
    this.halt();
    await Promise.race([this.context.resume(), new Promise((resolve) => setTimeout(resolve, START_MS))]);
    if (this.context.state !== "running") return false;
    const all = this.context.createGain();
    const even = this.context.createDynamicsCompressor();
    all.connect(even).connect(this.context.destination);
    const each = this.song.tracks.map((_, track) => {
      const gain = this.context.createGain();
      gain.gain.value = muted.has(track) ? 0 : 1;
      gain.connect(all);
      return gain;
    });
    this.out = { all, each };
    this.from = from;
    this.began = this.context.currentTime + ROOM_S;
    const first = this.notes.findIndex((one) => one.note.at >= from);
    this.next = first < 0 ? this.notes.length : first;
    this.hand();
    this.timer = setInterval(() => this.hand(), WAKE_MS);
    return true;
  }

  /** Silence, where the song is kept. */
  halt(): void {
    this.from = this.at;
    clearInterval(this.timer);
    this.out?.all.disconnect();
    this.out = null;
  }

  go(to: number): void {
    this.halt();
    this.from = to;
  }

  mute(muted: Set<number>): void {
    this.out?.each.forEach((gain, track) => {
      gain.gain.value = muted.has(track) ? 0 : 1;
    });
  }

  close(): void {
    this.halt();
    void this.context.close();
  }

  /** The notes due soon, handed to the browser with the moment each sounds. */
  private hand(): void {
    for (; this.next < this.notes.length; this.next += 1) {
      const { note, track } = this.notes[this.next]!;
      const at = this.began + note.at - this.from;
      if (at > this.context.currentTime + AHEAD_S) return;
      const into = this.out!.each[track]!;
      const { drums, program } = this.song.tracks[track]!;
      if (drums) this.hit(note, at, into);
      else this.sing(voiceOf(program), note, at, into);
    }
  }

  private sing(voice: Voice, note: Note, at: number, into: AudioNode): void {
    const pitch = 440 * 2 ** ((note.pitch - 69) / 12);
    const loud = (LOUD * note.velocity) / 127;
    const off = at + Math.max(note.length, voice.attack);
    const end = off + voice.release * 5;
    const tone = this.context.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = Math.min(16_000, Math.max(500, pitch * voice.bright));
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(loud, at + voice.attack);
    gain.gain.setTargetAtTime(loud * voice.held, at + voice.attack, voice.fall);
    gain.gain.setTargetAtTime(0, off, voice.release);
    tone.connect(gain).connect(into);
    for (const [shape, times, part] of voice.waves) {
      const wave = this.context.createOscillator();
      const level = this.context.createGain();
      wave.type = shape;
      wave.frequency.value = pitch * times;
      level.gain.value = part;
      wave.connect(level).connect(tone);
      wave.start(at);
      wave.stop(end);
    }
  }

  private hit(note: Note, at: number, into: AudioNode): void {
    const loud = note.velocity / 127;
    if (KICKS.has(note.pitch)) return this.thump(at, 150, 45, 0.32, loud * 0.8, into);
    if (TOMS.has(note.pitch)) return this.thump(at, 90 + (note.pitch - 41) * 14, 60 + (note.pitch - 41) * 9, 0.3, loud * 0.5, into);
    if (SNARES.has(note.pitch)) return this.hiss(at, "bandpass", 1900, 0.18, loud * 0.6, into);
    this.hiss(at, "highpass", 7500, CLOSED_HATS.has(note.pitch) ? 0.06 : note.pitch === 46 ? 0.28 : 0.9, loud * 0.22, into);
  }

  /** A drum with a skin: a tone that falls as it fades. */
  private thump(at: number, high: number, low: number, length: number, loud: number, into: AudioNode): void {
    const wave = this.context.createOscillator();
    wave.frequency.setValueAtTime(high, at);
    wave.frequency.exponentialRampToValueAtTime(low, at + length / 3);
    wave.connect(this.fade(at, length, loud, into));
    wave.start(at);
    wave.stop(at + length);
  }

  /** A snare, a hat or a cymbal: noise through a filter. */
  private hiss(at: number, type: BiquadFilterType, frequency: number, length: number, loud: number, into: AudioNode): void {
    const noise = this.context.createBufferSource();
    const tone = this.context.createBiquadFilter();
    noise.buffer = this.noise;
    tone.type = type;
    tone.frequency.value = frequency;
    noise.connect(tone).connect(this.fade(at, length, loud, into));
    noise.start(at);
    noise.stop(at + length);
  }

  private fade(at: number, length: number, loud: number, into: AudioNode): GainNode {
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(loud, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    gain.connect(into);
    return gain;
  }
}
