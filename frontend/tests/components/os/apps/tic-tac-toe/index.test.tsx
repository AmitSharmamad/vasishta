// The tic-tac-toe window: placing marks, the computer's answer, the score, and the controls under the board.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TicTacToeApp } from "@/components/os/apps/tic-tac-toe";

function cell(row: number, column: number) {
  return screen.getByRole("gridcell", { name: new RegExp(`^Row ${row}, column ${column},`) });
}

function chooseMode(name: string) {
  const trigger = screen.getByRole("button", { name: /Computer, hard|Computer, easy|Two players/ });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.click(screen.getByRole("menuitemradio", { name }));
}

test("a fresh board shows nine empty cells and says it is your turn", () => {
  render(<TicTacToeApp />);
  expect(screen.getAllByRole("gridcell")).toHaveLength(9);
  expect(cell(1, 1).getAttribute("aria-label")).toBe("Row 1, column 1, empty");
  expect(screen.getByText("Your turn.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Restart" })).toHaveProperty("disabled", true);
  expect(screen.getByRole("button", { name: "Reset score" })).toHaveProperty("disabled", true);
});

test("two players take turns and the first line wins and counts", () => {
  render(<TicTacToeApp />);
  chooseMode("Two players");
  expect(screen.getByText("X to play.")).toBeTruthy();
  fireEvent.click(cell(1, 1));
  expect(screen.getByText("O to play.")).toBeTruthy();
  fireEvent.keyDown(cell(2, 1), { key: "Enter" });
  fireEvent.click(cell(1, 2));
  fireEvent.keyDown(cell(2, 2), { key: " " });
  fireEvent.click(cell(1, 3));
  expect(screen.getByText("X wins.")).toBeTruthy();
  expect(screen.getByText("1")).toBeTruthy();
  fireEvent.click(cell(3, 3));
  expect(cell(3, 3).getAttribute("aria-label")).toBe("Row 3, column 3, empty");
});

test("play again after a round hands the first move to the other side", () => {
  render(<TicTacToeApp />);
  chooseMode("Two players");
  for (const [row, column] of [[1, 1], [2, 1], [1, 2], [2, 2], [1, 3]]) fireEvent.click(cell(row, column));
  fireEvent.click(screen.getByRole("button", { name: "Play again" }));
  expect(screen.getByText("O to play.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Reset score" }));
  expect(screen.getByText("X to play.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Reset score" })).toHaveProperty("disabled", true);
});

test("a full board with no line is a draw", () => {
  render(<TicTacToeApp />);
  chooseMode("Two players");
  const moves = [[1, 1], [1, 2], [1, 3], [2, 2], [2, 1], [2, 3], [3, 2], [3, 1], [3, 3]];
  for (const [row, column] of moves) fireEvent.click(cell(row, column));
  expect(screen.getByText("A draw.")).toBeTruthy();
});

test("restart breaks off a round and keeps the opener", () => {
  render(<TicTacToeApp />);
  chooseMode("Two players");
  fireEvent.click(cell(1, 1));
  fireEvent.click(screen.getByRole("button", { name: "Restart" }));
  expect(screen.getByText("X to play.")).toBeTruthy();
  expect(screen.queryAllByRole("gridcell", { name: /, X$/ })).toHaveLength(0);
});

test("the computer answers each mark and takes the line you leave open", async () => {
  render(<TicTacToeApp />);
  fireEvent.click(cell(1, 1));
  expect(cell(1, 1).getAttribute("aria-label")).toBe("Row 1, column 1, X");
  expect(screen.getByText("The computer is thinking…")).toBeTruthy();
  await waitFor(() => expect(cell(2, 2).getAttribute("aria-label")).toBe("Row 2, column 2, O"), { timeout: 1500 });
  fireEvent.click(cell(1, 2));
  await waitFor(() => expect(cell(1, 3).getAttribute("aria-label")).toBe("Row 1, column 3, O"), { timeout: 1500 });
  fireEvent.click(cell(2, 1));
  await waitFor(() => expect(screen.getByText("The computer wins.")).toBeTruthy(), { timeout: 1500 });
  expect(cell(3, 1).getAttribute("aria-label")).toBe("Row 3, column 1, O");
});
