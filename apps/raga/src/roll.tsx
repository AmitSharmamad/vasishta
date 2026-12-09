"use client";

// The song drawn: time from left to right, each note a bar at its pitch in its
// instrument's colour, the drums in rows of their own at the foot. It shows as many
// whole bars as fit and turns the page as the song goes on. One canvas, since a song
// can hold thousands of notes; a click on it goes to that moment.
import { useEffect, useRef, type MouseEvent, type RefObject } from "react";
import type { Song } from "./midi";
import type { Player } from "./sound";

/** The colours instruments take in turn (look.ts). */
export const COLOURS = 8;
/** The narrowest a bar is drawn, in pixels: a note a sixteenth long still shows. */
const BAR_PX = 88;
const TOP_PX = 28;
const DRUM_PX = 12;
const GAP_PX = 8;
/** The fewest pitches the height is shared between, so a tune of three notes is not three slabs. */
const PITCHES = 24;

/** The bar a moment is in, counted from nought. */
export const barAt = (song: Song, at: number) => Math.max(0, song.bars.findLastIndex((start) => start <= at + 1e-6));

/** The stretch of the song on the page that holds a moment: its first bar, the one after its last, and their seconds. */
function pageAt(song: Song, at: number, width: number) {
  const fit = Math.max(1, Math.min(song.bars.length, Math.floor(width / BAR_PX)));
  const first = Math.floor(barAt(song, at) / fit) * fit;
  const last = Math.min(song.bars.length, first + fit);
  return { first, last, from: song.bars[first]!, to: song.bars[last] ?? song.length };
}

function paint(canvas: HTMLCanvasElement, song: Song, muted: Set<number>, at: number): void {
  const { clientWidth: width, clientHeight: height } = canvas;
  const context = canvas.getContext("2d");
  if (!context || !width || !height) return;
  canvas.width = width * devicePixelRatio;
  canvas.height = height * devicePixelRatio;
  context.scale(devicePixelRatio, devicePixelRatio);
  const style = getComputedStyle(canvas);
  const colour = (name: string) => style.getPropertyValue(name);
  const { first, last, from, to } = pageAt(song, at, width);
  const x = (second: number) => ((second - from) / (to - from)) * width;

  const drums = [...new Set(song.tracks.filter((one) => one.drums).flatMap((one) => one.notes.map((note) => note.pitch)))].sort((a, b) => b - a);
  const foot = height - drums.length * DRUM_PX - (drums.length ? 2 * GAP_PX : 0);
  const pitches = song.tracks.filter((one) => !one.drums).flatMap((one) => one.notes.map((note) => note.pitch));
  const low = pitches.reduce((least, pitch) => Math.min(least, pitch), 127);
  const high = pitches.reduce((most, pitch) => Math.max(most, pitch), 0);
  const rows = Math.max(PITCHES, high - low + 3);
  const top = (high + low + rows) / 2;
  const row = (foot - TOP_PX) / rows;

  context.font = `12px ${style.fontFamily}`;
  for (let bar = first; bar < last; bar += 1) {
    const left = Math.round(x(song.bars[bar]!));
    context.fillStyle = colour("--border");
    context.fillRect(left, 0, 1, height);
    context.fillStyle = colour("--muted-foreground");
    context.fillText(String(bar + 1), left + 8, 18);
  }
  song.tracks.forEach((track, i) => {
    context.fillStyle = colour(`--t${i % COLOURS}`);
    context.globalAlpha = muted.has(i) ? 0.2 : 1;
    for (const note of track.notes) {
      if (note.at >= to || note.at + note.length < from) continue;
      const y = track.drums ? foot + GAP_PX + drums.indexOf(note.pitch) * DRUM_PX : TOP_PX + (top - note.pitch) * row;
      const long = track.drums ? 4 : Math.max(3, x(note.at + note.length) - x(note.at) - 1);
      context.beginPath();
      context.roundRect(x(note.at) + 1, y, long, Math.max(2, (track.drums ? DRUM_PX : row) - 2), 2);
      context.fill();
    }
  });
}

export function Roll({ song, muted, player, playing, at, go }: { song: Song; muted: Set<number>; player: RefObject<Player | null>; playing: boolean; at: number; go: (at: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const line = useRef<HTMLDivElement>(null);

  // Drawn again when the page turns, its size or the mode changes, or an instrument is muted;
  // between those only the line moves.
  useEffect(() => {
    const on = canvas.current!;
    let drawn = -1;
    let frame = 0;
    const move = () => {
      const now = playing ? (player.current?.at ?? at) : at;
      const page = pageAt(song, now, on.clientWidth);
      if (page.first !== drawn) {
        drawn = page.first;
        paint(on, song, muted, now);
      }
      line.current!.style.transform = `translateX(${((now - page.from) / (page.to - page.from)) * on.clientWidth}px)`;
      if (playing) frame = requestAnimationFrame(move);
    };
    const again = () => {
      cancelAnimationFrame(frame);
      drawn = -1;
      move();
    };
    const size = new ResizeObserver(again);
    size.observe(on);
    const mode = new MutationObserver(again);
    mode.observe(document.documentElement, { attributeFilter: ["data-mode"] });
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      mode.disconnect();
    };
  }, [song, muted, player, playing, at]);

  const click = (event: MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const page = pageAt(song, player.current?.at ?? at, box.width);
    go(page.from + ((event.clientX - box.left) / box.width) * (page.to - page.from));
  };
  return (
    <div className="rg-roll" aria-label="The notes: click a moment to go there" onClick={click}>
      <canvas ref={canvas} aria-hidden />
      <div ref={line} className="rg-line" aria-hidden />
    </div>
  );
}
