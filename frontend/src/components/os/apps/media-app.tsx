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
// YouTube is the player alone: the video a chat played, centred on the
// window's ground, and nothing else. Maps has one box on top, where a place
// or a route like "Amsterdam to Schiphol" shows at once (the keyless map needs
// no service), and the places shown on this desktop under it when no map is open.
// Preview, Text Editor, Spreadsheet and Excalidraw open a chat's file with the
// side pane's own view for its type.
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import type { FileRow, MemoryRow, Rendered } from "@/lib/agent";
import { hashOf, hashOfId } from "@/lib/chat-stream";
import { fileUrl } from "@/lib/files";
import { Icons, type IconType } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GoogleMapEmbed, YouTubeEmbed } from "@/components/chat/render/embeds";
import { FILES, VideoFile, type Props as FileProps } from "@/components/chat/render/files";
import type { GoogleMapProps } from "@/components/chat/render/embeds/google-maps";
import { RenderPlace, RenderSession } from "@/components/chat/render/session";
import { TextView } from "@/components/chat/text-view";
import { Failed, Loading } from "@/components/chat/viewer-status";
import { appFor } from "../apps";
import { chatHref } from "../links";
import { MediaLibrary } from "./library";
import { MusicApp } from "./music";
import { DEFAULT_APPS, appHref, usePlayed, type AppHref, type Played } from "./media";

export function MediaApp({ app, files = [] }: { app: AppHref; files?: FileRow[] }) {
  const search = useSearchParams();
  const raw = search?.get("item") ?? null;
  const props = parsed(raw);
  if (app === "/music") return <MusicApp raw={raw} props={props} files={files} />;
  if (app === "/videos") return <Videos raw={raw} props={props} files={files} />;
  if (app === "/preview") return <Previewer raw={raw} props={props} files={files} view={search?.get("view") ?? null} />;
  if (app === "/maps") return <Maps raw={raw} props={props} />;
  if (app !== "/youtube") return <FileApp app={app} view={search?.get("view") ?? null} raw={raw} props={props} />;
  return props ? (
    <Staged raw={raw!}>
      <YouTubeEmbed url={String(props.url ?? "")} title={props.title as string | undefined} start={props.start as number | undefined} />
    </Staged>
  ) : (
    <p className="grid h-full place-items-center bg-inset text-ui text-muted-foreground">Nothing playing. A video a chat plays opens here.</p>
  );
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

/** Preview: the library when nothing is open, else the image or PDF full-bleed under its bar. */
function Previewer({ raw, props, files, view }: { raw: string | null; props: Record<string, unknown> | null; files: FileRow[]; view: string | null }) {
  const played = usePlayed("/preview");
  const Draw = view ? FILES[view] : undefined;
  if (!props || !Draw) return <MediaLibrary app="/preview" files={files} played={played} />;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ViewerBar app="/preview" props={props} played={played} />
      <Staged raw={raw!}>
        <Draw {...(props as FileProps)} />
      </Staged>
    </div>
  );
}

/** Over an open file: back to the library, the file's name, the chat it came from, and Download. */
function ViewerBar({ app, props, played }: { app: AppHref; props: Record<string, unknown>; played: Played[] }) {
  const router = useRouter();
  const source = played.find((p) => p.element.props.path === props.path);
  const path = String(props.path ?? "");
  const name = source?.label ?? String(props.name ?? path.slice(path.lastIndexOf("/") + 1));
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 px-2 shadow-[inset_0_-1px_0_0_var(--border)]">
      <Button variant="ghost" size="sm" onClick={() => router.push(app)} className="text-muted-foreground">
        <Icons.ChevronLeft />
        Library
      </Button>
      <span className="min-w-0 flex-1 truncate text-center text-ui font-medium">{name}</span>
      {source ? (
        <Button variant="ghost" size="sm" onClick={() => router.push(chatHref(source.session))} className="text-muted-foreground">
          <Icons.Chat />
          Open chat
        </Button>
      ) : null}
      <Button variant="ghost" size="sm" asChild className="text-muted-foreground">
        <a href={fileUrl({ staged_file: path, name, content_type: "", bytes: 0 })} download={name}>
          <Icons.Download />
          Download
        </a>
      </Button>
    </div>
  );
}

/** Excalidraw: the .excalidraw file in the address on its canvas, and the ones shown on this desktop when none is open. */
/** Preview, Text Editor, Spreadsheet and Excalidraw: the file in the address drawn by the
 *  side pane's own view for its type, and the files opened here when none is. */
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
  if (props && Draw) {
    return (
      <Staged raw={raw!}>
        <Draw {...(props as FileProps)} />
      </Staged>
    );
  }
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto p-4">
      <p className="text-xs text-faint">Opened on this desktop</p>
      {played.length ? null : <p className="text-ui text-muted-foreground">A file a chat opens in {label} shows here.</p>}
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

function Maps({ raw, props }: { raw: string | null; props: Record<string, unknown> | null }) {
  const router = useRouter();
  const played = usePlayed("/maps");
  const [typed, setTyped] = useState("");
  const source = played.find((p) => JSON.stringify(p.element.props) === raw);
  const at = (p: Record<string, unknown>) => `${DEFAULT_APPS.GoogleMap}?item=${encodeURIComponent(JSON.stringify(p))}`;
  const submit = () => {
    const words = typed.trim();
    if (!words) return;
    setTyped("");
    const [from, to] = words.split(/\s+to\s+/i);
    router.push(at(to ? { origin: from, destination: to } : { query: words }));
  };
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-3 px-4 py-2 shadow-[inset_0_-1px_0_0_var(--border)]">
        <form
          className="flex w-full max-w-2xl items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <span className="relative flex-1">
            <Icons.Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <Input
              aria-label="A place, an address, or a route"
              placeholder="A place, an address, or a route like Amsterdam to Schiphol"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className="h-9 rounded-full pl-10"
            />
          </span>
          <Button type="submit" disabled={!typed.trim()} className="h-9 rounded-full px-5">
            Show
          </Button>
        </form>
        <span className="flex-1" />
        {source ? (
          <Button variant="ghost" size="sm" onClick={() => router.push(chatHref(source.session))} className="text-muted-foreground">
            <Icons.Chat />
            Open chat
          </Button>
        ) : null}
      </div>
      {props ? (
        <div className="min-h-0 flex-1">
          <Staged raw={raw!}>
            <GoogleMapEmbed {...(props as GoogleMapProps)} />
          </Staged>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-4">
          <p className="text-xs text-faint">Shown on this desktop</p>
          {played.length ? null : <p className="text-ui text-muted-foreground">Places and routes a chat shows open here.</p>}
          {played.map((p) => (
            <Button
              key={p.id}
              variant="ghost"
              onClick={() => router.push(at(p.element.props))}
              className={cn("h-auto justify-start gap-3 rounded-lg p-2 text-left font-normal whitespace-normal")}
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground">
                <Icons.Map />
              </span>
              <span className="line-clamp-2 text-ui">{p.label}</span>
            </Button>
          ))}
        </div>
      )}
    </div>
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
