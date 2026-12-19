// Tic-tac-toe's rules: who has won, when the board is full, and the computer's choice of cell.
import { afterEach, expect, spyOn, test } from "bun:test";
import { choose, empty, full, other, winner, type Board } from "@/components/os/apps/tic-tac-toe/rules";

function board(rows: string): Board {
  return [...rows.replaceAll(" ", "")].map((cell) => (cell === "X" || cell === "O" ? cell : null));
}

afterEach(() => {
  spyOn(Math, "random").mockRestore();
});

test("an empty board has nine open cells and no winner", () => {
  expect(empty()).toEqual(Array(9).fill(null));
  expect(winner(empty())).toBeNull();
  expect(full(empty())).toBe(false);
});

test("the other mark of X is O and of O is X", () => {
  expect(other("X")).toBe("O");
  expect(other("O")).toBe("X");
});

test("three in a row, a column or a diagonal wins, with the line named", () => {
  expect(winner(board("XXX OO. ..."))).toEqual({ mark: "X", line: [0, 1, 2] });
  expect(winner(board("OX. OX. O.X"))).toEqual({ mark: "O", line: [0, 3, 6] });
  expect(winner(board("X.O .XO ..X"))).toEqual({ mark: "X", line: [0, 4, 8] });
  expect(winner(board("X.O XO. O.X"))).toEqual({ mark: "O", line: [2, 4, 6] });
});

test("a full board with no line is full and has no winner", () => {
  const draw = board("XOX XOO OXX");
  expect(full(draw)).toBe(true);
  expect(winner(draw)).toBeNull();
});

test("on hard the computer takes the winning cell", () => {
  expect(choose(board("OO. XX. X.."), "O", "hard")).toBe(2);
});

test("on hard the computer blocks a line about to be completed", () => {
  expect(choose(board("XX. .O. ..."), "O", "hard")).toBe(2);
});

test("on easy the computer sometimes plays at random among open cells", () => {
  spyOn(Math, "random").mockReturnValue(0);
  expect(choose(board("XX. .O. ..."), "O", "easy")).toBe(2);
  spyOn(Math, "random").mockReturnValue(0.99);
  expect(choose(board("XXO OXX X.."), "O", "easy")).toBe(8);
});

test("a hard computer never loses a whole game against itself", () => {
  let cells = empty();
  let mover: "X" | "O" = "X";
  while (!winner(cells) && !full(cells)) {
    cells = cells.slice();
    cells[choose(cells, mover, "hard")] = mover;
    mover = other(mover);
  }
  expect(winner(cells)).toBeNull();
});
