// The sudoku window: picking cells, writing digits and notes by keys and buttons, clashes, undo, hints and a solved grid.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SudokuApp } from "@/components/os/apps/sudoku";

async function opened() {
  render(<SudokuApp />);
  expect(screen.getByText("Making a puzzle…")).toBeTruthy();
  await waitFor(() => expect(screen.getByText("Easy")).toBeTruthy());
  return screen.getByRole("application", { name: "Sudoku" });
}

function cellAt(row: number, column: number) {
  return screen.getByRole("gridcell", { name: new RegExp(`^Row ${row}, column ${column},`) });
}

function firstEmpty() {
  return screen.getAllByRole("gridcell", { name: /, empty$/ })[0];
}

function labelOf(element: HTMLElement) {
  return element.getAttribute("aria-label") ?? "";
}

/** The row and column a cell's label names. */
function placeOf(element: HTMLElement) {
  const [row, column] = labelOf(element)
    .split(",")
    .slice(0, 2)
    .map((part) => Number(part.trim().split(" ")[1]));
  return { row, column };
}

test("the first puzzle is an easy one with forty givens", async () => {
  await opened();
  expect(screen.getAllByRole("gridcell")).toHaveLength(81);
  expect(screen.getAllByRole("gridcell", { name: /, given$/ })).toHaveLength(40);
  expect(screen.getByLabelText("Time").textContent).toBe("0:00");
});

test("a digit typed in a picked empty cell is written, typed again it is taken out", async () => {
  const app = await opened();
  const cell = firstEmpty();
  const { row, column } = placeOf(cell);
  fireEvent.click(cell);
  expect(cell.getAttribute("aria-selected")).toBe("true");
  fireEvent.keyDown(app, { key: "7" });
  expect(labelOf(cellAt(row, column))).toBe(`Row ${row}, column ${column}, 7`);
  fireEvent.keyDown(app, { key: "7" });
  expect(labelOf(cellAt(row, column))).toBe(`Row ${row}, column ${column}, empty`);
  fireEvent.keyDown(app, { key: "4" });
  fireEvent.keyDown(app, { key: "Backspace" });
  expect(labelOf(cellAt(row, column))).toBe(`Row ${row}, column ${column}, empty`);
});

test("a given cell takes no digit and cannot be erased", async () => {
  const app = await opened();
  const given = screen.getAllByRole("gridcell", { name: /, given$/ })[0];
  const before = labelOf(given);
  fireEvent.click(given);
  fireEvent.keyDown(app, { key: "1" });
  expect(labelOf(given)).toBe(before);
  expect(screen.getByRole("button", { name: "Erase" })).toHaveProperty("disabled", true);
});

test("arrows move the pick from the centre, wrapping at the edges", async () => {
  const app = await opened();
  fireEvent.keyDown(app, { key: "ArrowUp" });
  expect(cellAt(4, 5).getAttribute("aria-selected")).toBe("true");
  fireEvent.keyDown(app, { key: "ArrowLeft" });
  fireEvent.keyDown(app, { key: "ArrowDown" });
  fireEvent.keyDown(app, { key: "ArrowRight" });
  expect(cellAt(5, 5).getAttribute("aria-selected")).toBe("true");
  for (let i = 0; i < 5; i++) fireEvent.keyDown(app, { key: "ArrowRight" });
  expect(cellAt(5, 1).getAttribute("aria-selected")).toBe("true");
  fireEvent.keyDown(app, { key: "ArrowUp", ctrlKey: true });
  expect(cellAt(5, 1).getAttribute("aria-selected")).toBe("true");
});

/** Two digits whose buttons still take a press: a digit placed nine times is spent. */
function openDigits() {
  return screen
    .getAllByRole("button", { name: /^Write \d$/ })
    .filter((button) => !button.hasAttribute("disabled"))
    .map((button) => labelOf(button).split(" ")[1])
    .slice(0, 2);
}

test("with notes on, digits are noted in the cell and the cell stays empty", async () => {
  const app = await opened();
  const [low, high] = openDigits();
  const cell = firstEmpty();
  const { row, column } = placeOf(cell);
  fireEvent.click(cell);
  fireEvent.keyDown(app, { key: "n" });
  expect(screen.getByRole("button", { name: "Notes on" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: `Note ${low}` }));
  fireEvent.click(screen.getByRole("button", { name: `Note ${high}` }));
  expect(labelOf(cellAt(row, column))).toBe(`Row ${row}, column ${column}, empty`);
  expect(cellAt(row, column).textContent).toBe(`${low}${high}`);
  fireEvent.click(screen.getByRole("button", { name: `Note ${low}` }));
  expect(cellAt(row, column).textContent).toBe(high);
  fireEvent.click(screen.getByRole("button", { name: "Notes on" }));
  fireEvent.click(screen.getByRole("button", { name: `Write ${high}` }));
  expect(cellAt(row, column).textContent).toBe(high);
  fireEvent.click(screen.getByRole("button", { name: "Erase" }));
  expect(cellAt(row, column).textContent).toBe("");
});

test("undo takes back the last change", async () => {
  const app = await opened();
  expect(screen.getByRole("button", { name: "Undo" })).toHaveProperty("disabled", true);
  const cell = firstEmpty();
  const { row, column } = placeOf(cell);
  fireEvent.click(cell);
  fireEvent.keyDown(app, { key: "2" });
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(labelOf(cellAt(row, column))).toBe(`Row ${row}, column ${column}, empty`);
});

test("a digit its row already holds shows as a clash", async () => {
  const app = await opened();
  const given = screen.getAllByRole("gridcell", { name: /, given$/ })[0];
  const digit = labelOf(given).split(", ")[2];
  const row = placeOf(given).row;
  const empty = screen.getAllByRole("gridcell", { name: new RegExp(`^Row ${row}, .*empty$`) })[0];
  fireEvent.click(empty);
  fireEvent.keyDown(app, { key: digit });
  expect(empty.querySelector("span")?.className).toContain("text-danger");
});

test("a hint writes the right digit in the picked cell", async () => {
  await opened();
  const cell = firstEmpty();
  const { row, column } = placeOf(cell);
  fireEvent.click(cell);
  fireEvent.click(screen.getByRole("button", { name: "Hint" }));
  expect(labelOf(cellAt(row, column))).toMatch(new RegExp(`^Row ${row}, column ${column}, [1-9]$`));
});

test("hints until the grid is full solve it, and a new puzzle starts over", async () => {
  await opened();
  while (screen.queryAllByRole("gridcell", { name: /, empty$/ }).length > 0) fireEvent.click(screen.getByRole("button", { name: "Hint" }));
  expect(screen.getByText(/^Solved in \d+:\d\d$/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Hint" })).toHaveProperty("disabled", true);
  const buttons = screen.getAllByRole("button", { name: "New puzzle" });
  fireEvent.click(buttons[0]);
  expect(screen.queryByText(/^Solved in/)).toBeNull();
  expect(screen.getAllByRole("gridcell", { name: /, given$/ })).toHaveLength(40);
});

test("the new puzzle menu makes a puzzle of the level picked", async () => {
  await opened();
  fireEvent.pointerDown(screen.getByRole("button", { name: "New puzzle" }), { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Medium" }));
  expect(screen.getByText("Medium")).toBeTruthy();
  expect(screen.getAllByRole("gridcell", { name: /, given$/ })).toHaveLength(32);
});

test("a key pressed in the new puzzle menu leaves the board as it is", async () => {
  await opened();
  fireEvent.click(firstEmpty());
  const empties = screen.getAllByRole("gridcell", { name: /, empty$/ }).length;
  fireEvent.pointerDown(screen.getByRole("button", { name: "New puzzle" }), { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.keyDown(screen.getByRole("menuitemradio", { name: "Medium" }), { key: "5" });
  expect(screen.getAllByRole("gridcell", { name: /, empty$/, hidden: true })).toHaveLength(empties);
});
