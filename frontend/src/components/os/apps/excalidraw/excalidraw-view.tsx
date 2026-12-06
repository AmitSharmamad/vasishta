"use client";

// An .excalidraw file, drawn by Excalidraw itself: the file's own JSON is the
// canvas's starting scene, fetched through the files proxy, and every tool
// works on it. Client-only — imported through next/dynamic with ssr:false from
// render/files.tsx, like the other views. Edits stay on the canvas; nothing is
// written back.
import "@excalidraw/excalidraw/index.css";
import { Excalidraw } from "@excalidraw/excalidraw";
import type { ExcalidrawInitialDataState } from "@excalidraw/excalidraw/types";

export function ExcalidrawView({ url }: { url: string }) {
  return (
    <div className="h-full min-h-0">
      <Excalidraw theme="dark" initialData={() => scene(url)} />
    </div>
  );
}

/** The file's scene, opened scrolled to what it holds. */
async function scene(url: string): Promise<ExcalidrawInitialDataState | null> {
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = (await res.json()) as ExcalidrawInitialDataState;
  return { ...data, scrollToContent: true };
}
