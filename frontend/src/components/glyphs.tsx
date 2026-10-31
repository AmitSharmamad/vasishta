// The architecture's own glyphs — the nouns Lucide has no word for: the rings,
// the kernel, a syscall, a protocol, the far side, a call, a turn, a pointer,
// the finite action space, a door and a grant. Drawn on Lucide's 24-unit grid
// with its round caps and built by its own factory, so each takes the same
// size/stroke/className props and sits beside a Lucide glyph without a seam.
// Reach them through the register (lib/icons.tsx), never from here.
import { createLucideIcon } from "lucide-react";

export const Rings = createLucideIcon("rings", [
  ["circle", { cx: "12", cy: "12", r: "10", key: "outer" }],
  ["circle", { cx: "12", cy: "12", r: "6.5", key: "middle" }],
  ["circle", { cx: "12", cy: "12", r: "3", key: "inner" }],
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
