// A stand-in for the canvas 2D context the test page lacks: it keeps every call in order and paints fillRect into real pixels.
import { spyOn } from "bun:test";

/** One call on a context, with the fill style it was made under. */
export type Call = { name: string; args: unknown[]; fill: unknown };

export type Canvases = {
  /** Every call made on any canvas context, in order. */
  calls: Call[];
  /** The calls of one name, such as "fillText". */
  named: (name: string) => Call[];
  /** The red, green, blue and alpha of one pixel a canvas holds. */
  pixel: (canvas: HTMLCanvasElement, x: number, y: number) => number[];
  restore: () => void;
};

type Pixels = { width: number; height: number; data: Uint8ClampedArray };

/** The properties a context starts with, as a browser gives them. */
function defaults(canvas: HTMLCanvasElement): Record<string, unknown> {
  return {
    canvas,
    fillStyle: "#000000",
    strokeStyle: "#000000",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    font: "10px sans-serif",
    lineWidth: 1,
    textAlign: "start",
    textBaseline: "alphabetic",
    imageSmoothingEnabled: true,
  };
}

/** A colour as red, green, blue and alpha; anything but #rrggbb paints opaque white. */
function rgba(style: unknown): number[] {
  if (typeof style === "string" && style.startsWith("#") && style.length >= 7) {
    const n = parseInt(style.slice(1, 7), 16);
    return [n >> 16, (n >> 8) & 255, n & 255, 255];
  }
  return [255, 255, 255, 255];
}

function blank(canvas: HTMLCanvasElement): Pixels {
  return { width: canvas.width, height: canvas.height, data: new Uint8ClampedArray(canvas.width * canvas.height * 4) };
}

function fill(pixels: Pixels, x: number, y: number, w: number, h: number, colour: number[]) {
  for (let row = Math.max(0, Math.floor(y)); row < Math.min(pixels.height, Math.floor(y + h)); row++)
    for (let col = Math.max(0, Math.floor(x)); col < Math.min(pixels.width, Math.floor(x + w)); col++)
      pixels.data.set(colour, (row * pixels.width + col) * 4);
}

function copyOut(pixels: Pixels, x: number, y: number, w: number, h: number): Pixels {
  const out: Pixels = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  for (let row = 0; row < h; row++)
    for (let col = 0; col < w; col++) {
      const from = ((row + y) * pixels.width + col + x) * 4;
      out.data.set(pixels.data.subarray(from, from + 4), (row * w + col) * 4);
    }
  return out;
}

function copyIn(pixels: Pixels, image: Pixels, x: number, y: number) {
  for (let row = 0; row < image.height; row++)
    for (let col = 0; col < image.width; col++) {
      const from = (row * image.width + col) * 4;
      pixels.data.set(image.data.subarray(from, from + 4), ((row + y) * pixels.width + col + x) * 4);
    }
}

/** What the methods that answer something give back; every other method answers nothing. */
function answer(pixels: Pixels, name: string, args: unknown[]): unknown {
  if (name === "measureText") return { width: String(args[0]).length * 6 };
  if (name === "createLinearGradient" || name === "createRadialGradient" || name === "createPattern") return { addColorStop() {} };
  if (name === "getImageData") return copyOut(pixels, Number(args[0]), Number(args[1]), Number(args[2]), Number(args[3]));
  if (name === "createImageData") return { width: args[0], height: args[1], data: new Uint8ClampedArray(Number(args[0]) * Number(args[1]) * 4) };
  return undefined;
}

function context(canvas: HTMLCanvasElement, calls: Call[], sheets: WeakMap<HTMLCanvasElement, Pixels>): CanvasRenderingContext2D {
  const state = defaults(canvas);
  const pixels = () => {
    const kept = sheets.get(canvas);
    if (kept && kept.width === canvas.width && kept.height === canvas.height) return kept;
    const made = blank(canvas);
    sheets.set(canvas, made);
    return made;
  };
  const method = (name: string) => (...args: unknown[]) => {
    calls.push({ name, args, fill: state.fillStyle });
    if (name === "fillRect") fill(pixels(), Number(args[0]), Number(args[1]), Number(args[2]), Number(args[3]), rgba(state.fillStyle));
    if (name === "clearRect") fill(pixels(), Number(args[0]), Number(args[1]), Number(args[2]), Number(args[3]), [0, 0, 0, 0]);
    if (name === "putImageData") copyIn(pixels(), args[0] as Pixels, Number(args[1]), Number(args[2]));
    return answer(pixels(), name, args);
  };
  const target: Record<string, unknown> = {};
  return new Proxy(target, {
    get: (_, key: string) => (key in state ? state[key] : method(key)),
    set: (_, key: string, value: unknown) => {
      state[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

/** Makes every canvas hand out a recording context until restore() is called. */
export function standInCanvas(): Canvases {
  const calls: Call[] = [];
  const sheets = new WeakMap<HTMLCanvasElement, Pixels>();
  const made = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();
  const spy = spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    const kept = made.get(this);
    if (kept) return kept;
    const fresh = context(this, calls, sheets);
    made.set(this, fresh);
    return fresh;
  } as unknown as HTMLCanvasElement["getContext"]);
  return {
    calls,
    named: (name) => calls.filter((call) => call.name === name),
    pixel: (canvas, x, y) => {
      const sheet = sheets.get(canvas);
      if (!sheet) return [0, 0, 0, 0];
      return [...sheet.data.subarray((y * sheet.width + x) * 4, (y * sheet.width + x) * 4 + 4)];
    },
    restore: () => spy.mockRestore(),
  };
}
