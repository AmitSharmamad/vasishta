"use client";

// The file components — Pdf, Spreadsheet, Image, TextFile, Html, Excalidraw, Audio, Video —
// each a file of this chat by its path, one registry entry drawn in two
// places. In a drawing it is a card that opens the file in the side panel
// (once by itself while the turn is live; a click otherwise); in the panel
// (render/panel.tsx) it is the viewer built for its type. The agent picks the
// component; a chip, which no agent drew, picks it by the file's own type
// (lib/files.ts viewOf). A file's path names its content, so a new version is
// a new path the agent draws again. The bytes ride the files proxy by the
// path's last segment; outside a chat the path is shown as text.
import dynamic from "next/dynamic";
import { useContext, useEffect, useMemo, type ComponentType, type ReactNode } from "react";
import { Icons } from "@/lib/icons";
import type { Attachment, MediaCommand } from "@/lib/chat-stream";
import { fileUrl } from "@/lib/files";
import { openId, shelve, showElement, showFile, useViewer } from "@/lib/viewer";
import { Loading } from "../viewer-status";
import { RenderLive, RenderPlace, RenderSession, RenderWindow } from "./session";
import { StageCard } from "./stage-card";

const PdfView = dynamic(() => import("../pdf-view").then((m) => m.PdfView), {
  ssr: false,
  loading: () => <Loading label="Loading PDF…" />,
});
const SheetView = dynamic(() => import("../sheet-view").then((m) => m.SheetView), {
  ssr: false,
  loading: () => <Loading label="Loading spreadsheet…" />,
});
const ImageView = dynamic(() => import("../image-view").then((m) => m.ImageView), {
  ssr: false,
  loading: () => <Loading label="Loading image…" />,
});
const TextView = dynamic(() => import("../text-view").then((m) => m.TextView), {
  ssr: false,
  loading: () => <Loading label="Loading text…" />,
});
const HtmlView = dynamic(() => import("../html-view").then((m) => m.HtmlView), {
  ssr: false,
  loading: () => <Loading label="Loading page…" />,
});
const AudioView = dynamic(() => import("../audio-view").then((m) => m.AudioView), {
  ssr: false,
  loading: () => <Loading label="Loading audio…" />,
});
const VideoView = dynamic(() => import("../video-view").then((m) => m.VideoView), {
  ssr: false,
  loading: () => <Loading label="Loading video…" />,
});

const ExcalidrawView = dynamic(() => import("../excalidraw-view").then((m) => m.ExcalidrawView), {
  ssr: false,
  loading: () => <Loading label="Loading Excalidraw…" />,
});

export type Props = { path: string; name?: string; at?: number; playing?: boolean };

/** What a view draws from: the file, its URL, its label, the name a view
 *  reads the format by (the label when it is a file name, the path's own
 *  otherwise), and — in the panel — the playback the drawing asked for and
 *  the mini size the viewer store holds. */
export type Placed = {
  file: Attachment;
  url: string;
  label: string;
  fileName: string;
  command: MediaCommand | null;
  compact: boolean;
};

/** Files a live turn already opened in this page: a component the renderer
 *  remounts while the turn runs opens its file once, and a panel the user
 *  closed stays closed. */
const opened = new Set<string>();

export function Placed({
  path,
  name,
  at,
  playing,
  view,
  type,
  children,
}: Props & {
  view: string;
  type: string;
  /** Kept for the callers; the glyph now comes from the stage's register. */
  icon?: ComponentType<{ className?: string }>;
  children: (placed: Placed) => ReactNode;
}) {
  const session = useContext(RenderSession);
  const live = useContext(RenderLive);
  const place = useContext(RenderPlace);
  const openWindow = useContext(RenderWindow);
  const viewer = useViewer();
  const own = path.split("/").pop() || "file";
  const label = name || own;
  const file = useMemo<Attachment>(() => ({ staged_file: path, name: label, content_type: "", bytes: 0 }), [path, label]);
  const plays = playing === true || at !== undefined;
  // The playback a drawing asked for, applied once the player mounts: play
  // from `at`. The user owns pause and seek from there.
  const command = useMemo<MediaCommand | null>(
    () => (plays ? { ...file, tool: view === "Audio" ? "audio" : "video", action: "play", at: at ?? null } : null),
    [plays, file, view, at],
  );
  const open = () => {
    if (!session) return;
    if (plays) showElement(session, { type: view, props: { path, name, at, playing } }, { label, id: path });
    else showFile(session, file, { view, label });
  };
  useEffect(() => {
    if (!session || place !== "answer") return;
    shelve(
      plays
        ? { id: path, session, label, view, file: null, element: { type: view, props: { path, name, at, playing } } }
        : { id: path, session, label, view, file, element: null },
    );
  }, [session, place, path, label]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!session || !live || place !== "answer") return;
    const key = `${session}:${path}`;
    if (opened.has(key)) return;
    opened.add(key);
    open();
  });
  if (!session) return <code className="font-mono text-xs">{path}</code>;
  if (place === "panel") {
    const mine = viewer?.file?.staged_file === path || viewer?.id === path;
    return children({
      file,
      url: fileUrl(file),
      label,
      fileName: /\.[a-z0-9]+$/i.test(label) ? label : own,
      command: command ?? (mine ? viewer.command : null),
      compact: mine ? viewer.mini : false,
    });
  }
  return (
    <StageCard
      view={view}
      title={label}
      kind={type}
      showing={openId(viewer) === path && !viewer?.mini && viewer?.session === session}
      onOpen={open}
      onWindow={openWindow ? () => openWindow({ session, element: { type: view, props: { path, name, at, playing } }, label, id: path }) : undefined}
    />
  );
}

export const PdfFile = (props: Props) => (
  <Placed {...props} view="Pdf" type="PDF" icon={Icons.FileText}>
    {(s) => <PdfView url={s.url} />}
  </Placed>
);

export const SpreadsheetFile = (props: Props) => (
  <Placed {...props} view="Spreadsheet" type="Spreadsheet" icon={Icons.FileSheet}>
    {(s) => <SheetView key={s.url} url={s.url} name={s.fileName} />}
  </Placed>
);

export const ImageFile = (props: Props) => (
  <Placed {...props} view="Image" type="Image" icon={Icons.FileImage}>
    {(s) => <ImageView url={s.url} alt={s.label} />}
  </Placed>
);

export const TextFile = (props: Props) => (
  <Placed {...props} view="TextFile" type="Text" icon={Icons.FileCode}>
    {(s) => <TextView key={s.url} url={s.url} file={{ ...s.file, name: s.fileName }} />}
  </Placed>
);

export const HtmlFile = (props: Props) => (
  <Placed {...props} view="Html" type="Page" icon={Icons.Web}>
    {(s) => <HtmlView key={s.url} url={s.url} title={s.label} />}
  </Placed>
);

export const ExcalidrawFile = (props: Props) => (
  <Placed {...props} view="Excalidraw" type="Excalidraw" icon={Icons.FileSketch}>
    {(s) => <ExcalidrawView key={s.url} url={s.url} />}
  </Placed>
);

export const AudioFile = (props: Props) => (
  <Placed {...props} view="Audio" type="Audio" icon={Icons.FileAudio}>
    {(s) => <AudioView url={s.url} command={s.command} compact={s.compact} />}
  </Placed>
);

export const VideoFile = (props: Props) => (
  <Placed {...props} view="Video" type="Video" icon={Icons.FileVideo}>
    {(s) => <VideoView url={s.url} command={s.command} compact={s.compact} />}
  </Placed>
);

/** Every file component by its catalog name: what a desktop app draws a file of this chat with. */
export const FILES: Record<string, (props: Props) => ReactNode> = {
  Pdf: PdfFile,
  Spreadsheet: SpreadsheetFile,
  Image: ImageFile,
  TextFile,
  Html: HtmlFile,
  Excalidraw: ExcalidrawFile,
  Audio: AudioFile,
  Video: VideoFile,
};
