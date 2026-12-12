// The race track's music, written out bar by bar: an original rock tune in
// E minor at 140 beats a minute, four bars of intro, a verse and a chorus,
// round and round. sound.ts plays it.

/**
 * One bar. `root` is the chord's root in semitones over E; `beat` the drums on each sixteenth
 * (k kick, s snare, K both, . neither); `hits` the eighths the guitar rings out on rather than
 * chugs; `lead` the tune on each eighth in semitones over E, or null to rest.
 */
export type Bar = { root: number; beat: string; hits: number[]; lead: (number | null)[]; crash?: boolean; busy?: boolean };

const EM = 0;
const C = 8;
const D = 10;
const AM = 5;
const G = 3;

const ROCK = "k...s...k.k.s...";
const PUSH = "k...s..kk.k.s..k";
const FILL = "k...s...s.s.ssss";
const REST = [null, null, null, null, null, null, null, null];

const bar = (root: number, lead: (number | null)[], beat = ROCK, more: Partial<Bar> = {}): Bar => ({ root, beat, hits: [0, 3, 6], lead, ...more });

export const TRACK: { tempo: number; bars: Bar[] } = {
  tempo: 140,
  bars: [
    bar(EM, REST, ROCK, { crash: true }),
    bar(EM, REST),
    bar(C, REST),
    bar(D, REST, FILL, { hits: [0, 2, 4, 6] }),

    bar(EM, [0, null, 3, 0, 7, null, 5, 3], ROCK, { crash: true }),
    bar(EM, [0, null, 3, 5, 7, 10, 7, null], PUSH),
    bar(C, [8, null, 7, 8, 12, null, 10, 8]),
    bar(D, [10, null, 7, 10, 14, null, 12, 10], PUSH),
    bar(EM, [0, null, 3, 0, 7, null, 5, 3]),
    bar(EM, [0, null, 3, 5, 7, 10, 12, null], PUSH),
    bar(C, [15, null, 12, 8, 12, null, 15, null]),
    bar(D, [14, 12, 10, null, 14, null, null, null], FILL, { hits: [0, 2, 4, 6] }),

    bar(AM, [5, null, 8, 12, 10, 8, 5, null], ROCK, { crash: true, busy: true }),
    bar(C, [8, null, 12, 15, 12, null, 8, 7], PUSH, { busy: true }),
    bar(G, [3, null, 7, 10, 15, 14, 10, null], ROCK, { busy: true }),
    bar(D, [2, null, 5, 10, 14, null, 12, 10], PUSH, { busy: true }),
    bar(AM, [12, null, 12, 10, 8, null, 5, null], ROCK, { crash: true, busy: true }),
    bar(C, [8, 10, 12, null, 15, null, 12, null], PUSH, { busy: true }),
    bar(G, [15, 14, 12, 10, 7, null, 10, null], ROCK, { busy: true }),
    bar(D, [10, null, 12, 14, 17, null, null, null], FILL, { hits: [0, 2, 4, 6], busy: true }),

    bar(EM, [12, null, 10, 7, 10, null, 7, 5], ROCK, { crash: true }),
    bar(EM, [7, null, 5, 3, 5, null, 3, 0], PUSH),
    bar(C, [8, null, 12, null, 15, 12, 8, null]),
    bar(D, [10, null, 14, null, 17, 14, 10, null], PUSH),
    bar(EM, [0, null, 3, 0, 7, null, 5, 3]),
    bar(EM, [0, null, 3, 5, 7, 10, 12, null], PUSH),
    bar(C, [15, null, 12, 8, 12, null, 15, null]),
    bar(D, [14, 12, 10, null, 12, 14, 17, null], FILL, { hits: [0, 2, 4, 6] }),
  ],
};
