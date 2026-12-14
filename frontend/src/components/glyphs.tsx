// The architecture's own glyphs — the nouns Lucide has no word for: the rings,
// the kernel, a syscall, a protocol, the far side, a call, a turn, a pointer,
// the finite action space, a door and a grant. Drawn on Lucide's 24-unit grid
// with its round caps and built by its own factory, so each takes the same
// size/stroke/className props and sits beside a Lucide glyph without a seam.
// Reach them through the register (lib/icons.tsx), never from here.
//
// And a family's verbs: a Lucide base with a mark in its bottom-right corner,
// cut out of the base so the two never touch (package + plus is install,
// bookmark + x is forget). The cut is a mask, so each glyph keeps its own id.
"use client";

import { AlarmClock, Bookmark, createLucideIcon, Database, MessageSquare, Package, type LucideIcon, type LucideProps } from "lucide-react";
import { forwardRef, useId, type ReactNode } from "react";

// The Vasishta mark as a line: two rings and the core, each centre stepped toward the
// bottom-right corner as the rings wallpaper draws them.
export const Rings = createLucideIcon("rings", [
  ["circle", { cx: "11.25", cy: "11.25", r: "9.5", key: "outer" }],
  ["circle", { cx: "12.68", cy: "12.68", r: "5", key: "middle" }],
  ["circle", { cx: "13.64", cy: "13.64", r: "2", fill: "currentColor", stroke: "none", key: "core" }],
]);

export const ContextWindow = createLucideIcon("context-window", [
  ["path", { d: "M8 4H5v16h3M16 4h3v16h-3", key: "frame" }],
  ["path", { d: "M9 9h6M9 12h6M9 15h3", key: "lines" }],
]);

export const Kernel = createLucideIcon("kernel", [
  ["circle", { cx: "12", cy: "12", r: "9", key: "ring" }],
  ["circle", { cx: "12", cy: "12", r: "3", key: "core" }],
  ["path", { d: "M12 3v3M12 18v3M3 12h3M18 12h3", key: "ticks" }],
]);

export const Syscall = createLucideIcon("syscall", [
  ["circle", { cx: "15", cy: "12", r: "7", key: "ring" }],
  ["path", { d: "M2 12h10", key: "line" }],
  ["path", { d: "m9 9 3 3-3 3", key: "head" }],
]);

export const Protocol = createLucideIcon("protocol", [
  ["rect", { x: "4", y: "8", width: "16", height: "12", rx: "2", key: "body" }],
  ["path", { d: "M8 4v4M12 4v4M16 4v4M9 14h6", key: "pins" }],
]);

export const Upstream = createLucideIcon("upstream", [
  ["rect", { x: "3", y: "5", width: "18", height: "14", rx: "2", strokeDasharray: "3 3", key: "box" }],
  ["path", { d: "M7 10h6M7 14h9", key: "lines" }],
]);

export const Call = createLucideIcon("call", [
  ["circle", { cx: "5", cy: "12", r: "2", key: "packet" }],
  ["path", { d: "M9 12h11", key: "line" }],
  ["path", { d: "m16 8 4 4-4 4", key: "head" }],
]);

export const Turn = createLucideIcon("turn", [
  ["path", { d: "M21 12a9 9 0 1 1-2.6-6.4", key: "arc" }],
  ["path", { d: "M21 3v5h-5", key: "head" }],
  ["circle", { cx: "12", cy: "12", r: "2", key: "core" }],
]);

export const Pointer = createLucideIcon("pointer", [
  ["rect", { x: "2", y: "7", width: "20", height: "10", rx: "5", key: "chip" }],
  ["circle", { cx: "7", cy: "12", r: "1.5", key: "dot" }],
  ["path", { d: "M11 12h7", key: "line" }],
]);

export const ActionSpace = createLucideIcon("action-space", [
  ["rect", { x: "3", y: "3", width: "18", height: "18", rx: "2", key: "frame" }],
  ["path", { d: "M8 8h.01M12 8h.01M16 8h.01M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01", key: "moves" }],
]);

export const Door = createLucideIcon("door", [
  ["path", { d: "M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17", key: "frame" }],
  ["path", { d: "M3 21h18", key: "sill" }],
  ["path", { d: "M14 12h.01", key: "handle" }],
]);

export const Grant = createLucideIcon("grant", [
  ["path", { d: "M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17", key: "frame" }],
  ["path", { d: "M3 21h18", key: "sill" }],
  ["path", { d: "m9 12 2 2 4-4", key: "check" }],
]);

export const Grpc = createLucideIcon("grpc", [
  ["path", { d: "M3 8h15", key: "ask" }],
  ["path", { d: "m15 5 3 3-3 3", key: "ask-head" }],
  ["path", { d: "M21 16h.01M17 16h.01M13 16h.01M9 16h.01", key: "stream" }],
  ["path", { d: "m6 13-3 3 3 3", key: "stream-head" }],
]);

/** A base glyph with a mark cut into its bottom-right corner: the one way a family's verbs are drawn. */
function marked(name: string, Base: LucideIcon, mark: ReactNode): LucideIcon {
  const Frame = createLucideIcon(name, []);
  const Marked = forwardRef<SVGSVGElement, LucideProps>(function Marked(props, ref) {
    const cut = useId();
    return (
      <Frame aria-hidden {...props} ref={ref}>
        <mask id={cut}>
          <rect width="24" height="24" fill="#fff" stroke="none" />
          <circle cx="18" cy="18" r="6.5" fill="#000" stroke="none" />
        </mask>
        <g mask={`url(#${cut})`}>
          <Base width={24} height={24} strokeWidth={props.strokeWidth} />
        </g>
        {mark}
      </Frame>
    );
  });
  Marked.displayName = name;
  return Marked as LucideIcon;
}

const PLUS = <path d="M18 14.75v6.5M14.75 18h6.5" />;
const MINUS = <path d="M14.75 18h6.5" />;
const CROSS = <path d="m15.5 15.5 5 5M20.5 15.5l-5 5" />;
const SEARCH = <path d="M19.3 19.3l2.2 2.2M20 17.4a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0z" />;
const PENCIL = <path d="M20.2 14.8a1.4 1.4 0 0 1 2 2l-4.9 4.9-2.6.7.7-2.6z" />;
const REFRESH = <path d="M21.3 16.2a3.6 3.6 0 1 0 .3 2.9M21.6 13.6v2.8h-2.8" />;
const LIST = <path d="M14.75 15.5h6.5M14.75 18h6.5M14.75 20.5h4" />;
const SEND = <path d="M14.5 18h7M18.5 15l3 3-3 3" />;
const STOP = <rect x="15" y="15" width="6" height="6" rx="1" />;

export const Install = marked("install", Package, PLUS);
export const Update = marked("update", Package, REFRESH);
export const Uninstall = marked("uninstall", Package, MINUS);
export const Remember = marked("remember", Bookmark, PLUS);
export const Recall = marked("recall", Bookmark, SEARCH);
export const Revise = marked("revise", Bookmark, PENCIL);
export const Forget = marked("forget", Bookmark, CROSS);
export const TimerAdd = marked("timer-add", AlarmClock, PLUS);
export const Timers = marked("timers", AlarmClock, LIST);
export const TimerOff = marked("timer-off", AlarmClock, CROSS);
export const ChatNew = marked("chat-new", MessageSquare, PLUS);
export const ChatTell = marked("chat-tell", MessageSquare, SEND);
export const ChatStop = marked("chat-stop", MessageSquare, STOP);

// The databases: one base, the cylinder, and in its corner what each holds.
const TABLE = <path d="M14.75 15.5h6.5v5h-6.5zM14.75 18h6.5M18 15.5v5" />;
const PAGE = <path d="M15.5 14.75h3.25l2.5 2.5v4h-5.75zM18.75 14.75v2.5h2.5" />;
const BRACES = <path d="M16.25 14.75c-.75 0-1.25.5-1.25 1.25v.75c0 .75-.5 1.25-1.25 1.25.75 0 1.25.5 1.25 1.25v.75c0 .75.5 1.25 1.25 1.25M19.75 14.75c.75 0 1.25.5 1.25 1.25v.75c0 .75.5 1.25 1.25 1.25-.75 0-1.25.5-1.25 1.25v.75c0 .75-.5 1.25-1.25 1.25" />;

export const Postgres = marked("postgres", Database, TABLE);
export const Sqlite = marked("sqlite", Database, PAGE);
export const Mongodb = marked("mongodb", Database, BRACES);
