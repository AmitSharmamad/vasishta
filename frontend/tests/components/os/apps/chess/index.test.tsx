// The chess window: moving by clicks and keys, the move list, promotion, checkmate, undo, flip and the computer's reply.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ChessApp } from "@/components/os/apps/chess";

function square(name: string) {
  return screen.getByRole("gridcell", { name: new RegExp(`^${name}(,|$)`) });
}

function go(from: string, to: string) {
  fireEvent.click(square(from));
  fireEvent.click(square(to));
}

function twoPlayers() {
  fireEvent.pointerDown(screen.getByRole("button", { name: "Against the computer" }), { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Two players" }));
}

function moveList() {
  return within(screen.getByRole("list", { name: "Moves" }));
}

test("a new game shows the pieces, your move and no moves yet", () => {
  render(<ChessApp />);
  expect(screen.getAllByRole("gridcell")).toHaveLength(64);
  expect(square("e1").getAttribute("aria-label")).toBe("e1, white king");
  expect(square("e4").getAttribute("aria-label")).toBe("e4");
  expect(screen.getByText("Your move.")).toBeTruthy();
  expect(screen.getByText("No moves yet.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "New game" })).toHaveProperty("disabled", true);
});

test("picking a piece selects it, and picking an empty square that is no move drops it", () => {
  render(<ChessApp />);
  fireEvent.click(square("g1"));
  expect(square("g1").getAttribute("aria-selected")).toBe("true");
  fireEvent.click(square("e5"));
  expect(square("g1").getAttribute("aria-selected")).toBe("false");
});

test("two players move in turn and the moves are written down", () => {
  render(<ChessApp />);
  twoPlayers();
  expect(screen.getByText("White to move.")).toBeTruthy();
  go("e2", "e4");
  fireEvent.keyDown(square("e7"), { key: "Enter" });
  fireEvent.keyDown(square("e5"), { key: " " });
  fireEvent.keyDown(square("g1"), { key: "a" });
  expect(moveList().getByText("1.")).toBeTruthy();
  expect(moveList().getByText("e4")).toBeTruthy();
  expect(moveList().getByText("e5")).toBeTruthy();
  expect(screen.getByText("Move 2")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(moveList().queryByText("e5")).toBeNull();
  expect(screen.getByText("Black to move.")).toBeTruthy();
});

test("fool's mate ends the game with Black the winner", () => {
  render(<ChessApp />);
  twoPlayers();
  go("f2", "f3");
  go("e7", "e5");
  go("g2", "g4");
  go("d8", "h4");
  expect(screen.getByText("Checkmate. Black wins.")).toBeTruthy();
  expect(moveList().getByText("Qh4#")).toBeTruthy();
  fireEvent.click(square("a2"));
  expect(square("a2").getAttribute("aria-selected")).toBe("false");
  fireEvent.click(screen.getByRole("button", { name: "New game" }));
  expect(screen.getByText("No moves yet.")).toBeTruthy();
});

test("a check is said in the status line", () => {
  render(<ChessApp />);
  twoPlayers();
  go("e2", "e4");
  go("f7", "f6");
  go("d1", "h5");
  expect(screen.getByText("Black to move, in check.")).toBeTruthy();
});

test("a pawn reaching the last rank asks what it becomes", () => {
  render(<ChessApp />);
  twoPlayers();
  const moves = [["h2", "h4"], ["g7", "g5"], ["h4", "g5"], ["f7", "f6"], ["g5", "f6"], ["g8", "h6"], ["f6", "e7"], ["a7", "a6"], ["e7", "d8"]];
  for (const [from, to] of moves) go(from, to);
  const choices = screen.getByRole("group", { name: "Promote to" });
  expect(within(choices).getAllByRole("button")).toHaveLength(4);
  fireEvent.click(square("a2"));
  fireEvent.click(screen.getByRole("button", { name: "Promote to knight" }));
  expect(square("d8").getAttribute("aria-label")).toBe("d8, white knight");
  expect(moveList().getByText("exd8=N")).toBeTruthy();
});

test("flipping the board puts h1 first", () => {
  render(<ChessApp />);
  expect(screen.getAllByRole("gridcell")[0].getAttribute("aria-label")).toBe("a8, black rook");
  fireEvent.click(screen.getByRole("button", { name: "Flip board" }));
  expect(screen.getAllByRole("gridcell")[0].getAttribute("aria-label")).toBe("h1, white rook");
});

test("the computer answers your move, and undo takes back both", async () => {
  render(<ChessApp />);
  go("e2", "e4");
  expect(screen.getByText("The computer is thinking…")).toBeTruthy();
  await waitFor(() => expect(screen.getByText("Your move.")).toBeTruthy(), { timeout: 4000 });
  expect(moveList().getAllByRole("listitem")[0].textContent).toMatch(/^1\.e4\S+/);
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(screen.getByText("No moves yet.")).toBeTruthy();
});
