"use client";

// The stage: what the agent made, beside the talk, on a rounded sheet. Staged files in their own
// format (PDF pages, spreadsheet grids, images, text, media) and the embeds an
// answer draws (a player, a map, a Google Doc), each opened from its card in
// the transcript. Its tabs are everything the chat has made (the shelf in
// lib/viewer.ts), so a video keeps its place while a chart opens beside it.
// The right half of a split view beside the chat, expanding to fullscreen
// for deep reading, and shrinking to a mini player that plays on every page. Its content is render/panel.tsx:
// the file or element as a one-element spec, drawn by the same renderer and
// registry as an answer.
import { useCallback, useEffect, useRef, useState } from "react";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Menu, type MenuItem } from "@/components/app/menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Attachment } from "@/lib/chat-stream";
import { fileUrl, sizeOf } from "@/lib/files";
import { cn } from "@/lib/utils";
import {
  DEFAULT_PANEL_WIDTH,
  openShelved,
  setPanelWidth,
  unshelve,
  usePanelWidth,
  useShelf,
  useViewer,
  openId,
  type Element,
  type Shelved,
} from "@/lib/viewer";
import { PanelView } from "./render/panel";
import { stageGlyph } from "./render/stage-card";

/** Split bounds: the divider drags the panel's width, double-click resets; the
 *  chat beside it (rail included) always keeps a readable column. */
const MIN_PANEL_WIDTH = 360;
const MIN_LEAF_WIDTH = 520;

function clampPanelWidth(px: number): number {
  const max = Math.max(MIN_PANEL_WIDTH + 1, window.innerWidth - MIN_LEAF_WIDTH);
  return Math.min(max, Math.max(MIN_PANEL_WIDTH, Math.round(px)));
}

export function FileViewer({
  session,
  file,
  element = null,
  view,
  label,
  generation,
  mini = false,
  onMini,
  onClose,
}: {
  session: string;
  /** The open file; null when an element is open, or nothing is. */
  file: Attachment | null;
  /** The open element (a document embed); null when a file is open. */
  element?: Element | null;
  /** The catalog component the file renders with (lib/viewer.ts). */
  view: string | null;
  /** The label an answer's component gave the file; absent, its own name. */
  label?: string;
  /** Counts the opens (lib/viewer.ts): the panel's content is keyed on it,
   *  so opening a document again reloads its frame. */
  generation?: number;
  /** Minimized: a media file shrinks to a mini player and keeps playing (the
   *  same tree restyled — the player never remounts). The viewer store owns
   *  it (lib/viewer.ts), so it survives navigation. */
  mini?: boolean;
  onMini?: (on: boolean) => void;
  onClose: () => void;
}) {
  const [full, setFull] = useState(false);
  const panelWidth = usePanelWidth();
  const [resizing, setResizing] = useState(false);
  // The mini player floats: it opens top-right under the page header — the
  // margin beside the chat's reading column — and its title bar drags it
  // anywhere in the viewport. Null is that opening spot; a drop is kept for
  // as long as the viewer stays open.
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const media = view === "Audio" || view === "Video";
  const name = label ?? file?.name ?? element?.type ?? "";
  const close = useCallback(() => {
    setFull(false);
    onClose();
  }, [onClose]);
  useEffect(() => {
    // Escape puts media away into the mini player (it plays on) and closes any
    // other file; the mini player ignores it while the chat has focus.
    if ((!file && !element) || mini) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (media && onMini) {
        setFull(false);
        onMini(true);
      } else close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [file, element, media, mini, onMini, close]);
  // While resizing, text selection would fight the drag — off until release.
  useEffect(() => {
    if (!resizing) return;
    document.body.classList.add("select-none");
    const stop = () => setResizing(false);
    window.addEventListener("pointerup", stop);
    return () => {
      document.body.classList.remove("select-none");
      window.removeEventListener("pointerup", stop);
    };
  }, [resizing]);
  if (!file && !element) return null;
  const sheet = !mini && !full;
  return (
    // Sheet: the stage as a rounded sheet inset beside the chat, as the
    // desktop's windows are, not a hard panel with a divider: the shell narrows
    // the leaf by the panel's width, and the sheet sits in that room 8px from
    // every edge (on the desktop, 8px under its 40px top bar); its left
    // edge is the resize handle. Full: the same viewer edge to edge, actual
    // fullscreen, not a floating modal. Mini: a small floating player card,
    // dragged by its title bar; the page underneath is untouched.
    <div
      ref={card}
      data-stage={sheet ? "" : undefined}
      role={full ? "dialog" : "region"}
      aria-modal={full ? true : undefined}
      aria-label={mini ? `Playing ${name}` : "Stage"}
      style={
        mini
          ? spot
            ? { left: spot.x, top: spot.y }
            : undefined
          : full
            ? undefined
            : { width: `calc(${panelWidth}px - 1rem)` }
      }
      className={cn(
        "fixed z-50 flex flex-col overflow-hidden border-border",
        sheet && "stage-in",
        mini
          ? cn(
              "w-64 max-w-[calc(100vw-2rem)] rounded-lg border bg-background shadow-raised",
              !spot && "top-20 right-4",
            )
          : full
            ? "inset-0 bg-background"
            : "top-2 right-2 bottom-2 [body:has([data-os-desktop])_&]:top-12 max-w-[calc(100%-1rem)] rounded-xl border bg-card shadow-raised",
      )}
    >
      {sheet ? (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize split"
          title="Drag to resize, double-click to reset"
          onPointerDown={(e) => {
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            setResizing(true);
          }}
          onPointerMove={(e) => {
            if (resizing && e.buttons > 0)
              setPanelWidth(clampPanelWidth(window.innerWidth - e.clientX));
          }}
          onDoubleClick={() => setPanelWidth(DEFAULT_PANEL_WIDTH)}
          className={cn(
            // The sheet's left edge: a hairline lights under the pointer. Above
            // the view's own layers (a grid's sticky columns, the PDF viewer's
            // toolbar), which would otherwise cover the edge.
            "absolute top-0 bottom-0 left-0 z-50 hidden w-1.5 cursor-ew-resize touch-none sm:block",
            "transition-colors hover:bg-border",
            resizing && "bg-foreground/60",
          )}
        />
      ) : null}
      <header
        className={cn(
          "flex shrink-0 items-center gap-1",
          mini
            ? "cursor-grab touch-none border-b border-border px-3 py-1 select-none active:cursor-grabbing"
            : "min-h-14 py-2 pr-2 pl-4",
        )}
        onPointerDown={(e) => {
          // The title bar is the handle; its buttons stay buttons.
          if (
            !mini ||
            !card.current ||
            (e.target as HTMLElement).closest("button, a")
          )
            return;
          const box = card.current.getBoundingClientRect();
          grab.current = { dx: e.clientX - box.left, dy: e.clientY - box.top };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!grab.current || !card.current) return;
          const { width, height } = card.current.getBoundingClientRect();
          setSpot({
            x: Math.min(
              Math.max(0, e.clientX - grab.current.dx),
              window.innerWidth - width,
            ),
            y: Math.min(
              Math.max(0, e.clientY - grab.current.dy),
              window.innerHeight - height,
            ),
          });
        }}
        onPointerUp={() => {
          grab.current = null;
        }}
        onPointerCancel={() => {
          grab.current = null;
        }}
      >
        {mini ? (
          <>
            <p className="min-w-0 flex-1 truncate text-sm" title={name}>
              {name}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Restore viewer"
              title="Restore viewer"
              onClick={() => onMini?.(false)}
            >
              <Icons.OpenPanel className="size-4" aria-hidden />
            </Button>
          </>
        ) : (
          <>
            {/* What is showing, in words: its title, and under it what kind of thing it is. */}
            <div className="min-w-0 flex-1">
              <p className="truncate text-ui font-medium text-foreground" title={name}>
                {name}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {[kindOf(view, file), element ? "from the answer" : null, file?.bytes ? sizeOf(file.bytes) : null]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <StageTabs session={session} />
            <StageMore
              session={session}
              file={file}
              media={media}
              full={full}
              onFull={() => setFull((f) => !f)}
              onMini={() => {
                setFull(false);
                onMini?.(true);
              }}
            />
          </>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={mini ? "Close player" : "Close the stage"}
          title={mini ? "Close player" : "Close the stage"}
          onClick={close}
          className="text-muted-foreground hover:text-foreground"
        >
          <Icons.Close className="size-4" aria-hidden />
        </Button>
      </header>
      <div key={generation} className={cn("flex min-h-0 flex-1 flex-col", !mini && "stage-swap")}>
        <PanelView session={session} file={file} element={element} view={view} label={label} />
      </div>
    </div>
  );
}

/** What kind of thing is on the stage, in a word, by the view that draws it. */
const KINDS: Record<string, string> = {
  YouTube: "YouTube video",
  Vimeo: "Vimeo video",
  Video: "Video",
  Spotify: "Spotify",
  Audio: "Audio",
  GoogleMap: "Map",
  GoogleCalendar: "Calendar",
  GoogleSheet: "Google Sheet",
  GoogleDoc: "Google Doc",
  GoogleDrive: "Drive folder",
  Spreadsheet: "Spreadsheet",
  Docx: "Word document",
  Pptx: "PowerPoint deck",
  Image: "Image",
  TextFile: "Text",
  Html: "Web page",
  Excalidraw: "Drawing",
  Pdf: "PDF",
  Diagram: "Diagram",
  Board: "Board",
};

function kindOf(view: string | null, file: Attachment | null): string {
  if (view && KINDS[view]) return KINDS[view];
  const ext = file?.name.includes(".") ? file.name.slice(file.name.lastIndexOf(".") + 1).toUpperCase() : null;
  return ext ? `${ext} file` : "Document";
}

/** The stage's quieter actions in one menu: download a file, keep media playing
 *  small, fill the screen, and take what is showing off the stage. */
function StageMore({
  session,
  file,
  media,
  full,
  onFull,
  onMini,
}: {
  session: string;
  file: Attachment | null;
  media: boolean;
  full: boolean;
  onFull: () => void;
  onMini: () => void;
}) {
  const shelf = useShelf(session);
  const current = openId(useViewer());
  const shown = shelf.find((item) => item.id === current);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="More"
          className="text-muted-foreground hover:text-foreground data-[state=open]:bg-wash"
        >
          <Icons.More className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        {file ? (
          <DropdownMenuItem asChild>
            <a href={fileUrl(file)} download={file.name}>
              <Icons.Download aria-hidden />
              Download
            </a>
          </DropdownMenuItem>
        ) : null}
        {media ? (
          <DropdownMenuItem onSelect={onMini}>
            <Icons.PictureInPicture aria-hidden />
            Picture in picture
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={onFull}>
          {full ? <Icons.Shrink aria-hidden /> : <Icons.Enlarge aria-hidden />}
          {full ? "Exit full screen" : "Full screen"}
        </DropdownMenuItem>
        {shown ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => unshelve(shown.session, shown.id)}>
              <Icons.Close aria-hidden />
              Remove from the stage
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The stage's shelf: everything this chat has made, as a small segmented row
 *  of glyphs, each named by its tooltip, the one showing lifted. Taking one
 *  off the stage is the More menu's (its card in the transcript brings it
 *  back). With one thing there is nothing to switch to, so no row. */
function StageTabs({ session }: { session: string }) {
  const shelf = useShelf(session);
  const viewer = useViewer();
  const current = openId(viewer);
  if (shelf.length < 2) return null;
  return (
    <div
      role="group"
      aria-label="Made in this chat"
      className="scroll-quiet mr-1 flex max-w-[50%] shrink-0 items-center gap-1 overflow-x-auto rounded-md bg-secondary p-1"
    >
      {shelf.map((item) => (
        <StageTab key={item.id} item={item} selected={item.id === current} />
      ))}
    </div>
  );
}

/** One tab of the shelf. A right click brings it onto the stage, downloads
 *  its file when it is one, or takes it off the stage (its card brings it back). */
function StageTab({ item, selected }: { item: Shelved; selected: boolean }) {
  const file = item.file;
  const menu: MenuItem[] = [
    { label: "Open on the stage", primary: true, onSelect: () => openShelved(item) },
    "rule",
    ...(file
      ? [
          {
            label: "Download",
            onSelect: () => {
              const link = document.createElement("a");
              link.href = fileUrl(file);
              link.download = file.name;
              link.click();
            },
          },
        ]
      : []),
    "rule",
    { label: "Remove from the stage", danger: true, onSelect: () => unshelve(item.session, item.id) },
  ];
  return (
    <Tooltip>
      <Menu label={item.label} items={menu}>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            aria-label={item.label}
            aria-current={selected ? "true" : undefined}
            onClick={() => (selected ? undefined : openShelved(item))}
            className={cn(
              "h-7 w-8 shrink-0 rounded-sm p-0 [&_svg]:size-4",
              selected ? "bg-card text-foreground shadow-card hover:bg-card" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span aria-hidden>{stageGlyph(item.view)}</span>
          </Button>
        </TooltipTrigger>
      </Menu>
      <TooltipContent side="bottom">{item.label}</TooltipContent>
    </Tooltip>
  );
}
