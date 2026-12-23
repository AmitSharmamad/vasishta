// What moves here moves on a spring that never swings: it answers at once, slows into its place
// without passing it, and turns round smoothly when it is sent elsewhere halfway.

export type Spring = { at: number; speed: number };

export const resting = (at: number): Spring => ({ at, speed: 0 });

/** The spring `seconds` later on its way to `to`; the stiffer, the sooner it is there. */
export function sprung({ at, speed }: Spring, to: number, stiffness: number, seconds: number): Spring {
  // The exact answer, so a slow frame lands where many quick ones would.
  const away = at - to;
  const pull = speed + stiffness * away;
  const left = Math.exp(-stiffness * seconds);
  return { at: to + (away + pull * seconds) * left, speed: (speed - stiffness * pull * seconds) * left };
}

/** Close enough to its place, and slow enough, to be there: `near` is what the eye cannot see. */
export const settled = ({ at, speed }: Spring, to: number, near: number) => Math.abs(at - to) < near && Math.abs(speed) < near * 4;
