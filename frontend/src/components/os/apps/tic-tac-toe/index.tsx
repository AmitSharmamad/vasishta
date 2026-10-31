"use client";

// Tic Tac Toe, as a desktop app: the board fills the window, the score sits
// above it and the game's controls below. Play the computer (you are X and
// go first, then turns alternate who starts) or a friend on the same board.
// The rules and the computer's play are rules.ts.
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { choose, empty, full, other, winner, type Board, type Level, type Mark } from "./rules";

type Mode = Level | "friend";
const MODES: Record<Mode, string> = { easy: "Computer, easy", hard: "Computer, hard", friend: "Two players" };

/** X as two strokes and O as a ring, drawn in as they land (.draw dashes a path 40 long). */
function Drawn({ mark }: { mark: Mark }) {
  return (
    <svg viewBox="0 0 100 100" className="draw size-[62%] text-ink" fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round" aria-hidden>
      {mark === "X" ? (
        <>
          <path d="M20 20 L80 80" pathLength={40} />
          <path d="M80 20 L20 80" pathLength={40} />
        </>
      ) : (
        <circle cx="50" cy="50" r="32" pathLength={40} />
      )}
    </svg>
  );
}

type Tally = { X: number; O: number; draws: number };

/** The board with a mark placed, counting the round into the tally when that mark ends it. */
function placed(board: Board, cell: number, mark: Mark, setTally: (change: (t: Tally) => Tally) => void): Board {
  const next = board.slice();
  next[cell] = mark;
  const result = winner(next);
  if (result) setTally((t) => ({ ...t, [result.mark]: t[result.mark] + 1 }));
  else if (full(next)) setTally((t) => ({ ...t, draws: t.draws + 1 }));
  return next;
}

export function TicTacToeApp() {
  const [board, setBoard] = useState<Board>(empty);
  const [mode, setMode] = useState<Mode>("hard");
  const [opener, setOpener] = useState<Mark>("X");
  const [tally, setTally] = useState<Tally>({ X: 0, O: 0, draws: 0 });

  const won = useMemo(() => winner(board), [board]);
  const over = Boolean(won) || full(board);
  const turn: Mark = board.filter(Boolean).length % 2 === 0 ? opener : other(opener);
  const computer = mode !== "friend" && turn === "O" && !over;

  // The computer answers after a breath, so its mark is seen to land.
  useEffect(() => {
    if (!computer) return;
    const timer = setTimeout(() => setBoard(placed(board, choose(board, "O", mode), "O", setTally)), 420);
    return () => clearTimeout(timer);
  }, [computer, board, mode]);

  const place = (cell: number) => setBoard(placed(board, cell, turn, setTally));

  // A finished round hands the first move to the other side; a round broken off starts over as it was.
  const again = () => {
    setBoard(empty());
    if (over) setOpener((o) => other(o));
  };
  const reset = (next: Mode) => {
    setMode(next);
    setBoard(empty());
    setOpener("X");
    setTally({ X: 0, O: 0, draws: 0 });
  };

  const you = mode === "friend" ? "X" : "You";
  const them = mode === "friend" ? "O" : "Computer";
  const status = won
    ? mode === "friend"
      ? `${won.mark} wins.`
      : won.mark === "X"
        ? "You win."
        : "The computer wins."
    : over
      ? "A draw."
      : computer
        ? "The computer is thinking…"
        : mode === "friend"
          ? `${turn} to play.`
          : "Your turn.";

  return (
    <div className="@container flex h-full w-full flex-col items-center gap-4 overflow-hidden bg-canvas p-4">
      <div className="flex w-full max-w-md items-center justify-between gap-4 text-ui">
        {[
          [you, tally.X, turn === "X" && !over],
          ["Draws", tally.draws, false],
          [them, tally.O, turn === "O" && !over],
        ].map(([label, count, live]) => (
          <div key={String(label)} className={cn("flex flex-1 flex-col items-center rounded-md px-3 py-1.5", live && "bg-wash")}>
            <span className="text-xs text-dim">{label}</span>
            <span className="text-lg font-semibold text-ink tabular-nums">{count}</span>
          </div>
        ))}
      </div>

      <div className="relative min-h-0 w-full flex-1" style={{ containerType: "size" }}>
        <div className="absolute inset-0 flex items-center justify-center">
          <div role="grid" aria-label="Tic Tac Toe board" className="grid grid-cols-3 grid-rows-3 gap-2" style={{ width: "min(100cqw, 100cqh)", aspectRatio: "1" }}>
            {board.map((mark, cell) => {
              const lit = won?.line.includes(cell);
              const playable = !mark && !over && !computer;
              return (
                <div
                  key={cell}
                  role="gridcell"
                  tabIndex={playable ? 0 : -1}
                  aria-label={`Row ${Math.floor(cell / 3) + 1}, column ${(cell % 3) + 1}${mark ? `, ${mark}` : ", empty"}`}
                  onClick={() => playable && place(cell)}
                  onKeyDown={(event) => {
                    if ((event.key === "Enter" || event.key === " ") && playable) {
                      event.preventDefault();
                      place(cell);
                    }
                  }}
                  className={cn(
                    "flex items-center justify-center rounded-lg border border-border bg-card shadow-card outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    playable && "cursor-pointer hover:bg-wash",
                    lit && "border-success/50 bg-success/15",
                    over && !lit && mark && "opacity-60",
                  )}
                >
                  {mark && <Drawn mark={mark} />}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex w-full max-w-md flex-col items-center gap-3">
        <p className={cn("text-read font-medium", won ? "text-success" : "text-ink")} aria-live="polite">
          {status}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                {MODES[mode]}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center">
              <DropdownMenuRadioGroup value={mode} onValueChange={(value) => reset(value as Mode)}>
                {(Object.keys(MODES) as Mode[]).map((key) => (
                  <DropdownMenuRadioItem key={key} value={key}>
                    {MODES[key]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" size="sm" onClick={() => reset(mode)} disabled={!tally.X && !tally.O && !tally.draws}>
            Reset score
          </Button>
          <Button size="sm" onClick={again} disabled={!over && !board.some(Boolean)}>
            {over ? "Play again" : "Restart"}
          </Button>
        </div>
      </div>
    </div>
  );
}
