// The rules of tic-tac-toe and the computer's play. Cells run 0 to 8, row by
// row. The computer searches every game to its end (minimax), so on Hard it
// never loses; on Easy it plays at random now and then, so it can be beaten.

export type Mark = "X" | "O";
export type Board = (Mark | null)[];
export type Level = "easy" | "hard";

export const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export const empty = (): Board => Array(9).fill(null);
export const other = (mark: Mark): Mark => (mark === "X" ? "O" : "X");

/** The line someone completed, with who; or null while no one has. */
export function winner(board: Board): { mark: Mark; line: number[] } | null {
  const line = LINES.find(([a, b, c]) => board[a] && board[a] === board[b] && board[a] === board[c]);
  return line ? { mark: board[line[0]]!, line } : null;
}

export const full = (board: Board) => board.every(Boolean);
const open = (board: Board) => board.flatMap((mark, cell) => (mark ? [] : [cell]));

/** How a position ends with best play, from the mover's side: 1 a win, 0 a draw, -1 a loss; sooner wins weigh more. */
function score(board: Board, mover: Mark, depth: number): number {
  const won = winner(board);
  if (won) return won.mark === mover ? 10 - depth : depth - 10;
  if (full(board)) return 0;
  let best = -Infinity;
  for (const cell of open(board)) {
    board[cell] = mover;
    best = Math.max(best, -score(board, other(mover), depth + 1));
    board[cell] = null;
  }
  return best;
}

/** The cell the computer takes; among equally good cells it picks at random, so games differ. */
export function choose(board: Board, mark: Mark, level: Level): number {
  const cells = open(board);
  if (level === "easy" && Math.random() < 0.4) return cells[Math.floor(Math.random() * cells.length)];
  let best = -Infinity;
  let picks: number[] = [];
  for (const cell of cells) {
    const next = board.slice();
    next[cell] = mark;
    const value = -score(next, other(mark), 1);
    if (value > best) {
      best = value;
      picks = [cell];
    } else if (value === best) picks.push(cell);
  }
  return picks[Math.floor(Math.random() * picks.length)];
}
