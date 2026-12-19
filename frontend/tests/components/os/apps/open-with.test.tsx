// Open with names every app that opens a file, the desktop's then the packages', and a chat's file menu leads with its own click.
import "@/components/os/apps";
import { expect, mock, test } from "bun:test";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { FileMenu, packageFor, packageHref, useOpenWith } from "@/components/os/apps/open-with";
import type { AppRow } from "@/lib/agent";
import type { MenuItem } from "@/components/app/menu";
import { router } from "../../../next";

const CSV = { path: "/sandbox/a.csv", name: "a.csv", content_type: "text/csv" };

function app(name: string, opens: string[], defaultFor: string[] = []): AppRow {
  return { name, description: "", opens, default_for: defaultFor, control: null, version: "1", entry: "index.html", origin: "package", updated_at: "" };
}

function labels(items: MenuItem[]): string[] {
  const group = items[0];
  if (!group || group === "rule" || !("items" in group)) return [];
  return group.items.flatMap((item) => (item !== "rule" && "label" in item ? [item.label] : []));
}

test("a package's address carries the file, and the package a file opens in by default is found", () => {
  const sheets = app("Sheets", ["csv"], ["csv"]);
  expect(packageHref(sheets, CSV)).toBe(`/apps/Sheets?item=${encodeURIComponent(JSON.stringify(CSV))}`);
  expect(packageFor([app("Other", ["csv"]), sheets], CSV)).toBe(sheets);
  expect(packageFor([], CSV)).toBeUndefined();
});

test("Open with lists the desktop's apps, then the packages that open the file, and opens one", () => {
  const { result } = renderHook(() => useOpenWith([app("Sheets", ["csv"]), app("Notes", ["txt"])]));
  const items = result.current(CSV);
  expect(labels(items)).toEqual(["Spreadsheet", "Text Editor", "Sheets"]);
  const group = items[0];
  if (group && group !== "rule" && "items" in group) {
    for (const item of group.items) if (item !== "rule" && "onSelect" in item) item.onSelect();
  }
  const item = encodeURIComponent('{"path":"/sandbox/a.csv","name":"a.csv"}');
  expect(router.pushed).toEqual([`/spreadsheet?view=Spreadsheet&item=${item}`, `/text-editor?view=TextFile&item=${item}`, packageHref(app("Sheets", ["csv"]), CSV)]);
});

test("a file no app opens has no Open with", () => {
  const { result } = renderHook(() => useOpenWith());
  expect(result.current({ path: "/x.zzz", name: "x.zzz", content_type: "application/zzz" })).toEqual([]);
});

test("a chat's file menu leads with opening beside the chat", async () => {
  const onOpen = mock(() => {});
  render(
    <FileMenu file={CSV} onOpen={onOpen}>
      <button type="button">a.csv</button>
    </FileMenu>,
  );
  await act(async () => {
    fireEvent.contextMenu(screen.getByRole("button", { name: "a.csv" }));
  });
  fireEvent.click(screen.getByRole("menuitem", { name: "Open beside the chat" }));
  expect(onOpen).toHaveBeenCalled();
});

test("a file with nothing to offer is left as it is", () => {
  render(
    <FileMenu file={{ path: "/x.zzz", name: "x.zzz", content_type: "application/zzz" }}>
      <button type="button">x.zzz</button>
    </FileMenu>,
  );
  expect(screen.getByRole("button", { name: "x.zzz" })).toBeTruthy();
});
