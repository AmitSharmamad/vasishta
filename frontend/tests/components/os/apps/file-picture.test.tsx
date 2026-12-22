// A file's picture shows what is in it once it is on screen, and its icon when it cannot be read.
import { afterAll, afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { DocxDocument } from "@silurus/ooxml/docx";
import { render, screen, waitFor } from "@testing-library/react";
import { FilePicture } from "@/components/os/apps/file-picture";
import { answer, asked } from "../../../fetch";

const realObserver = globalThis.IntersectionObserver;
const drawn: string[] = [];
const load = spyOn(DocxDocument, "load");

/** A Word document that only says which page was asked for, and that it was closed. */
const opened = {
  renderPage: async (_canvas: HTMLCanvasElement, page: number) => void drawn.push(`page ${page}`),
  destroy: () => void drawn.push("closed"),
};

/** Every element watched is on screen at once, or never. */
function onScreen(yes: boolean) {
  globalThis.IntersectionObserver = class {
    constructor(private readonly callback: (entries: { isIntersecting: boolean }[]) => void) {}
    observe() {
      this.callback([{ isIntersecting: yes }]);
    }
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
}

beforeEach(() => {
  drawn.length = 0;
  onScreen(true);
  load.mockResolvedValue(opened as unknown as DocxDocument);
});

afterEach(() => {
  globalThis.IntersectionObserver = realObserver;
});

afterAll(() => {
  load.mockRestore();
});

function picture(name: string, view: string | null) {
  const file = { staged_file: `/sandbox/${name}`, name, content_type: "", bytes: 0 };
  return render(<FilePicture file={file} view={view} icon={<i>icon</i>} badge={<b>badge</b>} />);
}

test("a photo is itself", () => {
  const { container } = picture("cat.png", "Image");
  expect(container.querySelector("img")!.getAttribute("src")).toBe("/api/agent/files/cat.png");
});

test("a text shows its first lines, with its app's badge", async () => {
  answer("GET /api/agent/files/totals.py", new Response("import csv\nprint(1)"));
  picture("totals.py", "TextFile");
  expect(await screen.findByText(/import csv/)).toBeTruthy();
  expect(screen.getByText("badge")).toBeTruthy();
});

test("a csv is read as text, though Spreadsheet opens it", async () => {
  answer("GET /api/agent/files/spend.csv", new Response("month,total"));
  picture("spend.csv", "Spreadsheet");
  expect(await screen.findByText("month,total")).toBeTruthy();
});

test("a document shows its first page, and is closed once it is drawn", async () => {
  answer("GET /api/agent/files/policy.docx", new Response("bytes"));
  picture("policy.docx", "Docx");
  expect(await screen.findByText("badge")).toBeTruthy();
  expect(drawn).toEqual(["page 0", "closed"]);
});

test("a file too large for a picture, or one that cannot be read, keeps its icon", async () => {
  answer("GET /api/agent/files/huge.docx", new Response("bytes", { headers: { "content-length": "99999999" } }));
  picture("huge.docx", "Docx");
  picture("gone.docx", "Docx");
  await waitFor(() => expect(asked.map((a) => a.url)).toContain("/api/agent/files/gone.docx"));
  expect(screen.getAllByText("icon")).toHaveLength(2);
  expect(screen.queryByText("badge")).toBeNull();
  expect(drawn).toEqual([]);
});

test("a file out of view is not read", () => {
  onScreen(false);
  picture("policy.docx", "Docx");
  expect(asked).toEqual([]);
});
