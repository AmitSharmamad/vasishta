// The chess computer: it mates when it can, takes what is left hanging, and has no move when none is legal.
import { expect, test } from "bun:test";
import { choose } from "@/components/os/apps/chess/engine";
import { keyOf, legal, nameOf, play, standing, start, type Kind, type Piece, type Position, type Side } from "@/components/os/apps/chess/rules";

function square(name: string) {
  return (8 - Number(name[1])) * 8 + "abcdefgh".indexOf(name[0]);
}

function setup(pieces: Record<string, string>, turn: Side): Position {
  const board: (Piece | null)[] = Array(64).fill(null);
  for (const [name, letter] of Object.entries(pieces)) {
    const side: Side = letter === letter.toUpperCase() ? "w" : "b";
    board[square(name)] = { side, kind: letter.toLowerCase() as Kind };
  }
  return { board, turn, castling: "", passant: null, quiet: 0 };
}

test("the computer plays mate in one", () => {
  const position = setup({ g6: "K", b1: "Q", h8: "k" }, "w");
  const move = choose(position, 2);
  if (!move) throw new Error("no move");
  const after = play(position, move);
  expect(standing(after, [keyOf(after)])).toEqual({ over: true, winner: "w", reason: "Checkmate" });
});

test("the computer, as Black, takes a queen left hanging", () => {
  const move = choose(setup({ a1: "K", d4: "Q", h8: "k", d8: "r", a7: "p", b7: "p" }, "b"), 2);
  expect(move && nameOf(move.from)).toBe("d8");
  expect(move && nameOf(move.to)).toBe("d4");
});

test("the computer promotes a pawn that can queen safely", () => {
  const move = choose(setup({ a1: "K", h3: "k", b7: "P" }, "w"), 1);
  expect(move?.promotion).toBe("q");
});

test("the computer has no move when none is legal", () => {
  expect(choose(setup({ f7: "K", g6: "Q", h8: "k" }, "b"))).toBeNull();
});

test("from the start the computer picks one of the legal moves", () => {
  const move = choose(start(), 2);
  if (!move) throw new Error("no move");
  expect(legal(start())).toContainEqual(move);
});
