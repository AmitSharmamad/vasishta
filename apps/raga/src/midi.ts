// A standard MIDI file read as a song: each instrument's notes in seconds, and where
// every bar starts. Notes, instruments, tempo and time signature are read; the rest
// (pedals, bends, volume) is passed over.

export type Note = { at: number; length: number; pitch: number; velocity: number };
export type Track = { name: string; program: number; drums: boolean; notes: Note[] };
export type Song = {
  /** Seconds, to the end of the last note. */
  length: number;
  /** Beats a minute as the song starts. */
  tempo: number;
  /** The second each bar starts at; always one at least. */
  bars: number[];
  tracks: Track[];
};

/** The channel that is drums in every MIDI file: the tenth, counted from nought. */
const DRUMS = 9;
/** What a file that does not say is played at: 120 beats a minute, four quarters to the bar. */
const TEMPO_US = 500_000;
const QUARTERS = 4;
/** How many bytes follow each kind of channel message, by its high half. */
const SIZE: Record<number, number> = { 8: 2, 9: 2, 10: 2, 11: 2, 12: 1, 13: 1, 14: 2 };

type Change = { tick: number; value: number };

/** The file's bytes, read one after another; past the end is a broken file. */
class Reader {
  at = 0;
  constructor(readonly bytes: Uint8Array) {}

  byte(): number {
    const one = this.bytes[this.at];
    if (one === undefined) throw new Error("The file ends in the middle of the song.");
    this.at += 1;
    return one;
  }

  number(size: number): number {
    let value = 0;
    for (let i = 0; i < size; i += 1) value = value * 256 + this.byte();
    return value;
  }

  /** A number in as many bytes as it needs, seven bits in each. */
  stretch(): number {
    let value = 0;
    let one: number;
    do {
      one = this.byte();
      value = value * 128 + (one & 127);
    } while (one & 128);
    return value;
  }

  text(size: number): string {
    const from = this.at;
    this.at += size;
    return new TextDecoder().decode(this.bytes.subarray(from, this.at));
  }
}

/** One track of the file: its notes in ticks, a part for each instrument it plays, and what it says of time. */
function track(read: Reader, end: number, tempos: Change[], meters: Change[], quarter: number): Track[] {
  const parts = new Map<string, Track>();
  const programs = new Map<number, number>();
  const sounding = new Map<string, Note[]>();
  let name = "";
  let tick = 0;
  let status = 0;
  while (read.at < end) {
    tick += read.stretch();
    // A note's message of the same kind as the last may leave its first byte out.
    const lead = read.bytes[read.at]! & 128 ? read.byte() : status;
    if (lead === 0xff) {
      const kind = read.byte();
      const size = read.stretch();
      const next = read.at + size;
      if (kind === 0x03) name = read.text(size).trim();
      else if (kind === 0x51) tempos.push({ tick, value: read.number(3) });
      else if (kind === 0x58) meters.push({ tick, value: (read.byte() * 4 * quarter) / 2 ** read.byte() });
      read.at = next;
      continue;
    }
    if (lead === 0xf0 || lead === 0xf7) {
      const size = read.stretch();
      read.at += size;
      continue;
    }
    status = lead;
    const size = SIZE[status >> 4];
    if (!size) throw new Error("The file holds something that is not MIDI.");
    const channel = status & 15;
    const first = read.byte();
    const second = size === 2 ? read.byte() : 0;
    const kind = status >> 4;
    if (kind === 12) programs.set(channel, first);
    if (kind !== 8 && kind !== 9) continue;
    const key = `${channel}:${first}`;
    if (kind === 9 && second > 0) {
      const program = programs.get(channel) ?? 0;
      const of = `${channel}:${program}`;
      const part = parts.get(of) ?? { name: "", program, drums: channel === DRUMS, notes: [] };
      parts.set(of, part);
      const note = { at: tick, length: 0, pitch: first, velocity: second };
      part.notes.push(note);
      sounding.set(key, [...(sounding.get(key) ?? []), note]);
    } else {
      const note = sounding.get(key)?.shift();
      if (note) note.length = tick - note.at;
    }
  }
  // A note the file never ends is held to the end of its track.
  for (const left of sounding.values()) for (const note of left) note.length = tick - note.at;
  const all = [...parts.values()];
  return all.map((part) => ({ ...part, name: all.length === 1 ? name : "" }));
}

/** Ticks as seconds, through every change of tempo. */
function clock(tempos: Change[], quarter: number): (tick: number) => number {
  const steps = [{ tick: 0, at: 0, value: TEMPO_US }];
  for (const { tick, value } of [...tempos].sort((a, b) => a.tick - b.tick)) {
    const last = steps.at(-1)!;
    steps.push({ tick, value, at: last.at + ((tick - last.tick) * last.value) / quarter / 1e6 });
  }
  return (tick) => {
    const step = steps.findLast((one) => one.tick <= tick)!;
    return step.at + ((tick - step.tick) * step.value) / quarter / 1e6;
  };
}

/** The tick each bar starts at, through every change of time signature. */
function barred(meters: Change[], quarter: number, end: number): number[] {
  const changes = [{ tick: 0, value: QUARTERS * quarter }, ...meters.filter((one) => one.value > 0).sort((a, b) => a.tick - b.tick)];
  const bars = [0];
  for (;;) {
    const at = bars.at(-1)!;
    const next = at + changes.findLast((one) => one.tick <= at)!.value;
    if (next >= end) return bars;
    bars.push(next);
  }
}

/** The song in a file's bytes; a file that is not one says why. */
export function song(bytes: ArrayBuffer): Song {
  const read = new Reader(new Uint8Array(bytes));
  if (read.bytes.length < 14 || read.text(4) !== "MThd") throw new Error("This is not a MIDI file.");
  const body = read.number(4) + 8;
  read.number(4);
  const quarter = read.number(2);
  if (!quarter || quarter & 0x8000) throw new Error("This file counts time in film frames, which Raga does not read.");
  read.at = body;
  const tempos: Change[] = [];
  const meters: Change[] = [];
  const parts: Track[] = [];
  while (read.at < read.bytes.length) {
    const kind = read.text(4);
    const end = read.number(4) + read.at;
    if (kind === "MTrk") parts.push(...track(read, end, tempos, meters, quarter));
    read.at = end;
  }
  if (!parts.length) throw new Error("This file has no notes in it.");
  const seconds = clock(tempos, quarter);
  const last = Math.max(...parts.map((part) => part.notes.reduce((most, note) => Math.max(most, note.at + note.length), 0)));
  return {
    length: seconds(last),
    tempo: Math.round(6e7 / (tempos.find((one) => one.tick === 0)?.value ?? TEMPO_US)),
    bars: barred(meters, quarter, last).map(seconds),
    tracks: parts.map(({ name, program, drums, notes }) => ({
      name,
      program,
      drums,
      notes: notes.map((note) => ({ ...note, at: seconds(note.at), length: seconds(note.at + note.length) - seconds(note.at) })),
    })),
  };
}
