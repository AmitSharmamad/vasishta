// A file's first page, drawn on a canvas in the browser: a Word page, a slide, the top of a
// sheet, by the same library Documents and Slides open the file with. One file is drawn at a
// time, so a full folder never starts a reader for every file at once.

/** The views whose files have a first page to draw. */
export type PageView = "Docx" | "Pptx" | "Spreadsheet";

/** A larger file keeps its icon: reading it whole for one small picture is not worth the wait. */
const LARGEST = 10 * 1024 * 1024;

/** How wide a page is drawn, in px: twice the widest picture, so it stays sharp. */
const WIDTH = 480;

/** One canvas pixel for each: a phone's own three would make every picture nine times as heavy. */
const dpr = 1;

/** The part of a sheet a picture holds. */
const CELLS = { row: 1, col: 1, rows: 14, cols: 6 };

async function drawDocument(bytes: ArrayBuffer, canvas: HTMLCanvasElement): Promise<void> {
  const { DocxDocument } = await import("@silurus/ooxml/docx");
  const document = await DocxDocument.load(bytes);
  await document.renderPage(canvas, 0, { width: WIDTH, dpr }).finally(() => document.destroy());
}

async function drawDeck(bytes: ArrayBuffer, canvas: HTMLCanvasElement): Promise<void> {
  const { PptxPresentation } = await import("@silurus/ooxml/pptx");
  const deck = await PptxPresentation.load(bytes);
  await deck.renderSlide(canvas, 0, { width: WIDTH, dpr }).finally(() => deck.destroy());
}

async function drawSheet(bytes: ArrayBuffer, canvas: HTMLCanvasElement): Promise<void> {
  const { XlsxWorkbook } = await import("@silurus/ooxml/xlsx");
  const book = await XlsxWorkbook.load(bytes);
  await book.renderViewport(canvas, 0, CELLS, { width: WIDTH, height: WIDTH * 0.75, dpr }).finally(() => book.destroy());
}

const DRAW = { Docx: drawDocument, Pptx: drawDeck, Spreadsheet: drawSheet };

/** The file at `url`, refused when it is too large for a picture. */
export async function smallFile(url: string, signal: AbortSignal): Promise<Response> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (Number(res.headers.get("content-length")) > LARGEST) throw new Error("too large for a picture");
  return res;
}

let last: Promise<unknown> = Promise.resolve();

/** Draws the file's first page once the files asked before it are done; refused when `signal` ends first. */
export function drawFirstPage(view: PageView, url: string, canvas: HTMLCanvasElement, signal: AbortSignal): Promise<void> {
  const mine = last.then(async () => {
    const res = await smallFile(url, signal);
    await DRAW[view](await res.arrayBuffer(), canvas);
  });
  last = mine.catch(() => {});
  return mine;
}
