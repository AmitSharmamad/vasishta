// Sudoku puzzles: a full grid filled at random, then cells emptied one by one
// for as long as the puzzle keeps exactly one solution, down to the number of
// clues the level asks for. Cells run 0 to 80, row by row; 0 is empty.

export type Grid = number[];
export type Level = "easy" | "medium" | "hard";

/** How many clues each level leaves; Hard stops early when no more can go without a second solution. */
const CLUES: Record<Level, number> = { easy: 40, medium: 32, hard: 25 };

export const rowOf = (cell: number) => Math.floor(cell / 9);
export const colOf = (cell: number) => cell % 9;
export const boxOf = (cell: number) => Math.floor(rowOf(cell) / 3) * 3 + Math.floor(colOf(cell) / 3);

/** The cells that share a row, column or box with each cell. */
export const PEERS: number[][] = Array.from({ length: 81 }, (_, cell) =>
  Array.from({ length: 81 }, (_, other) => other).filter(
    (other) => other !== cell && (rowOf(other) === rowOf(cell) || colOf(other) === colOf(cell) || boxOf(other) === boxOf(cell)),
  ),
);

/** The digits a cell may still take, as bits 1 to 9. */
function allowed(grid: Grid, cell: number) {
  let used = 0;
  for (const peer of PEERS[cell]) used |= 1 << grid[peer];
  return ~used & 0b1111111110;
}

function shuffled<T>(items: T[]) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Counts solutions up to a limit, filling the most constrained cell first; with `fill`, leaves the first solution in the grid. */
function solutions(grid: Grid, limit: number, fill = false, random = false): number {
  let pick = -1;
  let choices = 0;
  let fewest = 10;
  for (let cell = 0; cell < 81; cell++) {
    if (grid[cell]) continue;
    const bits = allowed(grid, cell);
    let count = 0;
    for (let d = 1; d <= 9; d++) if (bits & (1 << d)) count++;
    if (count < fewest) {
      fewest = count;
      pick = cell;
      choices = bits;
      if (count === 0) return 0;
    }
  }
  if (pick < 0) return 1;
  const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => choices & (1 << d));
  let found = 0;
  for (const digit of random ? shuffled(digits) : digits) {
    grid[pick] = digit;
    found += solutions(grid, limit - found, fill, random);
    if (found >= limit) {
      if (!fill) grid[pick] = 0;
      return found;
    }
  }
  grid[pick] = 0;
  return found;
}

export function make(level: Level): { givens: Grid; solution: Grid } {
  const solution: Grid = Array(81).fill(0);
  solutions(solution, 1, true, true);
  const givens = solution.slice();
  let clues = 81;
  for (const cell of shuffled(Array.from({ length: 81 }, (_, i) => i))) {
    if (clues <= CLUES[level]) break;
    const kept = givens[cell];
    givens[cell] = 0;
    if (solutions(givens.slice(), 2) === 1) clues--;
    else givens[cell] = kept;
  }
  return { givens, solution };
}

/** The cells whose digit a peer repeats. */
export function clashes(grid: Grid): Set<number> {
  const out = new Set<number>();
  grid.forEach((digit, cell) => {
    if (digit && PEERS[cell].some((peer) => grid[peer] === digit)) out.add(cell);
  });
  return out;
}
