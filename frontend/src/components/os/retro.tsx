"use client";

// Retro's easter eggs, on the retro desktop only (desktop.tsx mounts this
// when the look is Retro). All harmless, none in the way: the Konami code
// (↑↑↓↓←→←→BA, never while typing) bursts a "1UP" of pixel confetti and a
// short CHEAT MODE banner; five quick clicks on the mark blink INSERT COIN by
// it; now and then a pixel invader marches along the foot of the top bar,
// and catching it adds 100 to a HI-SCORE kept in this browser. Under reduced
// motion (the system or Appearance › Reduce) nothing marches or bursts, and
// the words appear and go at once. Drawn by the Retro block in os.css.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { stillness } from "@/lib/appearance";
import { Button } from "@/components/ui/button";

const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
const SCORE_KEY = "vasishta:retro-hiscore";
/** The mark's quick clicks: this many, each within this long of the last. */
const TAPS = 5;
const TAP_MS = 450;
/** The first invader comes soon, then about once a minute. */
const FIRST_MS = 20_000;
const EVERY_MS = 60_000;
const MARK = '[data-os-bar] > button[aria-label^="Overview"]';

function readScore(): number {
  if (typeof window === "undefined") return 0;
  try {
    return Number(localStorage.getItem(SCORE_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveScore(score: number): void {
  try {
    localStorage.setItem(SCORE_KEY, String(score));
  } catch {
    /* storage disabled: the score lives for this visit */
  }
}

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select, [contenteditable]") !== null);

/** The classic invader, 11 by 8 pixels. */
const INVADER = ["00100000100", "00010001000", "00111111100", "01101110110", "11111111111", "10111111101", "10100000101", "00011011000"];

function Invader() {
  return (
    <svg viewBox="0 0 11 8" width="22" height="16" aria-hidden shapeRendering="crispEdges" fill="currentColor">
      {INVADER.flatMap((row, y) => [...row].map((on, x) => (on === "1" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" /> : null)))}
    </svg>
  );
}

const BITS = ["#36f0ff", "#ff4fd8", "#ffcf5a", "#3cf59a"];

export function RetroEggs() {
  // Mounted only once the retro look is on in the browser, so the kept score reads at once.
  const [score, setScore] = useState(readScore);
  const [cheat, setCheat] = useState(0); // a fresh number per burst, so a second code replays it
  const [coin, setCoin] = useState<{ x: number; y: number } | null>(null);
  const [invader, setInvader] = useState(0);
  const [pluses, setPluses] = useState<{ id: number; x: number; y: number }[]>([]);
  const taps = useRef<number[]>([]);

  // The Konami code, anywhere but a field.
  useEffect(() => {
    let at = 0;
    const onKey = (event: KeyboardEvent) => {
      if (typing(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      at = key === KONAMI[at] ? at + 1 : key === KONAMI[0] ? 1 : 0;
      if (at === KONAMI.length) {
        at = 0;
        setCheat(Date.now());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (!cheat) return;
    const timer = setTimeout(() => setCheat(0), stillness() ? 2000 : 3000);
    return () => clearTimeout(timer);
  }, [cheat]);

  // Five quick clicks on the mark.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const mark = (event.target as Element | null)?.closest(MARK);
      if (!mark) return;
      const now = Date.now();
      taps.current = [...taps.current.filter((t) => now - t < TAP_MS * TAPS), now];
      const quick = taps.current.slice(-TAPS);
      if (quick.length === TAPS && quick.every((t, i) => i === 0 || t - quick[i - 1]! < TAP_MS)) {
        taps.current = [];
        const box = mark.getBoundingClientRect();
        setCoin({ x: box.right + 8, y: box.top + box.height / 2 });
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  useEffect(() => {
    if (!coin) return;
    const timer = setTimeout(() => setCoin(null), 2000);
    return () => clearTimeout(timer);
  }, [coin]);

  // The invader: soon after the look is on, then about once a minute; never when still.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const next = (ms: number) => {
      timer = setTimeout(() => {
        if (!stillness() && document.visibilityState === "visible") setInvader(Date.now());
        next(EVERY_MS);
      }, ms);
    };
    next(FIRST_MS);
    return () => clearTimeout(timer);
  }, []);

  const catchIt = (x: number, y: number) => {
    setInvader(0);
    setScore((before) => {
      const after = before + 100;
      saveScore(after);
      return after;
    });
    const id = Date.now();
    setPluses((all) => [...all, { id, x, y }]);
    setTimeout(() => setPluses((all) => all.filter((p) => p.id !== id)), 1000);
  };

  const still = cheat ? stillness() : false;
  return (
    <>
      {score > 0 ? (
        <span data-retro-egg="score" aria-label={`High score ${score}`}>
          HI {String(score).padStart(6, "0")}
        </span>
      ) : null}
      {coin ? (
        <span data-retro-egg="coin" role="status" style={{ left: coin.x, top: coin.y, translate: "0 -50%" }}>
          INSERT COIN
        </span>
      ) : null}
      {cheat ? (
        <>
          <div key={cheat} data-retro-egg="banner" role="status" style={still ? { animation: "none" } : undefined}>
            <strong>1UP</strong>
            CHEAT MODE: INFINITE TOKENS
          </div>
          {still
            ? null
            : Array.from({ length: 36 }, (_, i) => {
                const turn = (i / 36) * Math.PI * 2;
                const reach = 120 + ((i * 37) % 140);
                const style = {
                  left: "50%",
                  top: "30%",
                  background: BITS[i % BITS.length],
                  "--bx": `${Math.round(Math.cos(turn) * reach)}px`,
                  "--by": `${Math.round(Math.sin(turn) * reach)}px`,
                  animationDelay: `${(i % 6) * 20}ms`,
                } as CSSProperties;
                return <span key={`${cheat}-${i}`} data-retro-egg="bit" aria-hidden style={style} />;
              })}
        </>
      ) : null}
      {invader ? (
        <Button
          key={invader}
          variant="ghost"
          size="icon"
          data-retro-invader
          aria-label="Catch the invader"
          onClick={(event) => catchIt(event.clientX || event.currentTarget.getBoundingClientRect().left, event.clientY || 32)}
          onAnimationEnd={() => setInvader(0)}
        >
          <Invader />
        </Button>
      ) : null}
      {pluses.map((p) => (
        <span key={p.id} data-retro-egg="plus" aria-hidden style={{ left: p.x, top: p.y }}>
          +100
        </span>
      ))}
    </>
  );
}
