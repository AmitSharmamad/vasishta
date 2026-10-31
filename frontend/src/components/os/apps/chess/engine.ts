// The computer's play: a search a few moves deep (negamax with alpha-beta,
// captures tried first) over a plain judgement of the position, material
// plus where each piece stands. Strong enough to punish a blunder, weak
// enough to lose to a plan.
import { legal, play, inCheck, type Kind, type Move, type Position } from "./rules";

const WORTH: Record<Kind, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const MATE = 100_000;

/** A small bonus by square, from White's side (a8 first); Black reads it mirrored. */
const CENTRE = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 10, 10, 5, 0, -10,
  -10, 5, 10, 15, 15, 10, 5, -10,
  -10, 5, 10, 15, 15, 10, 5, -10,
  -10, 0, 5, 10, 10, 5, 0, -10,
  -10, 0, 0, 5, 5, 0, 0, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
];
const PAWN = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  20, 20, 25, 30, 30, 25, 20, 20,
  5, 5, 10, 25, 25, 10, 5, 5,
  0, 0, 5, 20, 20, 0, 0, 0,
  5, -5, -5, 0, 0, -5, -5, 5,
  5, 10, 10, -20, -20, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];
const KING = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
];

/** The position as the side to move sees it: positive is good for them. */
function judge(position: Position) {
  let score = 0;
  position.board.forEach((piece, square) => {
    if (!piece) return;
    const seat = piece.side === "w" ? square : (7 - Math.floor(square / 8)) * 8 + (square % 8);
    const place = piece.kind === "p" ? PAWN[seat] : piece.kind === "k" ? KING[seat] : piece.kind === "r" ? 0 : CENTRE[seat];
    score += (piece.side === "w" ? 1 : -1) * (WORTH[piece.kind] + place);
  });
  return position.turn === "w" ? score : -score;
}

/** Captures of the biggest piece by the smallest first, then promotions: the search cuts sooner. */
function ordered(moves: Move[]) {
  const rank = (move: Move) => (move.captured ? 10 * WORTH[move.captured.kind] - WORTH[move.piece.kind] : 0) + (move.promotion ? WORTH[move.promotion] : 0);
  return moves.sort((a, b) => rank(b) - rank(a));
}

function search(position: Position, depth: number, alpha: number, beta: number, ply: number): number {
  const moves = legal(position);
  if (moves.length === 0) return inCheck(position) ? -MATE + ply : 0;
  if (depth === 0) return judge(position);
  for (const move of ordered(moves)) {
    const score = -search(play(position, move), depth - 1, -beta, -alpha, ply + 1);
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

/** The computer's move, searched so many plies deep; among equal moves it picks at random, so games differ. */
export function choose(position: Position, depth = 3): Move | null {
  const moves = ordered(legal(position));
  let best = -Infinity;
  let picks: Move[] = [];
  for (const move of moves) {
    const score = -search(play(position, move), depth - 1, -Infinity, -best + 1, 1);
    if (score > best) {
      best = score;
      picks = [move];
    } else if (score === best) picks.push(move);
  }
  return picks[Math.floor(Math.random() * picks.length)] ?? null;
}
