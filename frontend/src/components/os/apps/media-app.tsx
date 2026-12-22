"use client";

// What a chat staged, in its own window, drawn by the same embed the chat's
// stage uses at the stage's shape. The one in the window's address (`?item=`)
// plays or shows.
//
// Music is an audio player of its own: the track's tile and name, a scrubber,
// previous / play / next through what played on this desktop, and volume, with
// that list beside it. Videos plays a chat's video file with the stage's own
// player (render/files.tsx) and lists what played under it. A click on a
// listed one plays it again.
//
// Gallery, Text Editor, Spreadsheet, Documents, Slides and Excalidraw open a chat's
// file with the side pane's own view for its type; Charts draws a .chart file with chart.js.
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import type { FileRow, MemoryRow, Rendered } from "@/lib/agent";
import { hashOf, hashOfId } from "@/lib/chat-stream";
import { fileUrl } from "@/lib/files";
import { Icons, type IconType } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import { FILES, VideoFile, type Props as FileProps } from "@/components/chat/render/files";
import { RenderPlace, RenderSession } from "@/components/chat/render/session";
import { Failed, Loading } from "@/components/chat/viewer-status";
import { appFor } from "../apps";
import { chatHref } from "../links";
import { MediaLibrary } from "./library";
import { MusicApp } from "./music";
import { TextView } from "./text-editor/text-view";
import { appHref, usePlayed, type AppHref, type Played } from "./media";

const ChartView = dynamic(() => import("./charts/chart-view").then((m) => m.ChartView), {
  ssr: false,
  loading: () => <Loading label="Loading chart…" />,
});

export function MediaApp({ app, files = [] }: { app: AppHref; files?: FileRow[] }) {
  const search = useSearchParams();
  const raw = search?.get("item") ?? null;
  const props = parsed(raw);
  if (app === "/music") return <MusicApp raw={raw} props={props} files={files} />;
  if (app === "/videos") return <Videos raw={raw} props={props} files={files} />;
  if (app === "/gallery") return <Gallery raw={raw} props={props} files={files} view={search?.get("view") ?? null} />;
  return <FileApp app={app} view={search?.get("view") ?? null} raw={raw} props={props} />;
}

/** An embed as the stage draws it: the provider's own frame, keyed on what it shows. */
function Staged({ raw, children }: { raw: string; children: ReactNode }) {
  return (
    <RenderSession.Provider value="desktop">
      <RenderPlace.Provider value="panel">
        <div key={raw} className="flex h-full min-h-0 flex-col">
          {children}
        </div>
      </RenderPlace.Provider>
    </RenderSession.Provider>
  );
}

function Videos({ raw, props, files }: { raw: string | null; props: Record<string, unknown> | null; files: FileRow[] }) {
  const played = usePlayed("/videos");
  if (!props) return <MediaLibrary app="/videos" files={files} played={played} />;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ViewerBar app="/videos" props={props} played={played} />
      <Staged raw={raw!}>
        <VideoFile {...(props as FileProps)} />
      </Staged>
    </div>
  );
}

/** Gallery: the library when nothing is open, else the image or PDF full-bleed under its bar. */
function Gallery({ raw, props, files, view }: { raw: string | null; props: Record<string, unknown> | null; files: FileRow[]; view: string | null }) {
  const played = usePlayed("/gallery");
  const Draw = view ? FILES[view] : undefined;
  if (!props || !Draw) return <MediaLibrary app="/gallery" files={files} played={played} />;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ViewerBar app="/gallery" props={props} played={played} />
      <Staged raw={raw!}>
        <Draw {...(props as FileProps)} />
      </Staged>
    </div>
  );
}

/** Over an open file: back to its app's list (the Library for Gallery and Videos), the file's
 *  name, the chat it came from, and Download. Every viewer wears it. */
function ViewerBar({ app, props, played, back = "Library" }: { app: AppHref; props: Record<string, unknown>; played: Played[]; back?: string }) {
  const router = useRouter();
  const source = played.find((p) => p.element.props.path === props.path);
  const path = String(props.path ?? "");
  const name = source?.label ?? String(props.name ?? path.slice(path.lastIndexOf("/") + 1));
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 px-2 shadow-[inset_0_-1px_0_0_var(--border)]">
      <Button variant="ghost" size="sm" onClick={() => router.push(app)} className="text-muted-foreground">
        <Icons.ArrowLeft />
        {back}
      </Button>
      <span className="min-w-0 flex-1 truncate text-center text-ui font-medium">{name}</span>
      {source ? (
        <Button variant="ghost" size="sm" onClick={() => router.push(chatHref(source.session))} className="text-muted-foreground">
          <Icons.Chat />
          Open chat
        </Button>
      ) : null}
      <Button variant="ghost" size="icon-sm" asChild className="tap text-muted-foreground">
        <a href={fileUrl({ staged_file: path, name, content_type: "", bytes: 0 })} download={name} aria-label="Download" title="Download">
          <Icons.Download />
        </a>
      </Button>
    </div>
  );
}

/** Excalidraw: the .excalidraw file in the address on its canvas, and the ones shown on this desktop when none is open. */
/** Text Editor, Spreadsheet, Documents, Slides and Excalidraw: the file in the address drawn by the
 *  side pane's own view for its type (Charts: chart.js), and the files opened here when none is. */
function FileApp({ app, view, raw, props }: { app: AppHref; view: string | null; raw: string | null; props: Record<string, unknown> | null }) {
  const played = usePlayed(app);
  const { label, Icon } = appFor(app);
  const Draw = view ? FILES[view] : undefined;
  if (props && view === "Memory" && typeof props.id === "string") {
    return (
      <Staged raw={raw!}>
        <MemoryText id={props.id} />
      </Staged>
    );
  }
  if (props && view === "Document" && typeof props.id === "string") {
    return (
      <Staged raw={raw!}>
        <DocumentText id={props.id} />
      </Staged>
    );
  }
  if (props && view === "Chart" && typeof props.path === "string") {
    const path = props.path;
    const name = typeof props.name === "string" ? props.name : path.slice(path.lastIndexOf("/") + 1);
    return (
      <div className="flex h-full min-h-0 flex-col">
        <ViewerBar app={app} props={props} played={played} back={label} />
        <Staged raw={raw!}>
          <ChartView url={fileUrl({ staged_file: path, name, content_type: "", bytes: 0 })} title={name} />
        </Staged>
      </div>
    );
  }
  if (props && Draw) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <ViewerBar app={app} props={props} played={played} back={label} />
        <Staged raw={raw!}>
          <Draw {...(props as FileProps)} />
        </Staged>
      </div>
    );
  }
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto p-6 max-md:p-4">
      {played.length ? <p className="label-sm">Opened on this desktop</p> : <EmptyState icon={Icon} title={`Nothing open in ${label}`} description={`A file a chat opens in ${label} shows here.`} />}
      {played.map((p) => (
        <PlayedRow key={p.id} item={p} Glyph={Icon} current={false} />
      ))}
    </div>
  );
}

/** One thing played on this desktop, a click that plays it again. */
function PlayedRow({ item, Glyph, current }: { item: Played; Glyph: IconType; current: boolean }) {
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      onClick={() => router.push(appHref(item.kind, { ...item.element, props: { ...item.element.props, playing: true } }))}
      className={cn("h-auto justify-start gap-3 rounded-lg p-2 text-left font-normal whitespace-normal", current && "bg-secondary")}
    >
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground", current && "bg-foreground text-background")}>
        <Glyph />
      </span>
      <span className="line-clamp-2 text-ui">{item.label}</span>
    </Button>
  );
}

/** The element's props from the window's address, or nothing when there are none or they do not read. */
function parsed(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** A memory in Text Editor: its body as a markdown file, through the text view a file opens in
 *  (formatted, with its source a tab away), read from the memories the agent keeps. */
function MemoryText({ id }: { id: string }) {
  // The body as a file the text view fetches: an object URL, let go when the window moves on.
  const [read, setRead] = useState<{ url: string; bytes: number } | null | false>(null);
  useEffect(() => {
    let alive = true;
    let made: string | null = null;
    fetch("/api/agent/memories")
      .then((res) => (res.ok ? res.json() : []))
      .then((rows: MemoryRow[]) => {
        const body = rows.find((m) => m.id === id)?.body;
        if (!alive) return;
        if (body === undefined) return setRead(false);
        made = URL.createObjectURL(new Blob([body], { type: "text/markdown" }));
        setRead({ url: made, bytes: body.length });
      })
      .catch(() => alive && setRead(false));
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  if (read === false) return <Failed label="This memory is gone: the agent forgot it, or it was never kept." />;
  if (read === null) return <Loading label="Loading memory…" />;
  const name = `memory-${hashOfId(id)}.md`;
  return <TextView key={read.url} url={read.url} file={{ staged_file: name, name, content_type: "text/markdown", bytes: read.bytes }} />;
}

/** A service's document in Text Editor: its content as a JSON file, through the text view a file
 *  opens in, read from the agent by the id search shows. */
function DocumentText({ id }: { id: string }) {
  // The content as a file the text view fetches: an object URL, let go when the window moves on.
  const [read, setRead] = useState<{ url: string; bytes: number } | null | false>(null);
  useEffect(() => {
    let alive = true;
    let made: string | null = null;
    fetch(`/api/agent/documents/${encodeURIComponent(id)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((doc: Rendered | null) => {
        if (!alive) return;
        if (!doc) return setRead(false);
        const body = JSON.stringify(JSON.parse(doc.content), null, 2);
        made = URL.createObjectURL(new Blob([body], { type: "application/json" }));
        setRead({ url: made, bytes: body.length });
      })
      .catch(() => alive && setRead(false));
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  if (read === false) return <Failed label="This document is gone: its service was removed, or it never was." />;
  if (read === null) return <Loading label="Loading document…" />;
  const name = `${hashOf(id)}.json`;
  return <TextView key={read.url} url={read.url} file={{ staged_file: name, name, content_type: "application/json", bytes: read.bytes }} />;
}
