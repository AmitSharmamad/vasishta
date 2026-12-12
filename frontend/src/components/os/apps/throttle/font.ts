// The game's lettering: a 5 by 7 pixel face drawn square by square, outlined
// in black so it reads over the road, and baked once per letter, colour and
// size. Only capitals, digits and the marks the game's words use.

const ROWS: Record<string, string> = {
  A: ".###. #...# #...# ##### #...# #...# #...#",
  B: "####. #...# #...# ####. #...# #...# ####.",
  C: ".###. #...# #.... #.... #.... #...# .###.",
  D: "####. #...# #...# #...# #...# #...# ####.",
  E: "##### #.... #.... ####. #.... #.... #####",
  F: "##### #.... #.... ####. #.... #.... #....",
  G: ".###. #...# #.... #.### #...# #...# .####",
  H: "#...# #...# #...# ##### #...# #...# #...#",
  I: ".###. ..#.. ..#.. ..#.. ..#.. ..#.. .###.",
  J: "..### ...#. ...#. ...#. #..#. #..#. .##..",
  K: "#...# #..#. #.#.. ##... #.#.. #..#. #...#",
  L: "#.... #.... #.... #.... #.... #.... #####",
  M: "#...# ##.## #.#.# #.#.# #...# #...# #...#",
  N: "#...# #...# ##..# #.#.# #..## #...# #...#",
  O: ".###. #...# #...# #...# #...# #...# .###.",
  P: "####. #...# #...# ####. #.... #.... #....",
  Q: ".###. #...# #...# #...# #.#.# #..#. .##.#",
  R: "####. #...# #...# ####. #.#.. #..#. #...#",
  S: ".#### #.... #.... .###. ....# ....# ####.",
  T: "##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..",
  U: "#...# #...# #...# #...# #...# #...# .###.",
  V: "#...# #...# #...# #...# #...# .#.#. ..#..",
  W: "#...# #...# #...# #.#.# #.#.# #.#.# .#.#.",
  X: "#...# #...# .#.#. ..#.. .#.#. #...# #...#",
  Y: "#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..",
  Z: "##### ....# ...#. ..#.. .#... #.... #####",
  "0": ".###. #...# #..## #.#.# ##..# #...# .###.",
  "1": "..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.",
  "2": ".###. #...# ....# ...#. ..#.. .#... #####",
  "3": "##### ...#. ..#.. ...#. ....# #...# .###.",
  "4": "...#. ..##. .#.#. #..#. ##### ...#. ...#.",
  "5": "##### #.... ####. ....# ....# #...# .###.",
  "6": "..##. .#... #.... ####. #...# #...# .###.",
  "7": "##### ....# ...#. ..#.. .#... .#... .#...",
  "8": ".###. #...# #...# .###. #...# #...# .###.",
  "9": ".###. #...# #...# .#### ....# ...#. .##..",
  $: "..#.. .#### #.#.. .###. ..#.# ####. ..#..",
  "/": "....# ....# ...#. ..#.. .#... #.... #....",
  ".": "..... ..... ..... ..... ..... .##.. .##..",
  ",": "..... ..... ..... ..... .##.. ..#.. .#...",
  "!": "..#.. ..#.. ..#.. ..#.. ..#.. ..... ..#..",
  "'": "..#.. ..#.. .#... ..... ..... ..... .....",
  '"': ".#.#. .#.#. ..... ..... ..... ..... .....",
  ":": "..... .##.. .##.. ..... .##.. .##.. .....",
  "-": "..... ..... ..... ##### ..... ..... .....",
  "?": ".###. #...# ....# ...#. ..#.. ..... ..#..",
  "+": "..... ..#.. ..#.. ##### ..#.. ..#.. .....",
  "(": "...#. ..#.. .#... .#... .#... ..#.. ...#.",
  ")": ".#... ..#.. ...#. ...#. ...#. ..#.. .#...",
};

const GLYPHS: Record<string, string[]> = {};
for (const [ch, rows] of Object.entries(ROWS)) GLYPHS[ch] = rows.split(" ");

/** A letter is five squares wide and seven high, with one square between letters. */
export const ADVANCE = 6;
export const TALL = 7;

const baked = new Map<string, HTMLCanvasElement>();

/** One letter in one colour at k squares to the pixel, with its black outline, baked the first time. */
function glyph(ch: string, color: string, k: number) {
  const key = `${ch}${color}${k}`;
  const done = baked.get(key);
  if (done) return done;
  const rows = GLYPHS[ch];
  const canvas = document.createElement("canvas");
  canvas.width = 5 * k + 2;
  canvas.height = TALL * k + 2;
  const g = canvas.getContext("2d")!;
  const paint = (dx: number, dy: number, fill: string) => {
    g.fillStyle = fill;
    rows.forEach((row, y) => {
      for (let x = 0; x < 5; x++) if (row[x] === "#") g.fillRect(1 + x * k + dx, 1 + y * k + dy, k, k);
    });
  };
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1]]) paint(dx, dy, "#000000");
  paint(0, 0, color);
  baked.set(key, canvas);
  return canvas;
}

/** How wide a line of text stands at k squares to the pixel. */
export function measure(text: string, k = 1) {
  return text.length ? (text.length * ADVANCE - 1) * k : 0;
}

/** Text with its foot at y, set left, centre or right of x. */
export function letter(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, align: CanvasTextAlign = "left", k = 1) {
  const width = measure(text, k);
  let at = Math.round(align === "center" ? x - width / 2 : align === "right" ? x - width : x);
  const top = Math.round(y - TALL * k);
  for (const ch of text) {
    if (GLYPHS[ch]) ctx.drawImage(glyph(ch, color, k), at - 1, top - 1);
    at += ADVANCE * k;
  }
}
