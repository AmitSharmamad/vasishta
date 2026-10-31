"use client";

// The app-wide file viewer: the shell mounts this once, outside every leaf, so
// a playing file survives navigation (lib/viewer.ts holds what is open). The
// viewer itself loads only when a file opens. A route change hands the store
// the new path: media minimizes and plays on, any other file closes.
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { leaveFor, setMini, showFile, useViewer } from "@/lib/viewer";

const FileViewer = dynamic(
  () => import("./file-viewer").then((m) => m.FileViewer),
  { ssr: false },
);

export function NowViewing() {
  const viewer = useViewer();
  const path = usePathname();
  const last = useRef(path);
  useEffect(() => {
    if (last.current === path) return;
    last.current = path;
    leaveFor(path);
  }, [path]);
  if (!viewer) return null;
  return (
    <FileViewer
      session={viewer.session}
      file={viewer.file}
      element={viewer.element}
      view={viewer.view}
      label={viewer.label}
      generation={viewer.generation}
      mini={viewer.mini}
      onMini={setMini}
      onClose={() => showFile(viewer.session, null)}
    />
  );
}
