"use client";

// The library Gallery and Videos open on when no file is in the address: the
// sandbox's files of the types the app shows, inside the window frame
// (apps.ts FRAMES), which holds the places (Gallery: all, images, PDFs), the
// filter and Grid/List. Grid is thumbnails (an image itself, a video's first
// frame, a PDF's glyph); List is the shared record list. What chats opened on
// this desktop leads, under its own heading, while nothing narrows the list.
// Add files, or a drop anywhere on the window, keeps files in the sandbox as
// the composer's attachments are (POST /files), then reads the window again;
// one file added opens at once. A file opens in the same app (`?view=&item=`),
// full-bleed, with a bar to go back.
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import type { FileRow } from "@/lib/agent";
import { fileUrl, kindOf, sizeOf, type FileKind } from "@/lib/files";
import { Icons, type IconType } from "@/lib/icons";
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/app/empty-state";
import { RecordList, RecordRow } from "@/components/app/record-list";
import { DEFAULT_APPS, appHref, type AppHref, type Played } from "./media";

/** What each library shows: the kinds it lists, the input's accept list, and its words. */
type Shelf = { kinds: FileKind[]; accept: string; noun: string; empty: string };

const SHELVES: Partial<Record<AppHref, Shelf>> = {
  "/gallery": {
    kinds: ["image", "pdf"],
    accept: "image/*,application/pdf,.pdf",
    noun: "images and PDFs",
    empty: "Add an image or a PDF, or open one from a chat.",
  },
  "/videos": {
    kinds: ["video"],
    accept: "video/*,.mp4,.webm,.mov",
    noun: "videos",
    empty: "Add a video, or play one from a chat.",
  },
};

const GLYPH: Partial<Record<FileKind, IconType>> = { image: Icons.FileImage, pdf: Icons.FileText, video: Icons.FileVideo };
const VIEW: Partial<Record<FileKind, keyof typeof DEFAULT_APPS>> = { image: "Image", pdf: "Pdf", video: "Video" };

/** A kept file as a library shows it. */
type Item = { path: string; label: string; meta: string; kind: FileKind; url: string; href: string };

function itemOf(file: FileRow, app: AppHref): Item {
  const label = file.name ?? file.path.slice(file.path.lastIndexOf("/") + 1);
  const kind = kindOf({ content_type: file.content_type, name: label });
  const ext = label.includes(".") ? label.slice(label.lastIndexOf(".") + 1).toUpperCase() : "File";
  const item = JSON.stringify({ path: file.path, name: label });
  return {
    path: file.path,
    label,
    meta: `${ext} · ${sizeOf(file.bytes)}`,
    kind,
    url: fileUrl({ staged_file: file.path, name: label, content_type: file.content_type, bytes: file.bytes }),
    href: `${app}?view=${VIEW[kind] ?? ""}&item=${encodeURIComponent(item)}`,
  };
}

export function MediaLibrary({ app, files, played }: { app: AppHref; files: FileRow[]; played: Played[] }) {
  const router = useRouter();
  const search = useSearchParams();
  const shelf = SHELVES[app]!;
  const input = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(0);
  const [over, setOver] = useState(false);
  const show = search?.get("show") ?? "";
  const q = (search?.get("q") ?? "").trim().toLowerCase();
  const grid = search?.get("view") !== "list";

  const items = files
    .map((f) => itemOf(f, app))
    .filter((i) => shelf.kinds.includes(i.kind) && (!show || i.kind === show) && (!q || i.label.toLowerCase().includes(q)));
  const recent = !show && !q ? played : [];

  const add = async (picked: File[]) => {
    const fits = picked.filter((f) => shelf.kinds.includes(kindOf({ content_type: f.type, name: f.name })));
    if (fits.length < picked.length) toast(`${app === "/videos" ? "Videos" : "Gallery"} opens ${shelf.noun} only. ${picked.length - fits.length} skipped.`);
    if (!fits.length) return;
    setAdding(fits.length);
    const kept: FileRow[] = [];
    for (const file of fits) {
      const res = await fetch(`/api/agent/files?name=${encodeURIComponent(file.name)}`, {
        method: "POST",
        headers: { "content-type": file.type || "application/octet-stream" },
        body: file,
      }).catch(() => null);
      if (res?.ok) kept.push((await res.json()) as FileRow);
    }
    setAdding(0);
    if (kept.length < fits.length) toast.error(`${fits.length - kept.length} of ${fits.length} could not be added. Is the agent running?`);
    if (kept.length === 1) return router.push(itemOf({ ...kept[0]!, name: fits[0]!.name }, app).href);
    router.refresh();
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    void add([...event.dataTransfer.files]);
  };

  return (
    <div
      className="relative flex min-h-full flex-col gap-6 p-4"
      onDragOver={(event) => {
        if (![...event.dataTransfer.types].includes("Files")) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setOver(false)}
      onDrop={onDrop}
    >
      <Input
        ref={input}
        type="file"
        multiple
        hidden
        accept={shelf.accept}
        onChange={(event) => {
          void add([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
      {recent.length ? (
        <section aria-labelledby={`${app}-recent`} className="flex flex-col gap-3">
          <h2 id={`${app}-recent`} className="type-h2">
            Opened from chats
          </h2>
          <Shelf grid={grid}>
            {recent.map((p) => {
              const path = String(p.element.props.path ?? "");
              const kind = kindOf({ content_type: "", name: path });
              return (
                <Tile
                  key={p.id}
                  grid={grid}
                  item={{
                    path,
                    label: p.label,
                    meta: "From a chat",
                    kind,
                    url: fileUrl({ staged_file: path, name: p.label, content_type: "", bytes: 0 }),
                    href: appHref(p.kind, { ...p.element, props: { ...p.element.props, playing: true } }),
                  }}
                />
              );
            })}
          </Shelf>
        </section>
      ) : null}
      <section aria-labelledby={`${app}-all`} className="flex flex-col gap-3">
        <div className="flex min-h-9 items-center gap-3">
          <h2 id={`${app}-all`} className="type-h2 flex-1">
            In your sandbox <span className="font-normal text-muted-foreground">{items.length ? items.length : ""}</span>
          </h2>
          <Button
            size={adding ? "default" : "icon"}
            onClick={() => input.current?.click()}
            disabled={!!adding}
            aria-label={adding ? undefined : "Add files"}
            title={adding ? undefined : "Add files"}
            className="tap"
          >
            {adding ? <Working className="size-3.5" /> : <Icons.Add />}
            {adding ? `Adding ${adding}…` : null}
          </Button>
        </div>
        {items.length ? (
          <Shelf grid={grid}>
            {items.map((item) => (
              <Tile key={item.path} item={item} grid={grid} />
            ))}
          </Shelf>
        ) : (
          <EmptyState
            icon={GLYPH[shelf.kinds[0]!]}
            title={q || show ? "Nothing matches" : `No ${shelf.noun} yet`}
            description={q || show ? "Try fewer words, or another place." : `${shelf.empty} You can also drop files on this window.`}
          />
        )}
      </section>
      {over ? (
        <div aria-hidden className="pointer-events-none absolute inset-2 grid place-items-center rounded-xl border-2 border-dashed border-input bg-background/80">
          <p className="text-read font-medium">Drop to add to your sandbox</p>
        </div>
      ) : null}
    </div>
  );
}

function Shelf({ grid, children }: { grid: boolean; children: React.ReactNode }) {
  return grid ? (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-4">{children}</ul>
  ) : (
    <RecordList>{children}</RecordList>
  );
}

/** One file: a thumbnail card in Grid, a record row in List. */
function Tile({ item, grid }: { item: Item; grid: boolean }) {
  const router = useRouter();
  const Glyph = GLYPH[item.kind] ?? Icons.File;
  if (!grid) return <RecordRow href={item.href} icon={<Glyph />} title={item.label} meta={item.meta} />;
  return (
    <li>
      <Button
        variant="ghost"
        onClick={() => router.push(item.href)}
        title={item.meta}
        className="group/tile h-auto w-full flex-col items-stretch gap-2 p-0 text-left font-normal hover:bg-transparent"
      >
        <span className="relative grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-lg bg-inset shadow-card ring-1 ring-border transition-[box-shadow] group-hover/tile:ring-input">
          {item.kind === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.url} alt="" loading="lazy" className="size-full object-cover" />
          ) : item.kind === "video" ? (
            <>
              <video src={`${item.url}#t=0.5`} preload="metadata" muted playsInline aria-hidden className="size-full object-cover" />
              <span className="absolute grid size-10 place-items-center rounded-full bg-background/80 text-foreground shadow-raised [&_svg]:size-4">
                <Icons.Play />
              </span>
            </>
          ) : (
            <span className="flex flex-col items-center gap-2 text-muted-foreground">
              <Glyph className="size-8" />
              <span className="text-xs">PDF</span>
            </span>
          )}
        </span>
        <span className="truncate px-1 text-ui">{item.label}</span>
        <span className="hidden truncate px-1 text-xs text-muted-foreground [@media(hover:none)]:block">{item.meta}</span>
      </Button>
    </li>
  );
}
