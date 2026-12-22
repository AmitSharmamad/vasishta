"use client";

// Sudoku, as a desktop app: the grid fills the window, the controls and a
// number pad sit beside it (under it when the window is narrow). Pick a cell,
// then a digit, by click or by keys: arrows move, 1 to 9 write, Backspace
// erases, N switches to notes. Digits that clash with a peer show in red. The
// puzzles are made in puzzle.ts.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { boxOf, clashes, colOf, make, rowOf, type Grid, type Level } from "./puzzle";

const LEVELS: Record<Level, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

type Game = { level: Level; givens: Grid; solution: Grid };
/** What the player has written: digits, and notes as bits 1 to 9. */
type Marks = { digits: Grid; notes: number[] };

const blank = (): Marks => ({ digits: Array(81).fill(0), notes: Array(81).fill(0) });
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export function SudokuApp() {
  const [game, setGame] = useState<Game | null>(null);
  const [marks, setMarks] = useState<Marks>(blank);
  const [past, setPast] = useState<Marks[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [noting, setNoting] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  const begin = useCallback((level: Level) => {
    setGame({ level, ...make(level) });
    setMarks(blank());
    setPast([]);
    setPicked(null);
    setSeconds(0);
  }, []);

  // The first puzzle is made on the client: a random one would differ between server and browser.
  useEffect(() => {
    const timer = setTimeout(() => begin("easy"));
    return () => clearTimeout(timer);
  }, [begin]);

  const grid = useMemo(() => (game ? game.givens.map((given, cell) => given || marks.digits[cell]) : Array(81).fill(0)), [game, marks]);
  const clashing = useMemo(() => clashes(grid), [grid]);
  const solved = Boolean(game) && grid.every((digit, cell) => digit === game?.solution[cell]);

  useEffect(() => {
    if (!game || solved) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [game, solved]);

  const change = (next: Marks) => {
    setPast((all) => [...all.slice(-200), marks]);
    setMarks(next);
  };

  const write = (digit: number) => {
    if (picked === null || !game || game.givens[picked] || solved) return;
    const digits = marks.digits.slice();
    const notes = marks.notes.slice();
    if (digit === 0) {
      if (!digits[picked] && !notes[picked]) return;
      digits[picked] = 0;
      notes[picked] = 0;
    } else if (noting && !digits[picked]) {
      notes[picked] ^= 1 << digit;
    } else {
      digits[picked] = digits[picked] === digit ? 0 : digit;
      notes[picked] = 0;
      // A digit written clears it from its peers' notes.
      if (digits[picked]) grid.forEach((_, cell) => {
        if (rowOf(cell) === rowOf(picked) || colOf(cell) === colOf(picked) || boxOf(cell) === boxOf(picked)) notes[cell] &= ~(1 << digit);
      });
    }
    change({ digits, notes });
  };

  const undo = () => {
    const last = past[past.length - 1];
    if (!last) return;
    setPast((all) => all.slice(0, -1));
    setMarks(last);
  };

  // A hint writes the right digit in the picked cell, or else in the first one still empty or wrong.
  const hint = () => {
    if (!game || solved) return;
    const cell = picked !== null && !game.givens[picked] && grid[picked] !== game.solution[picked] ? picked : grid.findIndex((d, c) => d !== game.solution[c]);
    if (cell < 0) return;
    const digits = marks.digits.slice();
    const notes = marks.notes.slice();
    digits[cell] = game.solution[cell];
    notes[cell] = 0;
    change({ digits, notes });
    setPicked(cell);
  };

  const onKey = (event: React.KeyboardEvent) => {
    // A key in the New puzzle menu, which React bubbles here though it is drawn elsewhere.
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const move: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (move[event.key]) {
      const [rows, cols] = move[event.key];
      const at = picked ?? 40;
      setPicked(((rowOf(at) + rows + 9) % 9) * 9 + ((colOf(at) + cols + 9) % 9));
    } else if (event.key >= "1" && event.key <= "9") write(Number(event.key));
    else if (event.key === "Backspace" || event.key === "Delete" || event.key === "0") write(0);
    else if (event.key.toLowerCase() === "n") setNoting((n) => !n);
    else return;
    event.preventDefault();
  };

  const placed = (digit: number) => grid.filter((d, cell) => d === digit && !clashing.has(cell)).length;
  const focusDigit = picked !== null ? grid[picked] : 0;

  return (
    <div className="@container h-full w-full">
      <div
        ref={box}
        tabIndex={0}
        onKeyDown={onKey}
        className="flex h-full w-full flex-col gap-4 overflow-hidden bg-canvas p-4 outline-none @2xl:flex-row"
        aria-label="Sudoku"
        role="application"
      >
        <div className="relative min-h-0 min-w-0 flex-1" style={{ containerType: "size" }}>
          <div className="absolute inset-0 flex items-center justify-center">
            <div
              role="grid"
              aria-label="Sudoku grid"
              className="relative grid grid-cols-3 grid-rows-3 gap-1 overflow-hidden rounded-md border-2 border-dim bg-dim"
              style={{ width: "min(100cqw, 100cqh)", aspectRatio: "1" }}
            >
              {DIGITS.map((b) => (
                <div key={b} className="grid grid-cols-3 grid-rows-3 gap-px bg-line/40">
                  {DIGITS.map((i) => {
                    const cell = (Math.floor((b - 1) / 3) * 3 + Math.floor((i - 1) / 3)) * 9 + ((b - 1) % 3) * 3 + ((i - 1) % 3);
                    const digit = grid[cell];
                    const given = Boolean(game?.givens[cell]);
                    const near = picked !== null && (rowOf(cell) === rowOf(picked) || colOf(cell) === colOf(picked) || boxOf(cell) === boxOf(picked));
                    const same = focusDigit > 0 && digit === focusDigit;
                    return (
                      <div
                        key={cell}
                        role="gridcell"
                        aria-label={`Row ${rowOf(cell) + 1}, column ${colOf(cell) + 1}, ${digit || "empty"}${given ? ", given" : ""}`}
                        aria-selected={picked === cell}
                        onClick={() => {
                          setPicked(cell);
                          box.current?.focus({ preventScroll: true });
                        }}
                        className={cn(
                          "relative flex cursor-pointer items-center justify-center bg-card select-none",
                          near && "bg-wash",
                          same && "bg-info/20",
                          picked === cell && "bg-info/35",
                        )}
                        style={{ containerType: "inline-size" }}
                      >
                        {digit ? (
                          <span
                            className={cn("leading-none tabular-nums", given ? "font-semibold text-ink" : "text-info", clashing.has(cell) && "text-danger")}
                            style={{ fontSize: "62cqw" }}
                          >
                            {digit}
                          </span>
                        ) : (
                          marks.notes[cell] > 0 && (
                            <span className="grid h-full w-full grid-cols-3 grid-rows-3 p-[6%] text-dim" style={{ fontSize: "24cqw" }}>
                              {DIGITS.map((d) => (
                                <span key={d} className={cn("flex items-center justify-center leading-none", focusDigit === d && "font-semibold text-info")}>
                                  {marks.notes[cell] & (1 << d) ? d : ""}
                                </span>
                              ))}
                            </span>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
              {solved && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-canvas/80 rise">
                  <p className="text-xl font-semibold text-success">Solved in {clock(seconds)}</p>
                  <Button size="sm" onClick={() => game && begin(game.level)}>
                    New puzzle
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>

        <aside className="flex shrink-0 flex-col gap-4 @2xl:w-64 @2xl:justify-center">
          <div className="flex items-center justify-between">
            <span className="text-ui text-dim">{game ? LEVELS[game.level] : "Making a puzzle…"}</span>
            <span className="text-read font-medium text-ink tabular-nums" aria-label="Time">
              {clock(seconds)}
            </span>
          </div>

          <div className="grid grid-cols-9 gap-2 @2xl:grid-cols-3">
            {DIGITS.map((digit) => {
              const done = placed(digit) >= 9;
              return (
                <Button
                  key={digit}
                  variant="secondary"
                  className="h-11 flex-col gap-0 px-0 @2xl:h-14"
                  disabled={done || solved}
                  aria-label={noting ? `Note ${digit}` : `Write ${digit}`}
                  onClick={() => write(digit)}
                >
                  <span className="text-lg leading-none font-semibold">{digit}</span>
                  <span className="text-xs leading-none text-dim tabular-nums">{9 - placed(digit)}</span>
                </Button>
              );
            })}
          </div>

          <div className="grid grid-cols-4 gap-2 @2xl:grid-cols-2">
            <Button variant={noting ? "default" : "outline"} size="sm" aria-pressed={noting} onClick={() => setNoting((n) => !n)}>
              Notes {noting ? "on" : "off"}
            </Button>
            <Button variant="outline" size="sm" onClick={() => write(0)} disabled={picked === null || Boolean(game?.givens[picked])}>
              Erase
            </Button>
            <Button variant="outline" size="sm" onClick={undo} disabled={!past.length}>
              Undo
            </Button>
            <Button variant="outline" size="sm" onClick={hint} disabled={!game || solved}>
              Hint
            </Button>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm">New puzzle</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuRadioGroup value={game?.level ?? "easy"} onValueChange={(value) => begin(value as Level)}>
                {(Object.keys(LEVELS) as Level[]).map((level) => (
                  <DropdownMenuRadioItem key={level} value={level}>
                    {LEVELS[level]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </aside>
      </div>
    </div>
  );
}
