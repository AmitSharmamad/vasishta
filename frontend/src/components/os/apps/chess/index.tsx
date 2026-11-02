"use client";

// Chess, as a desktop app: the board on the left, filling what the window
// gives it, and beside it how the game stands, the moves so far and the
// game's controls. Play the computer (you have White) or a friend on the same
// board. The rules are rules.ts, the computer's play engine.ts; this file
// holds the game's history and draws it.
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
import { choose } from "./engine";
import { keyOf, kingOf, legal, nameOf, notation, play, standing, start, type Kind, type Move, type Piece, type Position } from "./rules";

type Mode = "computer" | "friend";
type Played = { position: Position; move: Move; words: string };

/** The board's woods and its marks: art, like the pieces, so they stay put in either mode. */
const LIGHT = "#ecd8b0";
const DARK = "#a9774c";
const PICKED = "rgba(246, 214, 92, 0.6)";
const LAST = "rgba(246, 214, 92, 0.35)";
const DANGER = "radial-gradient(circle, rgba(230, 60, 50, 0.9) 0%, rgba(230, 60, 50, 0.35) 55%, transparent 75%)";

/** The solid glyphs for every piece; the text-variation mark keeps a phone from drawing them as emoji. */
const GLYPH: Record<Kind, string> = { k: "♚︎", q: "♛︎", r: "♜︎", b: "♝︎", n: "♞︎", p: "♟︎" };
const NAME: Record<Kind, string> = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };

function Glyph({ piece, size, className }: { piece: Piece; size: string; className?: string }) {
  const white = piece.side === "w";
  return (
    <span
      aria-hidden
      className={cn("pointer-events-none leading-none select-none", className)}
      style={{
        fontSize: size,
        color: white ? "#fbf7ee" : "#1d1a17",
        textShadow: white ? "0 0 1px #1d1a17, 0 0 1px #1d1a17, 0 1px 1px rgba(0,0,0,0.5)" : "0 1px 0 rgba(255,255,255,0.25)",
      }}
    >
      {GLYPH[piece.kind]}
    </span>
  );
}

export function ChessApp() {
  const [played, setPlayed] = useState<Played[]>([]);
  const [mode, setMode] = useState<Mode>("computer");
  const [flipped, setFlipped] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [promoting, setPromoting] = useState<Move[] | null>(null);

  const position = useMemo(() => (played.length ? play(played[played.length - 1].position, played[played.length - 1].move) : start()), [played]);
  const seen = useMemo(() => [start(), ...played.map((p) => play(p.position, p.move))].map(keyOf), [played]);
  const moves = useMemo(() => legal(position), [position]);
  const stands = useMemo(() => standing(position, seen), [position, seen]);
  const thinking = mode === "computer" && position.turn === "b" && !stands.over;
  const last = played[played.length - 1]?.move;
  const checked = (stands.over ? stands.reason === "Checkmate" : stands.check) ? kingOf(position.board, position.turn) : null;

  const commit = (move: Move) => {
    setPlayed((all) => [...all, { position, move, words: notation(position, move) }]);
    setPicked(null);
    setPromoting(null);
  };

  // The computer answers after a breath, so its move is seen to arrive.
  useEffect(() => {
    if (!thinking) return;
    const timer = setTimeout(() => {
      const move = choose(position);
      if (move) setPlayed((all) => [...all, { position, move, words: notation(position, move) }]);
    }, 350);
    return () => clearTimeout(timer);
  }, [thinking, position]);

  const press = (square: number) => {
    if (stands.over || thinking || promoting) return;
    const piece = position.board[square];
    if (picked !== null) {
      const going = moves.filter((m) => m.from === picked && m.to === square);
      if (going.length > 1) return setPromoting(going);
      if (going.length === 1) return commit(going[0]);
    }
    setPicked(piece?.side === position.turn && moves.some((m) => m.from === square) ? square : null);
  };

  const fresh = () => {
    setPlayed([]);
    setPicked(null);
    setPromoting(null);
  };
  // Undo takes back your move and the computer's answer together, so it is your turn again.
  const undo = () => {
    setPicked(null);
    setPromoting(null);
    setPlayed((all) => all.slice(0, Math.max(0, all.length - (mode === "computer" && position.turn === "w" && all.length >= 2 ? 2 : 1))));
  };

  const targets = new Set(picked === null ? [] : moves.filter((m) => m.from === picked).map((m) => m.to));
  const order = Array.from({ length: 64 }, (_, i) => (flipped ? 63 - i : i));
  const turnWord = position.turn === "w" ? "White" : "Black";
  const status = stands.over
    ? stands.winner
      ? `${stands.reason}. ${stands.winner === "w" ? "White" : "Black"} wins.`
      : `${stands.reason}.`
    : thinking
      ? "The computer is thinking…"
      : `${mode === "computer" ? (position.turn === "w" ? "Your move" : "Black to move") : `${turnWord} to move`}${stands.check ? ", in check" : ""}.`;

  const rows: [number, Played, Played | undefined][] = [];
  for (let i = 0; i < played.length; i += 2) rows.push([i / 2 + 1, played[i], played[i + 1]]);

  return (
    // A container query reads an ancestor's width, never the element's own: the window is the
    // container, the row inside it switches. Stacked, the moves keep to half the height and
    // scroll, so the board never shrinks as the game goes on.
    <div className="@container h-full w-full overflow-hidden bg-canvas">
      <div className="flex h-full w-full flex-col @2xl:flex-row">
      <div className="relative min-h-0 min-w-0 flex-1 p-4" style={{ containerType: "size" }}>
        <div className="absolute inset-4 flex items-center justify-center">
          <div
            role="grid"
            aria-label="Chess board"
            className="relative grid grid-cols-8 grid-rows-8 overflow-hidden rounded-md shadow-raised"
            style={{ width: "min(100cqw - 2rem, 100cqh - 2rem)", aspectRatio: "1" }}
          >
            {order.map((square) => {
              const piece = position.board[square];
              const light = (Math.floor(square / 8) + (square % 8)) % 2 === 0;
              const fileEdge = flipped ? square % 8 === 7 : square % 8 === 0;
              const rankEdge = flipped ? Math.floor(square / 8) === 0 : Math.floor(square / 8) === 7;
              const target = targets.has(square);
              return (
                <div
                  key={square}
                  role="gridcell"
                  tabIndex={0}
                  aria-label={`${nameOf(square)}${piece ? `, ${piece.side === "w" ? "white" : "black"} ${NAME[piece.kind]}` : ""}`}
                  aria-selected={picked === square}
                  onClick={() => press(square)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    press(square);
                  }}
                  className="relative flex cursor-pointer items-center justify-center outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  style={{ background: light ? LIGHT : DARK, containerType: "inline-size" }}
                >
                  {(last?.from === square || last?.to === square) && <span className="absolute inset-0" style={{ background: LAST }} />}
                  {picked === square && <span className="absolute inset-0" style={{ background: PICKED }} />}
                  {checked === square && <span className="absolute inset-0" style={{ background: DANGER }} />}
                  {piece && <Glyph piece={piece} className="relative" size="78cqw" />}
                  {target && !piece && <span className="absolute size-[30%] rounded-full bg-black/25" />}
                  {target && piece && <span className="absolute inset-[4%] rounded-full border-black/30" style={{ borderWidth: "7cqw", borderStyle: "solid" }} />}
                  {fileEdge && (
                    <span className="absolute top-[3%] left-[5%] leading-none font-semibold" style={{ color: light ? DARK : LIGHT, fontSize: "16cqw" }}>
                      {8 - Math.floor(square / 8)}
                    </span>
                  )}
                  {rankEdge && (
                    <span className="absolute right-[5%] bottom-[2%] leading-none font-semibold" style={{ color: light ? DARK : LIGHT, fontSize: "16cqw" }}>
                      {"abcdefgh"[square % 8]}
                    </span>
                  )}
                </div>
              );
            })}
            {promoting && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                <div className="flex gap-2 rounded-lg bg-card p-3 shadow-raised" role="group" aria-label="Promote to">
                  {promoting.map((move) => (
                    <Button
                      key={move.promotion}
                      variant="secondary"
                      className="size-16 p-0"
                      aria-label={`Promote to ${NAME[move.promotion ?? "q"]}`}
                      onClick={() => commit(move)}
                    >
                      <Glyph piece={{ side: move.piece.side, kind: move.promotion ?? "q" }} size="3rem" />
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <aside className="flex max-h-1/2 min-h-0 shrink-0 flex-col gap-4 border-t border-border p-4 @2xl:max-h-none @2xl:w-72 @2xl:border-t-0 @2xl:border-l">
        <div className="flex flex-col gap-1">
          <p className={cn("text-read font-medium", !stands.over && stands.check ? "text-warning" : "text-ink")} aria-live="polite">
            {status}
          </p>
          <p className="text-xs text-dim">{played.length ? `Move ${Math.floor(played.length / 2) + 1}` : "A new game"}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                {mode === "computer" ? "Against the computer" : "Two players"}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuRadioGroup
                value={mode}
                onValueChange={(value) => {
                  setMode(value as Mode);
                  fresh();
                }}
              >
                <DropdownMenuRadioItem value="computer">Against the computer</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="friend">Two players</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" size="sm" onClick={() => setFlipped((f) => !f)}>
            Flip board
          </Button>
          <Button variant="outline" size="sm" onClick={undo} disabled={!played.length || thinking}>
            Undo
          </Button>
          <Button size="sm" onClick={fresh} disabled={!played.length}>
            New game
          </Button>
        </div>

        <ol className="min-h-0 flex-1 overflow-y-auto rounded-md bg-field p-2 font-mono text-ui" aria-label="Moves">
          {rows.length === 0 && <li className="px-2 py-1 font-sans text-dim">No moves yet.</li>}
          {rows.map(([number, white, black]) => (
            <li key={number} className="grid grid-cols-[2.5rem_1fr_1fr] rounded-sm px-2 py-1 odd:bg-wash/40">
              <span className="text-faint">{number}.</span>
              <span className="text-ink">{white.words}</span>
              <span className="text-ink">{black?.words ?? ""}</span>
            </li>
          ))}
        </ol>
      </aside>
      </div>
    </div>
  );
}
