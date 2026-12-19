// Sudoku puzzles: where a cell sits, which cells are its peers, digits that clash, and a made puzzle's clues and solution.
import { expect, test } from "bun:test";
import { PEERS, boxOf, clashes, colOf, make, rowOf, type Grid } from "@/components/os/apps/sudoku/puzzle";

function isSolved(grid: Grid) {
  return grid.every((digit, cell) => digit >= 1 && digit <= 9 && PEERS[cell].every((peer) => grid[peer] !== digit));
}

test("a cell's row, column and box count from the top left", () => {
  expect([rowOf(0), colOf(0), boxOf(0)]).toEqual([0, 0, 0]);
  expect([rowOf(40), colOf(40), boxOf(40)]).toEqual([4, 4, 4]);
  expect([rowOf(80), colOf(80), boxOf(80)]).toEqual([8, 8, 8]);
  expect(boxOf(30)).toBe(4);
});

test("every cell has twenty peers, never itself", () => {
  expect(PEERS[0]).toHaveLength(20);
  expect(PEERS[0]).not.toContain(0);
  expect(PEERS[0]).toContain(8);
  expect(PEERS[0]).toContain(72);
  expect(PEERS[0]).toContain(20);
  expect(PEERS[0]).not.toContain(30);
});

test("two equal digits in a row both clash; an empty grid has no clash", () => {
  const grid: Grid = Array(81).fill(0);
  expect(clashes(grid).size).toBe(0);
  grid[0] = 5;
  grid[8] = 5;
  grid[40] = 5;
  expect([...clashes(grid)].sort((a, b) => a - b)).toEqual([0, 8]);
});

test("an easy puzzle keeps forty clues that all agree with its solution", () => {
  const { givens, solution } = make("easy");
  expect(isSolved(solution)).toBe(true);
  expect(givens.filter(Boolean)).toHaveLength(40);
  expect(givens.every((digit, cell) => digit === 0 || digit === solution[cell])).toBe(true);
  expect(clashes(givens).size).toBe(0);
});

test("a medium puzzle keeps fewer clues than an easy one", () => {
  const { givens, solution } = make("medium");
  expect(isSolved(solution)).toBe(true);
  expect(givens.filter(Boolean)).toHaveLength(32);
});

test("a hard puzzle keeps at most thirty clues", () => {
  const { givens } = make("hard");
  expect(givens.filter(Boolean).length).toBeLessThanOrEqual(30);
  expect(givens.filter(Boolean).length).toBeGreaterThanOrEqual(25);
});
