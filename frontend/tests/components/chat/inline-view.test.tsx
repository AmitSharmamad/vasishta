// A file drawn inside an answer: an image that opens, a sheet's first rows, a text peek that opens in place, and a line when it cannot load.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import * as XLSX from "xlsx";
import { InlineImage, InlineSheet, InlineText } from "@/components/chat/inline-view";
import { answer, json } from "../../fetch";

function sheetBytes(rows: string[][]): ArrayBuffer {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Sheet1");
  return XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

test("an image opens on a click", () => {
  const opened: string[] = [];
  render(<InlineImage url="/api/agent/files/a.png" alt="a.png" onOpen={() => opened.push("open")} />);
  expect(screen.getByRole("img", { name: "a.png" }).getAttribute("src")).toBe("/api/agent/files/a.png");
  fireEvent.click(screen.getByRole("button", { name: "Open a.png" }));
  expect(opened).toEqual(["open"]);
});

test("a text peek loads, then opens in place", async () => {
  answer("/api/agent/files/notes.txt", new Response("line one\nline two"));
  render(<InlineText url="/api/agent/files/notes.txt" name="notes.txt" />);
  expect(screen.getByText("Loading text…")).toBeTruthy();
  expect(await screen.findByText(/line one/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Show all" }));
  expect(screen.getByRole("button", { name: "Show less" })).toBeTruthy();
});

test("a markdown file reads as prose", async () => {
  answer("/api/agent/files/read.md", new Response("# Title\n\nSome **bold** words"));
  render(<InlineText url="/api/agent/files/read.md" name="READ.md" />);
  expect(await screen.findByText("bold")).toBeTruthy();
});

test("a text that cannot load says to open it instead", async () => {
  answer("/api/agent/files/gone.txt", json({ detail: "gone" }, 404));
  render(<InlineText url="/api/agent/files/gone.txt" name="gone.txt" />);
  expect((await screen.findByRole("alert")).textContent).toContain("Could not load this file");
});

test("a sheet shows its header and first rows, and counts the rest", async () => {
  const rows = [["month", "revenue"]];
  for (let n = 1; n <= 10; n++) rows.push([`m${n}`, String(n * 10)]);
  answer("/api/agent/files/sales.xlsx", new Response(sheetBytes(rows)));
  render(<InlineSheet url="/api/agent/files/sales.xlsx" />);
  expect(screen.getByText("Loading sheet…")).toBeTruthy();
  expect(await screen.findByText("revenue")).toBeTruthy();
  expect(screen.getByText("m8")).toBeTruthy();
  expect(screen.queryByText("m9")).toBeNull();
  expect(screen.getByText("2 more rows")).toBeTruthy();
});

test("a sheet that cannot load says to open it instead", async () => {
  answer("/api/agent/files/bad.xlsx", json({ detail: "gone" }, 500));
  render(<InlineSheet url="/api/agent/files/bad.xlsx" />);
  expect((await screen.findByRole("alert")).textContent).toContain("Could not read this sheet");
});
