// The sound, all made on Web Audio: an engine that pulses like a twin and
// climbs through each gear, tyre roar, wind and gravel under it, the knocks
// and the crashes, the horn and the siren, and an original rock track (drums,
// bass, a distorted guitar and a lead) through one mixer, so nothing clips.
// It starts on the first key (browsers keep audio off until then) and goes
// quiet while the window is not in front.
import { TRACK, type Bar } from "./tune";

const STEP16 = 60 / TRACK.tempo / 4;
/** E2, the track's lowest note. */
const LOW_E = 82.41;
const hz = (semitones: number) => LOW_E * 2 ** (semitones / 12);

/** A soft clip: the louder the signal, the more its peaks are rounded off. */
function curve(amount: number) {
  const n = 1024;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = ((1 + amount) * x) / (1 + amount * Math.abs(x));
  }
  return c;
}

type Loop = { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode };

export class Sound {
  private ctx: AudioContext | null = null;
  private sfx: GainNode | null = null;
  private band: GainNode | null = null;
  private guitar: AudioNode | null = null;
  private lead: AudioNode | null = null;
  private noise: AudioBuffer | null = null;
  private engine: { a: OscillatorNode; b: OscillatorNode; sub: OscillatorNode; pulse: OscillatorNode; depth: GainNode; filter: BiquadFilterNode; gain: GainNode } | null = null;
  private roar: Loop | null = null;
  private wind: Loop | null = null;
  private gravel: Loop | null = null;
  private skid: Loop | null = null;
  private step = 0;
  private timer: number | null = null;
  private next = 0;
  muted = false;

  wake() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    if (typeof AudioContext === "undefined") return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    const squeeze = ctx.createDynamicsCompressor();
    squeeze.threshold.value = -14;
    squeeze.ratio.value = 8;
    squeeze.attack.value = 0.004;
    squeeze.release.value = 0.2;
    const master = ctx.createGain();
    master.gain.value = 0.8;
    squeeze.connect(master).connect(ctx.destination);
    const bus = (level: number) => {
      const g = ctx.createGain();
      g.gain.value = level;
      g.connect(squeeze);
      return g;
    };
    this.sfx = bus(0.55);
    this.band = bus(0);

    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;

    this.guitar = this.amp(ctx);
    this.lead = this.echo(ctx);
    this.engine = this.motor(ctx, bus(1));
    const road = bus(1);
    this.roar = this.loop(ctx, road, "bandpass", 700, 0.8);
    this.wind = this.loop(ctx, road, "highpass", 2500, 0.5);
    this.gravel = this.loop(ctx, road, "lowpass", 500, 1);
    this.skid = this.loop(ctx, road, "bandpass", 2800, 12);
  }

  /** The guitar's amp: everything played into it is driven hard together, then its fizz is cut. */
  private amp(ctx: AudioContext) {
    const drive = ctx.createGain();
    drive.gain.value = 3;
    const shaper = ctx.createWaveShaper();
    shaper.curve = curve(30);
    shaper.oversample = "4x";
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 2600;
    const body = ctx.createBiquadFilter();
    body.type = "peaking";
    body.frequency.value = 700;
    body.gain.value = 4;
    const out = ctx.createGain();
    out.gain.value = 0.16;
    drive.connect(shaper).connect(tone).connect(body).connect(out).connect(this.band!);
    return drive;
  }

  /** The lead's echo: a dotted eighth behind, fading. */
  private echo(ctx: AudioContext) {
    const input = ctx.createGain();
    const delay = ctx.createDelay(1);
    delay.delayTime.value = STEP16 * 3;
    const back = ctx.createGain();
    back.gain.value = 0.3;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    input.connect(this.band!);
    input.connect(delay).connect(back).connect(delay);
    delay.connect(wet).connect(this.band!);
    return input;
  }

  /** The engine: two saws a hair apart and a sub, through a filter that opens with the revs, throbbing at the firing rate. */
  private motor(ctx: AudioContext, out: GainNode) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 3;
    const throb = ctx.createGain();
    throb.gain.value = 0.7;
    const depth = ctx.createGain();
    depth.gain.value = 0.3;
    const pulse = ctx.createOscillator();
    pulse.type = "square";
    pulse.connect(depth).connect(throb.gain);
    const shaper = ctx.createWaveShaper();
    shaper.curve = curve(4);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const a = ctx.createOscillator();
    a.type = "sawtooth";
    const b = ctx.createOscillator();
    b.type = "sawtooth";
    b.detune.value = 9;
    const sub = ctx.createOscillator();
    sub.type = "triangle";
    for (const o of [a, b, sub]) o.connect(shaper);
    shaper.connect(filter).connect(throb).connect(gain).connect(out);
    for (const o of [a, b, sub, pulse]) o.start();
    return { a, b, sub, pulse, depth, filter, gain };
  }

  private loop(ctx: AudioContext, out: GainNode, type: BiquadFilterType, freq: number, q: number): Loop {
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(out);
    src.start();
    return { src, filter, gain };
  }

  /**
   * The ride as heard: `rev` round the counter and `speed` as a share of top (0 to 1), `load` while the
   * throttle is open, `rough` off the tarmac, `skid` braking hard; all silent unless `on`.
   */
  ride(rev: number, speed: number, load: boolean, rough: boolean, skid: boolean, on: boolean) {
    const ctx = this.ctx;
    const e = this.engine;
    if (!ctx || !e) return;
    const now = ctx.currentTime;
    const live = on && !this.muted;
    const fire = 26 + rev * 120;
    e.a.frequency.setTargetAtTime(fire, now, 0.025);
    e.b.frequency.setTargetAtTime(fire, now, 0.025);
    e.sub.frequency.setTargetAtTime(fire / 2, now, 0.025);
    e.pulse.frequency.setTargetAtTime(fire / 2, now, 0.025);
    e.depth.gain.setTargetAtTime(0.35 - rev * 0.2, now, 0.05);
    e.filter.frequency.setTargetAtTime((load ? 700 : 380) + rev * (load ? 2200 : 1000), now, 0.05);
    e.gain.gain.setTargetAtTime(live ? (load ? 0.22 : 0.13) + rev * 0.08 : 0, now, 0.06);
    const set = (l: Loop | null, level: number) => l?.gain.gain.setTargetAtTime(live ? level : 0, now, 0.08);
    set(this.roar, 0.05 + speed * 0.1);
    this.roar?.filter.frequency.setTargetAtTime(400 + speed * 900, now, 0.1);
    set(this.wind, speed * speed * 0.09);
    set(this.gravel, rough ? 0.12 + speed * 0.25 : 0);
    set(this.skid, skid ? 0.12 : 0);
  }

  private tone(freq: number, dur: number, type: OscillatorType, level: number, to?: number, at = 0, out?: AudioNode) {
    const ctx = this.ctx;
    if (!ctx || !this.sfx || this.muted) return;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(out ?? this.sfx);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** A burst of noise through a filter, its pitch swept from `freq` to `to`. */
  private hiss(dur: number, freq: number, level: number, type: BiquadFilterType = "lowpass", to?: number, at = 0, out?: AudioNode) {
    const ctx = this.ctx;
    if (!ctx || !this.noise || !this.sfx || this.muted) return;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t);
    if (to) filter.frequency.exponentialRampToValueAtTime(to, t + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(out ?? this.sfx);
    src.start(t, Math.random() * 1.5, dur + 0.05);
  }

  play(name: string) {
    if (name === "beep") this.tone(523, 0.16, "square", 0.18);
    else if (name === "go") {
      this.tone(1046, 0.5, "square", 0.18);
      this.tone(523, 0.5, "square", 0.1);
    } else if (name === "punch") {
      this.hiss(0.07, 2200, 0.7, "bandpass", 600);
      this.tone(180, 0.11, "sine", 0.9, 55);
    } else if (name === "kick") {
      this.hiss(0.09, 1200, 0.6, "lowpass", 300);
      this.tone(120, 0.16, "sine", 1, 40);
    } else if (name === "club") {
      this.tone(950, 0.03, "square", 0.25);
      this.hiss(0.1, 1600, 0.7, "bandpass", 500);
      this.tone(140, 0.18, "sine", 1, 45);
    } else if (name === "chain") {
      for (let i = 0; i < 4; i++) this.tone(2200 + Math.random() * 1600, 0.12, "triangle", 0.18, undefined, i * 0.025);
      this.hiss(0.14, 5000, 0.4, "highpass");
      this.tone(130, 0.15, "sine", 0.8, 45);
    } else if (name === "crash") {
      this.hiss(1.1, 3500, 0.9, "lowpass", 250);
      this.tone(80, 0.5, "sine", 1, 28);
      for (let i = 0; i < 6; i++) this.tone(1800 + Math.random() * 3000, 0.08, "square", 0.08, undefined, 0.05 + Math.random() * 0.5);
      this.hiss(0.9, 2600, 0.35, "bandpass", 1200, 0.1);
    } else if (name === "thud") {
      this.tone(100, 0.2, "sine", 0.9, 38);
      this.hiss(0.12, 400, 0.5);
    } else if (name === "land") {
      this.tone(75, 0.18, "sine", 0.9, 35);
      this.hiss(0.08, 900, 0.3);
    } else if (name === "horn") {
      for (const f of [392, 494]) this.tone(f, 0.55, "sawtooth", 0.25, f * 0.94);
    } else if (name === "siren") {
      const ctx = this.ctx;
      if (!ctx || !this.sfx || this.muted) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      for (let i = 0; i < 3; i++) {
        osc.frequency.setValueAtTime(620, t + i * 0.6);
        osc.frequency.linearRampToValueAtTime(1150, t + i * 0.6 + 0.3);
        osc.frequency.linearRampToValueAtTime(620, t + i * 0.6 + 0.6);
      }
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.4, t);
      gain.gain.setValueAtTime(0.4, t + 1.6);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      osc.connect(gain).connect(this.sfx);
      osc.start(t);
      osc.stop(t + 1.85);
    } else if (name === "swish") this.hiss(0.13, 3500, 0.35, "bandpass", 700);
    else if (name === "hurt") {
      this.tone(240, 0.16, "sawtooth", 0.2, 110);
      this.hiss(0.1, 800, 0.3, "bandpass");
    } else if (name === "tick") this.tone(1400, 0.035, "square", 0.12);
    else if (name === "nope") {
      this.tone(196, 0.14, "square", 0.18);
      this.tone(147, 0.22, "square", 0.18, undefined, 0.13);
    } else if (name === "buy") [659, 880, 1319].forEach((f, i) => this.tone(f, 0.14, "square", 0.15, undefined, i * 0.07));
    else if (name === "finish") [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, i === 5 ? 0.5 : 0.14, "square", 0.16, undefined, i * 0.11));
  }

  /** Plays the track while `on` and fades it out when not; its own timer books the notes, so a slow frame never leaves a gap. */
  music(on: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.band) return;
    const play = on && !this.muted;
    this.band.gain.setTargetAtTime(play ? 0.5 : 0, ctx.currentTime, 0.15);
    if (play && this.timer === null) {
      this.book();
      this.timer = window.setInterval(() => this.book(), 50);
    } else if (!play && this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Books every sixteenth that falls in the next third of a second. */
  private book() {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.06;
    while (this.next < ctx.currentTime + 0.3) {
      const bar = TRACK.bars[Math.floor(this.step / 16) % TRACK.bars.length];
      this.sixteenth(this.next, bar, this.step % 16, this.step % (TRACK.bars.length * 16) === 0);
      this.next += STEP16;
      this.step++;
    }
  }

  /** Everything that plays on one sixteenth of a bar. */
  private sixteenth(t: number, bar: Bar, s: number, top: boolean) {
    const at = t - this.ctx!.currentTime;
    const band = this.band!;
    const beat = bar.beat[s];
    if (top || (s === 0 && bar.crash)) this.hiss(1.4, 6000, 0.25, "highpass", 3000, at, band);
    if (beat === "k" || beat === "K") this.tone(150, 0.2, "sine", 1, 42, at, band);
    if (beat === "s" || beat === "K") {
      this.hiss(0.16, 1900, 0.55, "bandpass", 900, at, band);
      this.tone(200, 0.08, "triangle", 0.35, 140, at, band);
    }
    if (s % 2 === 0 || bar.busy) this.hiss(0.035, 9000, s % 4 === 2 ? 0.16 : 0.08, "highpass", undefined, at, band);
    if (s % 2) return;
    const eighth = s / 2;
    // The bass on every eighth: the root, jumping the octave on the off beats.
    const root = bar.root;
    this.note(hz(root + (eighth % 4 === 2 ? 12 : 0)), STEP16 * 1.8, "sawtooth", 0.45, 700, at, band);
    // The guitar chugs muted eighths and rings out on its accents: root, fifth and octave together.
    const ring = bar.hits.includes(eighth);
    for (const k of [12, 19, 24]) this.note(hz(root + k), ring ? STEP16 * 3.6 : STEP16 * 0.7, "sawtooth", ring ? 0.5 : 0.28, 4000, at, this.guitar!);
    const lead = bar.lead[eighth];
    if (lead !== null) this.note(hz(lead + 24), STEP16 * 1.9, "square", 0.22, 3200, at, this.lead!, true);
  }

  private note(freq: number, dur: number, type: OscillatorType, level: number, cut: number, at: number, out: AudioNode, vibrato = false) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    if (vibrato) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 6;
      const wob = ctx.createGain();
      wob.gain.value = freq * 0.008;
      lfo.connect(wob).connect(osc.frequency);
      lfo.start(t + 0.08);
      lfo.stop(t + dur + 0.02);
    }
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cut;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + 0.006);
    gain.gain.setValueAtTime(level * 0.8, t + dur * 0.6);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(filter).connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  close() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    void this.ctx?.close();
    this.ctx = null;
  }
}
