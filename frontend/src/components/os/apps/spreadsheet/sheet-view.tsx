"use client";

// A spreadsheet's view: Univer — a canvas spreadsheet that draws only what is
// on screen, so a styled workbook and a tens-of-thousands-of-rows CSV open
// alike — dark, read-only (Univer's viewer mode, its permission alert off),
// without the editing ribbon; the formula bar and sheet tabs stay. Files come
// in through the MIT importer (@mertdeveci55/univer-import-export): xlsx, xls
// and csv as they are, ods and tsv re-saved as xlsx by SheetJS first (the
// importer reads neither). One Univer per view, disposed with it; remounted
// per URL by its host, so a new version is a fresh read. Client-only —
// imported through next/dynamic with ssr:false.
import { useEffect, useRef, useState } from "react";
import { createUniver, defaultTheme, LocaleType, mergeLocales } from "@univerjs/presets";
import { UniverSheetsCorePreset } from "@univerjs/preset-sheets-core";
import sheetsCoreEnUS from "@univerjs/preset-sheets-core/locales/en-US";
import "@univerjs/preset-sheets-core/lib/index.css";
import LuckyExcel from "@mertdeveci55/univer-import-export";
import { Failed, Loading } from "@/components/chat/viewer-status";

type WorkbookData = Parameters<ReturnType<typeof createUniver>["univerAPI"]["createWorkbook"]>[0];

/** How long after a sheet is shown Univer may still take the focus, in ms: it does so within a few frames. */
const SETTLE = 500;

/** The workbook as a file the importer reads, under a name it routes by. */
async function workbookFile(url: string, name: string): Promise<File> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = await res.arrayBuffer();
  if (/\.(xlsx|xlsm|xls|csv)$/i.test(name)) return new File([bytes], name);
  const { read, write } = await import("xlsx");
  const xlsx: ArrayBuffer = write(read(bytes), { type: "array", bookType: "xlsx" });
  return new File([xlsx], `${name.replace(/\.[^.]*$/, "")}.xlsx`);
}

/** The importer's callbacks as a promise. */
function imported(file: File): Promise<WorkbookData> {
  return new Promise((resolve, reject) =>
    /\.csv$/i.test(file.name)
      ? LuckyExcel.transformCsvToUniver(file, resolve, reject)
      : LuckyExcel.transformExcelToUniver(file, resolve, reject),
  );
}

export function SheetView({ url, name }: { url: string; name: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "shown" | "failed">("loading");
  useEffect(() => {
    let cancelled = false;
    // Each sheet draws into a box of its own inside the host, so the one disposed late (below)
    // takes only its own box with it, never the sheet that replaced it.
    const box = document.createElement("div");
    box.className = "absolute inset-0";
    host.current!.appendChild(box);
    // Univer takes the focus as it opens. A sheet can open by itself while you type, so until it
    // has settled what had the focus gets it back.
    const giveBack = (event: FocusEvent) => {
      if (event.relatedTarget instanceof HTMLElement && !box.contains(event.relatedTarget)) event.relatedTarget.focus();
    };
    box.addEventListener("focusin", giveBack);
    // Light or dark as the window around the sheet is drawn.
    const light = getComputedStyle(box).colorScheme === "light";
    const { univer, univerAPI } = createUniver({
      locale: LocaleType.EN_US,
      locales: { [LocaleType.EN_US]: mergeLocales(sheetsCoreEnUS) },
      darkMode: !light,
      presets: [UniverSheetsCorePreset({ container: box, header: false, toolbar: false, contextMenu: false })],
    });
    univerAPI.setPermissionDialogVisible(false);
    // Univer paints on a canvas, so it can't read the app's CSS: its accent
    // ramp (the selection, the active header) is set at runtime from the
    // window's own colour (Spreadsheet's), with translucent tints of the ink below.
    const ink = getComputedStyle(box).getPropertyValue("--primary").trim() || "white";
    const tint = (a: number) => (light ? `rgba(19, 25, 35, ${a})` : `rgba(255, 255, 255, ${a})`);
    univerAPI.setTheme({
      ...defaultTheme,
      primary: {
        50: tint(0.06), 100: tint(0.1), 200: tint(0.16), 300: tint(0.3), 400: tint(0.5),
        500: ink, 600: ink, 700: ink, 800: ink, 900: ink,
      },
    });
    void (async () => {
      try {
        const data = await imported(await workbookFile(url, name));
        if (cancelled) return;
        const workbook = univerAPI.createWorkbook(data);
        await workbook.getWorkbookPermission().setReadOnly();
        if (!cancelled) setState("shown");
        setTimeout(() => box.removeEventListener("focusin", giveBack), SETTLE);
      } catch {
        if (!cancelled) setState("failed");
      }
    })();
    return () => {
      cancelled = true;
      // Univer renders through a React root of its own; unmounting it while React commits this
      // one races it, so it is disposed a moment after, once this commit has finished, with its box.
      setTimeout(() => {
        univer.dispose();
        box.remove();
      });
    };
  }, [url, name]);
  return (
    <div className="relative min-h-0 flex-1">
      <div ref={host} className="absolute inset-0" />
      {state === "shown" ? null : (
        <div className="absolute inset-0 bg-background">
          {state === "failed" ? (
            <Failed label="Could not read this spreadsheet — download it instead." />
          ) : (
            <Loading label="Loading spreadsheet…" />
          )}
        </div>
      )}
    </div>
  );
}
