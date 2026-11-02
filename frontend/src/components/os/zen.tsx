"use client";

// Zen's ground: a raked sand garden drawn on a canvas behind the windows.
// Straight grooves run across the sand, stones sit in it with rings raked
// around them, and the pointer is the rake: the grooves part around it as it
// passes and settle back slowly, as sand does. A cloud's shadow drifts over the
// garden (os.css). Under reduced motion the garden is drawn once and holds
// still; it draws nothing while the page is in the background.
import { useEffect, useRef } from "react";
import { stillness } from "@/lib/appearance";

/** The grooves' spacing and the step along each one, px. */
const GAP = 12;
const STEP = 8;
/** The rake's reach (a Gaussian's width) and how far it parts the grooves, px. */
const REACH = 72;
const PART = 18;
/** Stones as fractions of the garden, with their radius in px and how many rings are raked around them. */
const STONES = [
  { x: 0.8, y: 0.3, r: 30, rings: 4 },
  { x: 0.87, y: 0.39, r: 16, rings: 0 },
  { x: 0.27, y: 0.76, r: 38, rings: 4 },
  { x: 0.6, y: 0.86, r: 14, rings: 3 },
];

// Light enough that text over the sand keeps 4.5:1 with the dim ink on the darkest groove.
const GROOVE = "rgb(112 94 64 / 0.22)";
const RIDGE = "rgb(255 252 244 / 0.7)";

export function ZenGarden() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    let w = 0;
    let h = 0;
    let rows = 0;
    let cols = 0;
    /** Each groove point's offset, now and where it is going. */
    let offset = new Float32Array(0);
    let px = -9999;
    let py = -9999;
    let rx = px;
    let ry = py;
    let frame = 0;
    let dirty = true;

    const size = () => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      w = el.clientWidth;
      h = el.clientHeight;
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      rows = Math.ceil(h / GAP) + 1;
      cols = Math.ceil(w / STEP) + 2;
      offset = new Float32Array(rows * cols);
      dirty = true;
    };
    const stones = () => STONES.map((s) => ({ ...s, cx: s.x * w, cy: s.y * h, clear: s.r + 8 + s.rings * GAP }));

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const placed = stones();
      ctx.lineWidth = 1.25;
      ctx.lineCap = "round";
      for (let r = 0; r < rows; r++) {
        const base = r * GAP + GAP / 2;
        // Two passes per groove: the shadow in it, then the lit ridge a pixel under.
        for (const [ink, dy] of [
          [GROOVE, 0],
          [RIDGE, 1.25],
        ] as const) {
          ctx.strokeStyle = ink;
          ctx.beginPath();
          let pen = false;
          for (let c = 0; c < cols; c++) {
            const x = c * STEP - STEP;
            const y = base + offset[r * cols + c] + dy;
            // The groove stops where a stone's rings begin.
            const inside = placed.some((s) => (x - s.cx) ** 2 + (y - s.cy) ** 2 < s.clear * s.clear);
            if (inside) {
              pen = false;
              continue;
            }
            if (pen) ctx.lineTo(x, y);
            else ctx.moveTo(x, y);
            pen = true;
          }
          ctx.stroke();
        }
      }
      for (const s of placed) {
        // The rings raked around the stone.
        for (let i = 1; i <= s.rings; i++) {
          const radius = s.r + 6 + i * GAP - GAP / 2;
          ctx.strokeStyle = GROOVE;
          ctx.beginPath();
          ctx.arc(s.cx, s.cy, radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = RIDGE;
          ctx.beginPath();
          ctx.arc(s.cx, s.cy + 1.25, radius, 0, Math.PI * 2);
          ctx.stroke();
        }
        // The stone: a soft shadow on the sand, then the stone lit from the top left.
        const shadow = ctx.createRadialGradient(s.cx + s.r * 0.25, s.cy + s.r * 0.35, s.r * 0.4, s.cx + s.r * 0.25, s.cy + s.r * 0.35, s.r * 1.4);
        shadow.addColorStop(0, "rgb(80 64 40 / 0.35)");
        shadow.addColorStop(1, "rgb(80 64 40 / 0)");
        ctx.fillStyle = shadow;
        ctx.beginPath();
        ctx.ellipse(s.cx + s.r * 0.25, s.cy + s.r * 0.35, s.r * 1.4, s.r * 1.1, 0, 0, Math.PI * 2);
        ctx.fill();
        const body = ctx.createRadialGradient(s.cx - s.r * 0.35, s.cy - s.r * 0.4, s.r * 0.1, s.cx, s.cy, s.r);
        body.addColorStop(0, "#9b978e");
        body.addColorStop(0.55, "#6f6b63");
        body.addColorStop(1, "#4a4741");
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.ellipse(s.cx, s.cy, s.r, s.r * 0.86, -0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    // The rake: each point eases toward being pushed away from the pointer, quickly as it
    // passes and slowly back, so a trail stays in the sand for a moment.
    const rake = () => {
      rx += (px - rx) * 0.25;
      ry += (py - ry) * 0.25;
      let moved = 0;
      for (let r = 0; r < rows; r++) {
        const base = r * GAP + GAP / 2;
        const dy = base - ry;
        if (Math.abs(dy) > REACH * 3) {
          // Far rows only settle.
          for (let c = 0; c < cols; c++) {
            const i = r * cols + c;
            if (offset[i] !== 0) {
              const next = Math.abs(offset[i]) < 0.05 ? 0 : offset[i] * 0.97;
              moved = Math.max(moved, Math.abs(next - offset[i]));
              offset[i] = next;
            }
          }
          continue;
        }
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          const dx = c * STEP - STEP - rx;
          const pull = Math.exp(-(dx * dx + dy * dy) / (REACH * REACH));
          const target = (dy >= 0 ? 1 : -1) * PART * pull;
          const now = offset[i];
          const next = Math.abs(target) > Math.abs(now) ? now + (target - now) * 0.2 : now + (target - now) * 0.03;
          moved = Math.max(moved, Math.abs(next - now));
          offset[i] = Math.abs(next) < 0.05 && target === 0 ? 0 : next;
        }
      }
      return moved > 0.02;
    };

    const tick = () => {
      frame = requestAnimationFrame(tick);
      if (document.visibilityState !== "visible") return;
      if (!stillness() && rake()) dirty = true;
      if (dirty) {
        draw();
        dirty = false;
      }
    };
    const onMove = (event: PointerEvent) => {
      const box = el.getBoundingClientRect();
      px = event.clientX - box.left;
      py = event.clientY - box.top;
    };
    const onLeave = () => {
      px = -9999;
      py = -9999;
    };

    size();
    const observer = new ResizeObserver(size);
    observer.observe(el);
    addEventListener("pointermove", onMove);
    document.documentElement.addEventListener("pointerleave", onLeave);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);
  return (
    <div data-zen-garden aria-hidden>
      <canvas ref={canvas} />
      <span data-zen-cloud />
    </div>
  );
}
