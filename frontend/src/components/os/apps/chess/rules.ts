// The rules of chess: the position, every legal move in it (castling, en
// passant and promotion among them), playing a move, and how the game stands
// (check, checkmate, stalemate, or a draw by the fifty-move rule, by repetition
// or for want of material). Squares run 0 (a8) to 63 (h1), rank by rank from
// Black's side, as the board is drawn.

export type Side = "w" | "b";
export type Kind = "p" | "n" | "b" | "r" | "q" | "k";
export type Piece = { side: Side; kind: Kind };

export type Position = {
  board: (Piece | null)[];
  turn: Side;
  /** Which castlings are still allowed: K and Q for White, k and q for Black. */
  castling: string;
  /** The square a pawn just passed over with a double step, where it can be taken en passant. */
  passant: number | null;
  /** Moves by both sides since the last capture or pawn move, for the fifty-move rule. */
  quiet: number;
};

export type Move = { from: number; to: number; piece: Piece; captured: Piece | null; promotion?: Kind; castle?: "k" | "q"; passant?: boolean };

export type Standing = { over: false; check: boolean } | { over: true; winner: Side | null; reason: string };

const BACK: Kind[] = ["r", "n", "b", "q", "k", "b", "n", "r"];

export function start(): Position {
  const board: (Piece | null)[] = Array(64).fill(null);
  BACK.forEach((kind, file) => {
    board[file] = { side: "b", kind };
    board[8 + file] = { side: "b", kind: "p" };
    board[48 + file] = { side: "w", kind: "p" };
    board[56 + file] = { side: "w", kind };
  });
  return { board, turn: "w", castling: "KQkq", passant: null, quiet: 0 };
}

export const other = (side: Side): Side => (side === "w" ? "b" : "w");
export const fileOf = (square: number) => square % 8;
export const rankOf = (square: number) => 8 - Math.floor(square / 8);
export const nameOf = (square: number) => "abcdefgh"[fileOf(square)] + rankOf(square);

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const ROOK = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

/** The square a step of (files, rows) away, or null off the board; rows count down the drawn board. */
function toward(square: number, files: number, rows: number): number | null {
  const file = (square % 8) + files;
  const row = Math.floor(square / 8) + rows;
  return file < 0 || file > 7 || row < 0 || row > 7 ? null : row * 8 + file;
}

/** Whether a side attacks a square: by looking outward from it for each kind of piece that could reach it. */
export function attacked(board: (Piece | null)[], square: number, by: Side): boolean {
  const at = (s: number | null, kinds: Kind[]) => s !== null && board[s]?.side === by && kinds.includes(board[s]!.kind);
  const pawnRow = by === "w" ? 1 : -1;
  if (at(toward(square, -1, pawnRow), ["p"]) || at(toward(square, 1, pawnRow), ["p"])) return true;
  if (KNIGHT.some(([f, r]) => at(toward(square, f, r), ["n"]))) return true;
  if (KING.some(([f, r]) => at(toward(square, f, r), ["k"]))) return true;
  const slides = (ways: number[][], kinds: Kind[]) =>
    ways.some(([f, r]) => {
      for (let s = toward(square, f, r); s !== null; s = toward(s, f, r)) {
        if (!board[s]) continue;
        return at(s, kinds);
      }
      return false;
    });
  return slides(ROOK, ["r", "q"]) || slides(BISHOP, ["b", "q"]);
}

export function kingOf(board: (Piece | null)[], side: Side) {
  return board.findIndex((piece) => piece?.side === side && piece.kind === "k");
}

export function inCheck(position: Position, side: Side = position.turn) {
  return attacked(position.board, kingOf(position.board, side), other(side));
}

/** Every move the pieces can make by their own pattern, before asking whether the mover's king is left in check. */
function reachable(position: Position): Move[] {
  const { board, turn } = position;
  const moves: Move[] = [];
  const add = (from: number, to: number, extra: Partial<Move> = {}) => {
    const piece = board[from]!;
    const captured = extra.passant ? board[to + (turn === "w" ? 8 : -8)] : board[to];
    const last = Math.floor(to / 8) === (turn === "w" ? 0 : 7);
    if (piece.kind === "p" && last) for (const promotion of ["q", "r", "b", "n"] as Kind[]) moves.push({ from, to, piece, captured, promotion });
    else moves.push({ from, to, piece, captured, ...extra });
  };
  board.forEach((piece, from) => {
    if (piece?.side !== turn) return;
    if (piece.kind === "p") {
      const ahead = turn === "w" ? -1 : 1;
      const one = toward(from, 0, ahead);
      if (one !== null && !board[one]) {
        add(from, one);
        const home = Math.floor(from / 8) === (turn === "w" ? 6 : 1);
        const two = toward(from, 0, ahead * 2);
        if (home && two !== null && !board[two]) add(from, two);
      }
      for (const side of [-1, 1]) {
        const to = toward(from, side, ahead);
        if (to === null) continue;
        if (board[to] && board[to]!.side !== turn) add(from, to);
        else if (to === position.passant) add(from, to, { passant: true });
      }
      return;
    }
    const jump = (ways: number[][]) => {
      for (const [f, r] of ways) {
        const to = toward(from, f, r);
        if (to !== null && board[to]?.side !== turn) add(from, to);
      }
    };
    const slide = (ways: number[][]) => {
      for (const [f, r] of ways)
        for (let to = toward(from, f, r); to !== null; to = toward(to, f, r)) {
          if (board[to]?.side === turn) break;
          add(from, to);
          if (board[to]) break;
        }
    };
    if (piece.kind === "n") jump(KNIGHT);
    if (piece.kind === "b" || piece.kind === "q") slide(BISHOP);
    if (piece.kind === "r" || piece.kind === "q") slide(ROOK);
    if (piece.kind === "k") {
      jump(KING);
      castles(position, from, moves);
    }
  });
  return moves;
}

/** Castling: the right not yet lost, the squares between empty, and the king neither in, through nor into check. */
function castles(position: Position, from: number, moves: Move[]) {
  const { board, turn, castling } = position;
  const home = turn === "w" ? 60 : 4;
  if (from !== home || attacked(board, home, other(turn))) return;
  const king = board[from]!;
  const clear = (squares: number[]) => squares.every((s) => !board[s]);
  const safe = (squares: number[]) => squares.every((s) => !attacked(board, s, other(turn)));
  if (castling.includes(turn === "w" ? "K" : "k") && clear([home + 1, home + 2]) && safe([home + 1, home + 2]))
    moves.push({ from, to: home + 2, piece: king, captured: null, castle: "k" });
  if (castling.includes(turn === "w" ? "Q" : "q") && clear([home - 1, home - 2, home - 3]) && safe([home - 1, home - 2]))
    moves.push({ from, to: home - 2, piece: king, captured: null, castle: "q" });
}

export function legal(position: Position): Move[] {
  return reachable(position).filter((move) => !inCheck(play(position, move), position.turn));
}

/** The position after a move; the one before is left as it was. */
export function play(position: Position, move: Move): Position {
  const board = position.board.slice();
  const { from, to, piece } = move;
  board[from] = null;
  board[to] = move.promotion ? { side: piece.side, kind: move.promotion } : piece;
  if (move.passant) board[to + (piece.side === "w" ? 8 : -8)] = null;
  if (move.castle === "k") {
    board[to - 1] = board[to + 1];
    board[to + 1] = null;
  } else if (move.castle === "q") {
    board[to + 1] = board[to - 2];
    board[to - 2] = null;
  }
  // A right is lost when its king or rook moves, or the rook is taken where it stands.
  const lost: Record<number, string> = { 60: "KQ", 4: "kq", 63: "K", 56: "Q", 7: "k", 0: "q" };
  const castling = [...position.castling].filter((right) => !(lost[from] ?? "").includes(right) && !(lost[to] ?? "").includes(right)).join("");
  const double = piece.kind === "p" && Math.abs(to - from) === 16;
  return {
    board,
    turn: other(position.turn),
    castling,
    passant: double ? (from + to) / 2 : null,
    quiet: piece.kind === "p" || move.captured ? 0 : position.quiet + 1,
  };
}

/** What makes a position the same for the repetition rule: the pieces, the side to move and the rights,
 *  taking en passant only where a pawn can. */
export function keyOf(position: Position) {
  const pieces = position.board.map((piece) => (piece ? (piece.side === "w" ? piece.kind.toUpperCase() : piece.kind) : ".")).join("");
  const takes = position.passant !== null && legal(position).some((move) => move.passant);
  return `${pieces} ${position.turn} ${position.castling} ${takes ? position.passant : "-"}`;
}

function bare(board: (Piece | null)[]) {
  const left = board.filter((piece): piece is Piece => piece !== null && piece.kind !== "k");
  return left.length === 0 || (left.length === 1 && (left[0].kind === "b" || left[0].kind === "n"));
}

/** How the game stands now, given every position it has passed through (this one last). */
export function standing(position: Position, seen: string[]): Standing {
  const check = inCheck(position);
  if (legal(position).length === 0)
    return check ? { over: true, winner: other(position.turn), reason: "Checkmate" } : { over: true, winner: null, reason: "Stalemate" };
  if (position.quiet >= 100) return { over: true, winner: null, reason: "Draw by the fifty-move rule" };
  const key = seen[seen.length - 1];
  if (seen.filter((k) => k === key).length >= 3) return { over: true, winner: null, reason: "Draw by repetition" };
  if (bare(position.board)) return { over: true, winner: null, reason: "Draw, not enough material" };
  return { over: false, check };
}

const LETTER: Record<Kind, string> = { p: "", n: "N", b: "B", r: "R", q: "Q", k: "K" };

/** A move in standard algebraic notation (Nf3, exd5, O-O, e8=Q+), read in the position it was played from. */
export function notation(position: Position, move: Move): string {
  const after = play(position, move);
  const replies = legal(after);
  const mark = inCheck(after) ? (replies.length === 0 ? "#" : "+") : "";
  if (move.castle) return (move.castle === "k" ? "O-O" : "O-O-O") + mark;
  const takes = move.captured ? "x" : "";
  if (move.piece.kind === "p") {
    const from = takes ? "abcdefgh"[fileOf(move.from)] : "";
    return `${from}${takes}${nameOf(move.to)}${move.promotion ? `=${LETTER[move.promotion]}` : ""}${mark}`;
  }
  // When two pieces of a kind could go to the same square, the file (or else the rank) tells them apart.
  const rivals = legal(position).filter((m) => m.to === move.to && m.from !== move.from && m.piece.kind === move.piece.kind);
  let which = "";
  if (rivals.length) {
    if (rivals.every((m) => fileOf(m.from) !== fileOf(move.from))) which = "abcdefgh"[fileOf(move.from)];
    else if (rivals.every((m) => rankOf(m.from) !== rankOf(move.from))) which = String(rankOf(move.from));
    else which = nameOf(move.from);
  }
  return `${LETTER[move.piece.kind]}${which}${takes}${nameOf(move.to)}${mark}`;
}
