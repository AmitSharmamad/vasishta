// A small pixel painter: hard-edged shapes filled a row at a time (never
// smoothed), a turn about a pivot so one drawing gives every lean and tumble,
// and a black outline traced round whatever was painted. The art in
// sprites.ts is all made with it, at the size it shows on screen.

export type Pt = [number, number];

/** A colour lightened (k > 1) or darkened (k < 1). */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const part = (v: number) => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, "0");
  return `#${part(n >> 16)}${part((n >> 8) & 255)}${part(n & 255)}`;
}

export class Paint {
  readonly canvas: HTMLCanvasElement;
  readonly g: CanvasRenderingContext2D;
  private cos = 1;
  private sin = 0;
  private px = 0;
  private py = 0;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = w;
    this.canvas.height = h;
    this.g = this.canvas.getContext("2d")!;
  }

  /** Everything painted after this is turned by `angle` (radians, clockwise) about (x, y). */
  turn(x: number, y: number, angle: number) {
    this.px = x;
    this.py = y;
    this.cos = Math.cos(angle);
    this.sin = Math.sin(angle);
    return this;
  }

  private at([x, y]: Pt): Pt {
    const dx = x - this.px;
    const dy = y - this.py;
    return [this.px + dx * this.cos - dy * this.sin, this.py + dx * this.sin + dy * this.cos];
  }

  /** A filled polygon: each row of pixels whose centre falls inside it. */
  poly(points: Pt[], color: string) {
    const pts = points.map((p) => this.at(p));
    let top = Infinity;
    let bottom = -Infinity;
    for (const [, y] of pts) {
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    this.g.fillStyle = color;
    for (let row = Math.floor(top); row <= Math.ceil(bottom); row++) {
      const y = row + 0.5;
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x1, y1] = pts[i];
        const [x2, y2] = pts[(i + 1) % pts.length];
        if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const from = Math.round(xs[i]);
        const to = Math.round(xs[i + 1]);
        if (to > from) this.g.fillRect(from, row, to - from, 1);
      }
    }
    return this;
  }

  rect(x: number, y: number, w: number, h: number, color: string) {
    return this.poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], color);
  }

  oval(cx: number, cy: number, rx: number, ry: number, color: string) {
    const pts: Pt[] = [];
    for (let i = 0; i < 20; i++) pts.push([cx + Math.cos((i / 20) * Math.PI * 2) * rx, cy + Math.sin((i / 20) * Math.PI * 2) * ry]);
    return this.poly(pts, color);
  }

  /** A thick line through the points, with round joints. */
  line(points: Pt[], width: number, color: string) {
    const r = width / 2;
    for (let i = 0; i + 1 < points.length; i++) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[i + 1];
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      const nx = (-(y2 - y1) / len) * r;
      const ny = ((x2 - x1) / len) * r;
      this.poly([[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]], color);
    }
    if (width >= 2) for (const [x, y] of points) this.oval(x, y, r, r, color);
    return this;
  }

  /** Trace a one-pixel outline round everything painted, and make every pixel fully there or not. */
  outline(color = "#0c0a10") {
    const img = this.g.getImageData(0, 0, this.w, this.h);
    const d = img.data;
    const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < this.w && y < this.h && d[(y * this.w + x) * 4 + 3] > 127;
    const edge: number[] = [];
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (solid(x, y)) continue;
        if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) edge.push(y * this.w + x);
      }
    for (let i = 0; i < d.length; i += 4) d[i + 3] = d[i + 3] > 127 ? 255 : 0;
    const n = parseInt(color.slice(1), 16);
    for (const i of edge) {
      d[i * 4] = n >> 16;
      d[i * 4 + 1] = (n >> 8) & 255;
      d[i * 4 + 2] = n & 255;
      d[i * 4 + 3] = 255;
    }
    this.g.putImageData(img, 0, 0);
    return this;
  }
}

/** The same picture the other way round. */
export function mirrored(src: HTMLCanvasElement) {
  const canvas = document.createElement("canvas");
  canvas.width = src.width;
  canvas.height = src.height;
  const g = canvas.getContext("2d")!;
  g.translate(src.width, 0);
  g.scale(-1, 1);
  g.drawImage(src, 0, 0);
  return canvas;
}

/** The picture as a flat white shape, for the frame a blow lands. */
export function whiteOf(src: HTMLCanvasElement) {
  const canvas = document.createElement("canvas");
  canvas.width = src.width;
  canvas.height = src.height;
  const g = canvas.getContext("2d")!;
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, src.width, src.height);
  return canvas;
}
