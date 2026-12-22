"use client";

// Sandbox: the files the agent's sandbox keeps, as a file manager, inside the
// desktop's window frame (frame.tsx), which holds the filter, the order
// (newest, A to Z, largest) and the view (a grid of files, or a list with
// their columns), all in the window's address. The sandbox keeps every file in
// one folder, named by its content (world/sandbox/files.py). A click shows a
// file on the right: its kind, size, path and the app that opens it; a double
// click, or Open, opens it in that app's window (apps/media.ts), as a chat's
// own file opens; Open with offers every installed package whose app opens
// the file's type; Download saves it. A .agent file opens in the installer.
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import type { AppRow, FileRow } from "@/lib/agent";
import { fileUrl, sizeOf, viewOf } from "@/lib/files";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/app/empty-state";
import { Menu, copyItem, type MenuItem } from "@/components/app/menu";
import { FRAMES, appFor } from "../apps";
import { useOpenHref } from "../open";
import { SidePane } from "../side-pane";
import { appKeyOf } from "../window";
import { FilePicture } from "./file-picture";
import { DEFAULT_APPS, appHref, type AppView } from "./media";
import { useOpenWith } from "./open-with";

type View = "grid" | "list";

/** A kept file as this window shows it: its name, its extension, and the app its type opens in. */
type Shown = FileRow & { label: string; ext: string; view: AppView | null; app: string | null };

const SORTS: { sort: string; by: (a: Shown, b: Shown) => number }[] = [
  { sort: "new", by: () => 0 },
  { sort: "az", by: (a, b) => a.label.localeCompare(b.label) },
  { sort: "size", by: (a, b) => b.bytes - a.bytes },
];

function shown(file: FileRow): Shown {
  const label = file.name ?? file.path.slice(file.path.lastIndexOf("/") + 1);
  const dot = label.lastIndexOf(".");
  const ext = dot > 0 ? label.slice(dot + 1).toUpperCase().slice(0, 4) : "FILE";
  const found = viewOf({ content_type: file.content_type, name: label });
  const view = found && found in DEFAULT_APPS ? (found as AppView) : null;
  return { ...file, label, ext, view, app: view ? appFor(DEFAULT_APPS[view]).label : null };
}

/** The icon of the app a file opens in, in that app's colour, as the dock wears it. */
export function AppIcon({ view, className }: { view: AppView; className?: string }) {
  const href = DEFAULT_APPS[view];
  const { Icon } = appFor(href);
  return (
    <span
      data-app-icon
      data-app={appKeyOf(href)}
      data-file={view}
      aria-hidden
      className={cn("grid size-13 shrink-0 place-items-center rounded-xl bg-secondary text-muted-foreground [&_svg]:size-6", className)}
    >
      <Icon />
    </span>
  );
}

/** The app a file opens in, as a small tile in the corner of its picture. */
function AppBadge({ view }: { view: AppView }) {
  const href = DEFAULT_APPS[view];
  const { Icon } = appFor(href);
  return (
    <span data-app-icon data-app={appKeyOf(href)} className="absolute right-1 bottom-1 grid size-5 place-items-center bg-secondary text-muted-foreground [&_svg]:size-3">
      <Icon />
    </span>
  );
}

/** The page of a file no app opens, with its extension on it. */
function ExtensionIcon({ ext }: { ext: string }) {
  return (
    <span
      data-file-ext
      className="relative grid h-13 w-10.5 shrink-0 place-items-end justify-center rounded-sm bg-foreground/85 pb-2 font-mono text-xs font-bold text-background"
      aria-hidden
    >
      {ext}
    </span>
  );
}

const attachment = (f: Shown) => ({ staged_file: f.path, name: f.label, content_type: f.content_type, bytes: f.bytes });

export function SandboxBrowser({ files, apps = [] }: { files: FileRow[]; apps?: AppRow[] }) {
  const search = useSearchParams();
  const q = search?.get("q") ?? "";
  const view: View = (search?.get("view") as View | null) ?? FRAMES.sandbox!.view!;
  const sort = SORTS.find((s) => s.sort === search?.get("sort")) ?? SORTS[0]!;
  const [chosen, setChosen] = useState<string | null>(null);
  const go = useOpenHref();

  const words = q.toLowerCase().split(" ").filter(Boolean);
  const list = files
    .map(shown)
    .filter((f) => words.every((w) => f.label.toLowerCase().includes(w)))
    .sort(sort.by);
  const pick = list.find((f) => f.path === chosen) ?? null;
  const open = (f: Shown) => {
    if (f.view) go(appHref(f.view, { type: f.view, props: { path: f.path, name: f.label } }));
  };
  const openWith = useOpenWith(apps);
  const menu = (f: Shown): MenuItem[] => [
    f.app ? { label: `Open in ${f.app}`, primary: true, onSelect: () => open(f) } : { label: "Show", primary: true, onSelect: () => setChosen(f.path) },
    ...openWith({ path: f.path, name: f.label, content_type: f.content_type }),
    "rule",
    {
      label: "Download",
      onSelect: () => {
        const link = document.createElement("a");
        link.href = fileUrl(attachment(f));
        link.download = f.label;
        link.click();
      },
    },
    copyItem("Copy path", f.path),
  ];

  return (
    <SidePane
      label="Preview"
      side={
        pick ? (
          <>
            {pick.view === "Image" ? (
              // eslint-disable-next-line @next/next/no-img-element -- a kept file through the files proxy, not a build asset
              <img src={fileUrl(attachment(pick))} alt={pick.label} className="max-h-48 w-full rounded-lg bg-inset object-contain" />
            ) : null}
            <p className="font-medium break-words text-foreground">{pick.label}</p>
            <dl className="grid grid-cols-[6rem_1fr] gap-x-3 gap-y-2 text-xs">
              <dt className="text-faint">Kind</dt>
              <dd>{pick.content_type}</dd>
              <dt className="text-faint">Size</dt>
              <dd className="tabular-nums">{sizeOf(pick.bytes)}</dd>
              <dt className="text-faint">Opens in</dt>
              <dd>{pick.app ?? "No app opens this type"}</dd>
              <dt className="text-faint">Path</dt>
              <dd className="font-mono break-all">{pick.path}</dd>
            </dl>
            <div className="mt-auto flex justify-end gap-2">
              <Button variant="outline" asChild>
                <a href={fileUrl(attachment(pick))} download={pick.label}>
                  Download
                </a>
              </Button>
              {pick.app ? <Button onClick={() => open(pick)}>Open in {pick.app}</Button> : null}
            </div>
          </>
        ) : null
      }
    >
      <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-6 max-md:p-4">
        {list.length && view === "list" ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead className="text-right">Size</TableHead>
                <TableHead>Opens in</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((f) => (
                <Menu key={f.path} items={menu(f)}>
                  <TableRow
                    data-state={f.path === chosen ? "selected" : undefined}
                    onClick={() => setChosen(f.path)}
                    onDoubleClick={() => open(f)}
                    className="cursor-pointer"
                  >
                    <TableCell className="max-w-96 truncate">{f.label}</TableCell>
                    <TableCell className="text-muted-foreground">{f.content_type}</TableCell>
                    <TableCell className="text-right tabular-nums">{sizeOf(f.bytes)}</TableCell>
                    <TableCell className={f.app ? undefined : "text-faint"}>{f.app ?? "No app"}</TableCell>
                  </TableRow>
                </Menu>
              ))}
            </TableBody>
          </Table>
        ) : list.length ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">
            {list.map((f) => (
              <Menu key={f.path} items={menu(f)}>
                <Button
                  variant="ghost"
                  onClick={() => setChosen(f.path)}
                  onDoubleClick={() => open(f)}
                  aria-pressed={f.path === chosen}
                  className={cn(
                    "h-auto w-full min-w-0 flex-col justify-start gap-2 overflow-hidden rounded-lg px-2 py-2 font-normal whitespace-normal",
                    f.path === chosen && "bg-primary/15 ring-1 ring-primary/40 hover:bg-primary/15",
                  )}
                >
                  <FilePicture file={attachment(f)} view={f.view} icon={f.view ? <AppIcon view={f.view} /> : <ExtensionIcon ext={f.ext} />} badge={f.view ? <AppBadge view={f.view} /> : null} />
                  <span className="line-clamp-2 w-full text-center text-xs leading-snug break-all">{f.label}</span>
                </Button>
              </Menu>
            ))}
          </div>
        ) : (
          <EmptyState
            title={q ? "No file matches" : "No files yet"}
            description={q ? "Try fewer words." : "What the agent's tools bring in and its runs leave shows here."}
          />
        )}
      </section>
    </SidePane>
  );
}
