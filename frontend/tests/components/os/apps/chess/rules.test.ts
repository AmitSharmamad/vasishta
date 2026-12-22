// Chess's rules: the start, legal moves (castling, en passant, promotion), playing a move, how a game stands, and notation.
import { expect, test } from "bun:test";
import {
  attacked,
  fileOf,
  inCheck,
  keyOf,
  kingOf,
  legal,
  nameOf,
  notation,
  other,
  play,
  rankOf,
  standing,
  start,
  type Kind,
  type Move,
  type Piece,
  type Position,
  type Side,
} from "@/components/os/apps/chess/rules";

function square(name: string) {
  return (8 - Number(name[1])) * 8 + "abcdefgh".indexOf(name[0]);
}

/** A position from pieces by square: an upper-case letter is White's, a lower-case one Black's. */
function setup(pieces: Record<string, string>, turn: Side = "w", castling = "", passant: number | null = null): Position {
  const board: (Piece | null)[] = Array(64).fill(null);
  for (const [name, letter] of Object.entries(pieces)) {
    const side: Side = letter === letter.toUpperCase() ? "w" : "b";
    board[square(name)] = { side, kind: letter.toLowerCase() as Kind };
  }
  return { board, turn, castling, passant, quiet: 0 };
}

function move(position: Position, from: string, to: string, promotion?: Kind): Move {
  const found = legal(position).find((m) => m.from === square(from) && m.to === square(to) && m.promotion === promotion);
  if (!found) throw new Error(`no legal move ${from}${to}`);
  return found;
}

function targets(position: Position, from: string) {
  return legal(position)
    .filter((m) => m.from === square(from))
    .map((m) => nameOf(m.to))
    .sort();
}

test("squares name themselves by file and rank from a8 to h1", () => {
  expect(nameOf(0)).toBe("a8");
  expect(nameOf(63)).toBe("h1");
  expect(fileOf(square("e4"))).toBe(4);
  expect(rankOf(square("e4"))).toBe(4);
  expect(other("w")).toBe("b");
  expect(other("b")).toBe("w");
});

test("the start has White to move, every castling right and twenty moves", () => {
  const position = start();
  expect(position.turn).toBe("w");
  expect(position.castling).toBe("KQkq");
  expect(position.board[square("e1")]).toEqual({ side: "w", kind: "k" });
  expect(position.board[square("d8")]).toEqual({ side: "b", kind: "q" });
  expect(legal(position)).toHaveLength(20);
  expect(kingOf(position.board, "b")).toBe(square("e8"));
});

test("a pawn's double step leaves a square to take en passant and resets the quiet count", () => {
  const after = play({ ...start(), quiet: 7 }, move(start(), "e2", "e4"));
  expect(after.turn).toBe("b");
  expect(after.passant).toBe(square("e3"));
  expect(after.quiet).toBe(0);
  expect(start().board[square("e2")]).not.toBeNull();
});

test("a knight move counts toward the fifty-move rule", () => {
  const after = play(start(), move(start(), "g1", "f3"));
  expect(after.quiet).toBe(1);
  expect(after.passant).toBeNull();
});

test("a pawn takes en passant and the passed pawn leaves the board", () => {
  const position = setup({ e1: "K", e8: "k", e5: "P", d5: "p" }, "w", "", square("d6"));
  const taking = move(position, "e5", "d6");
  expect(taking.passant).toBe(true);
  expect(taking.captured).toEqual({ side: "b", kind: "p" });
  const after = play(position, taking);
  expect(after.board[square("d5")]).toBeNull();
  expect(after.board[square("d6")]).toEqual({ side: "w", kind: "p" });
  expect(notation(position, taking)).toBe("exd6");
});

test("a pawn reaching the last rank offers four promotions", () => {
  const position = setup({ e1: "K", h8: "k", a7: "P" });
  expect(legal(position).filter((m) => m.from === square("a7")).map((m) => m.promotion)).toEqual(["q", "r", "b", "n"]);
  const after = play(position, move(position, "a7", "a8", "n"));
  expect(after.board[square("a8")]).toEqual({ side: "w", kind: "n" });
  expect(notation(position, move(position, "a7", "a8", "q"))).toBe("a8=Q+");
});

test("a black pawn steps down the board and promotes on the first rank", () => {
  const position = setup({ e1: "K", h8: "k", b2: "p", c7: "p" }, "b");
  expect(targets(position, "c7")).toEqual(["c5", "c6"]);
  expect(legal(position).filter((m) => m.from === square("b2"))).toHaveLength(4);
});

test("both kings castle either side when the way is clear and safe", () => {
  const position = setup({ e1: "K", a1: "R", h1: "R", e8: "k", a8: "r", h8: "r" }, "w", "KQkq");
  const short = move(position, "e1", "g1");
  expect(short.castle).toBe("k");
  const after = play(position, short);
  expect(after.board[square("f1")]).toEqual({ side: "w", kind: "r" });
  expect(after.board[square("h1")]).toBeNull();
  expect(after.castling).toBe("kq");
  expect(notation(position, short)).toBe("O-O");

  const black = setup({ e1: "K", e8: "k", a8: "r" }, "b", "q");
  const long = move(black, "e8", "c8");
  expect(long.castle).toBe("q");
  const done = play(black, long);
  expect(done.board[square("d8")]).toEqual({ side: "b", kind: "r" });
  expect(done.board[square("a8")]).toBeNull();
  expect(notation(black, long)).toBe("O-O-O");
});

test("a king may not castle out of, through or into check", () => {
  const inCheckNow = setup({ e1: "K", h1: "R", e8: "k", e5: "r" }, "w", "K");
  expect(targets(inCheckNow, "e1")).not.toContain("g1");
  const through = setup({ e1: "K", h1: "R", e8: "k", f5: "r" }, "w", "K");
  expect(targets(through, "e1")).not.toContain("g1");
  const blocked = setup({ e1: "K", a1: "R", b1: "N", e8: "k" }, "w", "Q");
  expect(targets(blocked, "e1")).not.toContain("c1");
});

test("a rook taken in its corner loses that side its castling right", () => {
  const position = setup({ e1: "K", h1: "R", e8: "k", h8: "r" }, "w", "Kk");
  expect(play(position, move(position, "h1", "h8")).castling).toBe("");
});

test("a pinned piece may not leave its king in check", () => {
  const position = setup({ e1: "K", e2: "B", e8: "r", a8: "k" });
  expect(targets(position, "e2")).toEqual([]);
});

test("attacks are found from pawns, knights, kings and sliding pieces", () => {
  const board = setup({ e4: "P", c3: "n", g6: "k", a1: "Q", h4: "r" }).board;
  expect(attacked(board, square("d5"), "w")).toBe(true);
  expect(attacked(board, square("e2"), "b")).toBe(true);
  expect(attacked(board, square("f5"), "b")).toBe(true);
  expect(attacked(board, square("h1"), "w")).toBe(true);
  expect(attacked(board, square("e4"), "b")).toBe(true);
  expect(attacked(board, square("a8"), "b")).toBe(false);
});

test("a check is seen from the side to move", () => {
  const position = setup({ e1: "K", e8: "k", e5: "R" }, "b");
  expect(inCheck(position)).toBe(true);
  expect(inCheck(position, "w")).toBe(false);
  expect(standing(position, [keyOf(position)])).toEqual({ over: false, check: true });
});

test("a king with no move in check is checkmate, out of check stalemate", () => {
  const mate = setup({ g6: "K", b1: "Q", h8: "k" }, "w");
  const mating = move(mate, "b1", "b8");
  expect(notation(mate, mating)).toBe("Qb8#");
  const after = play(mate, mating);
  expect(standing(after, [keyOf(after)])).toEqual({ over: true, winner: "w", reason: "Checkmate" });

  const stale = setup({ f7: "K", g6: "Q", h8: "k" }, "b");
  expect(standing(stale, [keyOf(stale)])).toEqual({ over: true, winner: null, reason: "Stalemate" });
});

test("a hundred quiet moves is a draw by the fifty-move rule", () => {
  const position = { ...setup({ e1: "K", e8: "k", a1: "R" }), quiet: 100 };
  expect(standing(position, [keyOf(position)])).toEqual({ over: true, winner: null, reason: "Draw by the fifty-move rule" });
});

test("the same position three times is a draw by repetition", () => {
  const position = setup({ e1: "K", e8: "k", a1: "R" });
  const key = keyOf(position);
  expect(standing(position, [key, "other", key, key]).over).toBe(true);
  expect(standing(position, [key, key])).toEqual({ over: false, check: false });
});

test("two kings, or a king and a minor piece, cannot mate", () => {
  const kings = setup({ e1: "K", e8: "k" });
  expect(standing(kings, [keyOf(kings)])).toEqual({ over: true, winner: null, reason: "Draw, not enough material" });
  const knight = setup({ e1: "K", e8: "k", b1: "N" });
  expect(standing(knight, [keyOf(knight)]).over).toBe(true);
});

test("a position's key names the pieces, the mover, the rights and the en passant square", () => {
  const key = keyOf(start());
  expect(key.startsWith("rnbqkbnrpppppppp")).toBe(true);
  expect(key.endsWith(" w KQkq -")).toBe(true);
});

test("notation tells apart two pieces that could reach the same square", () => {
  const byFile = setup({ e1: "K", e8: "k", b1: "N", f1: "N" });
  expect(notation(byFile, move(byFile, "b1", "d2"))).toBe("Nbd2");
  const byRank = setup({ e1: "K", e8: "k", a1: "R", a5: "R" });
  expect(notation(byRank, move(byRank, "a1", "a3"))).toBe("R1a3");
  const bySquare = setup({ h1: "K", h8: "k", a1: "Q", c1: "Q", a3: "Q" });
  expect(notation(bySquare, move(bySquare, "a1", "b2"))).toBe("Qa1b2+");
});

test("a capture by a piece is written with an x", () => {
  const position = setup({ e1: "K", e8: "k", d1: "Q", d7: "p" });
  expect(notation(position, move(position, "d1", "d7"))).toBe("Qxd7+");
});

test("a double step no pawn can take leaves the same position as any other way there", () => {
  const pieces = { e1: "K", e8: "k", e4: "P" };
  expect(keyOf(setup(pieces, "b", "", square("e3")))).toBe(keyOf(setup(pieces, "b")));
  const taken = { ...pieces, d4: "p" };
  expect(keyOf(setup(taken, "b", "", square("e3")))).not.toBe(keyOf(setup(taken, "b")));
});
