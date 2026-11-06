// The engine's note, the knocks and a driving rock loop: a small synth on Web
// Audio. It starts on the first key (browsers keep audio off until a gesture),
// the engine climbs through the gears with the speed, and it all goes quiet
// while the window is not in front.
type Engine = { osc: OscillatorNode; sub: OscillatorNode; gain: GainNode; filter: BiquadFilterNode };

const TEMPO = 152;
const EIGHTH = 60 / TEMPO / 2;
const ROOT = 41.2; // E1
/** The bass riff, four bars of eighths, in semitones over the root. */
const RIFF = [
  0, 0, 12, 0, 0, 10, 0, 7,
  0, 0, 12, 0, 3, 5, 3, 0,
  5, 5, 17, 5, 5, 15, 5, 12,
  7, 7, 19, 7, 3, 3, 5, 7,
];
/** The eighths of each bar the guitar stabs on, a power chord on that bar's root. */
const STABS = new Set([0, 3, 6]);

export class Sound {
  private ctx: AudioContext | null = null;
  private engine: Engine | null = null;
  private noise: AudioBuffer | null = null;
  private band: GainNode | null = null;
  private crunch: WaveShaperNode | null = null;
  private timer: number | null = null;
  private beat = 0;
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
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 600;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 40;
    const sub = ctx.createOscillator();
    sub.type = "square";
    sub.frequency.value = 20;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    osc.connect(filter);
    sub.connect(subGain).connect(filter);
    filter.connect(gain).connect(ctx.destination);
    osc.start();
    sub.start();
    this.engine = { osc, sub, gain, filter };
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    const band = ctx.createGain();
    band.gain.value = 0;
    band.connect(ctx.destination);
    this.band = band;
    const crunch = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / curve.length) * 2 - 1;
      curve[i] = ((Math.PI + 30) * x) / (Math.PI + 30 * Math.abs(x));
    }
    crunch.curve = curve;
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 2400;
    crunch.connect(tone).connect(band);
    this.crunch = crunch;
  }

  /** The band plays while the game is in front and not muted. */
  music(on: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.band) return;
    const play = on && !this.muted;
    this.band.gain.setTargetAtTime(play ? 0.5 : 0, ctx.currentTime, 0.1);
    if (play && this.timer === null) {
      this.next = ctx.currentTime + 0.05;
      this.timer = window.setInterval(() => this.schedule(), 25);
    } else if (!play && this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx) return;
    for (; this.next < ctx.currentTime + 0.12; this.next += EIGHTH) {
      this.bar(this.beat, this.next);
      this.beat = (this.beat + 1) % (RIFF.length * 2);
    }
  }

  /** One eighth of the loop: kick, snare and hat, the bass, and on the stabs a distorted power chord. */
  private bar(i: number, t: number) {
    const ctx = this.ctx!;
    const band = this.band!;
    const at = i % 8;
    if (at === 0 || at === 3 || at === 5) this.drum(t, "kick");
    if (at === 2 || at === 6) this.drum(t, "snare");
    this.drum(t, "hat");
    const note = RIFF[i % RIFF.length];
    const bass = ctx.createOscillator();
    bass.type = "sawtooth";
    bass.frequency.value = ROOT * 2 ** (note / 12);
    const low = ctx.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 520;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + EIGHTH * 0.95);
    bass.connect(low).connect(g).connect(band);
    bass.start(t);
    bass.stop(t + EIGHTH);
    // The guitar sits out the first time round, then comes in.
    if (i >= RIFF.length && STABS.has(at)) {
      const chord = ROOT * 4 * 2 ** (RIFF[(i % RIFF.length) - at] / 12);
      const length = at === 6 ? EIGHTH * 2 : EIGHTH * 1.4;
      for (const k of [1, 1.5, 2]) {
        const osc = ctx.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.value = chord * k;
        osc.detune.value = (Math.random() - 0.5) * 12;
        const gg = ctx.createGain();
        gg.gain.setValueAtTime(0.05, t);
        gg.gain.exponentialRampToValueAtTime(0.001, t + length);
        osc.connect(gg).connect(this.crunch!);
        osc.start(t);
        osc.stop(t + length);
      }
    }
  }

  private drum(t: number, kind: "kick" | "snare" | "hat") {
    const ctx = this.ctx!;
    const band = this.band!;
    if (kind === "kick") {
      const osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(40, t + 0.12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.5, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g).connect(band);
      osc.start(t);
      osc.stop(t + 0.2);
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = kind === "hat" ? "highpass" : "bandpass";
    filter.frequency.value = kind === "hat" ? 7000 : 1800;
    const g = ctx.createGain();
    const length = kind === "hat" ? 0.04 : 0.16;
    g.gain.setValueAtTime(kind === "hat" ? 0.06 : 0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    src.connect(filter).connect(g).connect(band);
    src.start(t, Math.random() * 0.5);
    src.stop(t + length);
  }

  /** The engine at a share of top speed, through five gears. */
  rev(speed: number, on: boolean) {
    const e = this.engine;
    if (!e || !this.ctx) return;
    const t = this.ctx.currentTime;
    const gear = Math.min(4, Math.floor(speed * 5));
    const within = speed * 5 - gear;
    const f = 42 + within * 85 + gear * 14;
    e.osc.frequency.setTargetAtTime(f, t, 0.04);
    e.sub.frequency.setTargetAtTime(f / 2, t, 0.04);
    e.filter.frequency.setTargetAtTime(380 + speed * 1500, t, 0.08);
    e.gain.gain.setTargetAtTime(on && !this.muted ? 0.045 + speed * 0.03 : 0, t, 0.06);
  }

  play(name: string) {
    if (!this.ctx || this.muted) return;
    if (name === "punch") this.burst(0.08, 900, 0.3, "bandpass");
    else if (name === "club") {
      this.burst(0.12, 420, 0.35, "lowpass");
      this.tone(140, 0.08, "square", 0.08);
    } else if (name === "swish") this.burst(0.1, 2600, 0.08, "highpass");
    else if (name === "kick") {
      this.burst(0.1, 300, 0.4, "lowpass");
      this.tone(90, 0.1, "sine", 0.2);
    } else if (name === "hurt") this.tone(190, 0.14, "sawtooth", 0.05);
    else if (name === "thud") this.burst(0.15, 200, 0.3, "lowpass");
    else if (name === "tick") this.tone(660, 0.05, "square", 0.04);
    else if (name === "buy") [660, 990].forEach((f, i) => this.tone(f, 0.12, "square", 0.05, i * 0.1));
    else if (name === "nope") this.tone(150, 0.25, "square", 0.05);
    else if (name === "crash") this.burst(0.7, 700, 0.35, "lowpass");
    else if (name === "beep") this.tone(440, 0.18, "square", 0.06);
    else if (name === "go") this.tone(880, 0.4, "square", 0.06);
    else if (name === "horn") {
      this.tone(330, 0.35, "sawtooth", 0.035);
      this.tone(415, 0.35, "sawtooth", 0.03);
    } else if (name === "siren") [0, 0.3, 0.6].forEach((d) => {
      this.tone(760, 0.15, "square", 0.04, d);
      this.tone(560, 0.15, "square", 0.04, d + 0.15);
    });
    else if (name === "finish") [523, 659, 784].forEach((f, i) => this.tone(f, 0.18, "square", 0.05, i * 0.14));
  }

  private tone(freq: number, length: number, type: OscillatorType, volume: number, delay = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  private burst(length: number, freq: number, volume: number, type: BiquadFilterType) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t);
    src.stop(t + length);
  }

  close() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    void this.ctx?.close();
    this.ctx = null;
    this.engine = null;
  }
}
