// A spreadsheet opens read-only in Univer: a CSV as it is, an ODS re-saved as xlsx first, and a file that will not read says so.
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { utils, write } from "xlsx";
import { SheetView } from "@/components/os/apps/spreadsheet/sheet-view";
import { answer } from "../../../../fetch";
import { standInCanvas, type Canvases } from "../../../../stand-ins/canvas";

let canvases: Canvases;

beforeEach(() => {
  canvases = standInCanvas();
});

afterEach(async () => {
  // Univer is disposed a moment after its view goes; wait for it before the canvas goes too.
  await new Promise((resolve) => setTimeout(resolve, 5));
  canvases.restore();
});

/** A one-sheet workbook with a header and a row, written in `bookType`. */
function workbook(bookType: "ods"): ArrayBuffer {
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet([["city", "people"], ["Pune", 7]]), "Cities");
  return write(book, { type: "array", bookType }) as ArrayBuffer;
}

/** Waits in real time, as Univer works through timers of its own, until the loading cover is gone. */
async function shown() {
  for (let tries = 0; tries < 60 && screen.queryByText("Loading spreadsheet…"); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  expect(screen.queryByText("Loading spreadsheet…")).toBeNull();
}

test("a CSV opens as a sheet, the loading cover gone", async () => {
  answer("/api/agent/files/a.csv", new Response("city,people\nPune,7\n"));
  render(<SheetView url="/api/agent/files/a.csv" name="a.csv" />);
  expect(screen.getByText("Loading spreadsheet…")).toBeTruthy();
  await shown();
  expect(screen.queryByText("Could not read this spreadsheet — download it instead.")).toBeNull();
});

test("an ODS file is re-saved as xlsx and opens", async () => {
  // The importer narrates every sheet it reads; the test keeps its own output quiet.
  const narration = spyOn(console, "log").mockImplementation(() => {});
  answer("/api/agent/files/b.ods", new Response(workbook("ods")));
  render(<SheetView url="/api/agent/files/b.ods" name="b.ods" />);
  await shown();
  narration.mockRestore();
  expect(screen.queryByText("Could not read this spreadsheet — download it instead.")).toBeNull();
});

test("a file the server does not have says to download it", async () => {
  render(<SheetView url="/api/agent/files/gone.csv" name="gone.csv" />);
  await screen.findByText("Could not read this spreadsheet — download it instead.");
});
