"use client";

// Applications: the services installed, as folders in the Library, inside the
// desktop's window frame (frame.tsx), which holds the filter and the view (a
// grid of folders or files, or a list with their columns), all in the window's
// address. Connect… in a folder's right-click menu opens the service's panel on
// the right (`?open=`): how it is proven, its webhooks, its base URL, its
// details, Uninstall, the same panel (service-panel.tsx) the server draws into
// the window's data. A double click
// opens a service's folder (`?service=`): its
// documents, each a file named by its id. A click shows a file on the right:
// its id and its key; a double click, or Open, opens it in its default app,
// Text Editor, as any file opens (apps/media.ts).
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { Entry, ServiceRow } from "@/lib/agent";
import { hashOf } from "@/lib/chat-stream";
import { Icons } from "@/lib/icons";
import { Mark } from "@/lib/marks";
import { docHref } from "@/lib/search-url";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/app/empty-state";
import { Menu, copyItem, type MenuItem } from "@/components/app/menu";
import { FRAMES } from "../apps";
import { useOpenHref } from "../open";
import { SidePane } from "../side-pane";

type View = "grid" | "list";

/** The address of a service's folder. */
const folderHref = (service: string) => `/applications?service=${encodeURIComponent(service)}`;

export function ApplicationsApp({
  services,
  service,
  documents,
  open,
  panel,
}: {
  services: ServiceRow[];
  service: string | null;
  documents: Entry[];
  open: string | null;
  panel: ReactNode;
}) {
  if (service) return <Folder service={service} documents={documents} />;
  return <Folders services={services} open={open} panel={panel} />;
}

/** Every service installed, a folder each; the one open (`?open=`) its panel beside them. */
function Folders({ services, open, panel }: { services: ServiceRow[]; open: string | null; panel: ReactNode }) {
  const search = useSearchParams();
  const q = search?.get("q") ?? "";
  const view: View = (search?.get("view") as View | null) ?? FRAMES.applications!.view!;
  const [chosen, setChosen] = useState<string | null>(open);
  const go = useOpenHref();
  /** This window's address with a service's panel open, keeping the filter and the view. */
  const opens = (name: string) => {
    const next = new URLSearchParams(search?.toString());
    next.delete("error");
    next.set("open", name);
    return `/applications?${next.toString()}`;
  };

  const words = q.toLowerCase().split(" ").filter(Boolean);
  const list = services.filter((s) => words.every((w) => s.name.toLowerCase().includes(w)));
  const menu = (s: ServiceRow): MenuItem[] => [
    { label: "Open", primary: true, onSelect: () => go(folderHref(s.name)) },
    { label: "Connect…", onSelect: () => go(opens(s.name)) },
    "rule",
    copyItem("Copy name", s.name),
  ];

  return (
    <div className="flex h-full min-h-0">
      <section className={cn("flex min-h-0 flex-col gap-3 overflow-y-auto", panel ? "w-80 shrink-0 p-4" : "min-w-0 flex-1 p-6 max-md:p-4")}>
        {list.length && view === "list" ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Tool</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((s) => (
                <Menu key={s.name} items={menu(s)}>
                  <TableRow
                    data-state={s.name === chosen ? "selected" : undefined}
                    onClick={() => setChosen(s.name)}
                    onDoubleClick={() => go(folderHref(s.name))}
                    className="cursor-pointer"
                  >
                    <TableCell className="max-w-96">
                      <span className="flex min-w-0 items-center gap-2">
                        <Mark slug={s.name} />
                        <span className="truncate">{s.name}</span>
                      </span>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{s.config.tool}</TableCell>
                  </TableRow>
                </Menu>
              ))}
            </TableBody>
          </Table>
        ) : list.length ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">
            {list.map((s) => (
              <Menu key={s.name} items={menu(s)}>
                <Button
                  variant="ghost"
                  onClick={() => setChosen(s.name)}
                  onDoubleClick={() => go(folderHref(s.name))}
                  aria-pressed={s.name === chosen}
                  className={cn(
                    "h-auto w-full min-w-0 flex-col justify-start gap-2 overflow-hidden rounded-lg px-2 py-2 font-normal whitespace-normal",
                    s.name === chosen && "bg-primary/15 ring-1 ring-primary/40 hover:bg-primary/15",
                  )}
                >
                  <span className="relative grid h-13 w-16 shrink-0 place-items-center" aria-hidden>
                    <Icons.Folder className="size-13! text-muted-foreground" strokeWidth={1.25} />
                    <Mark slug={s.name} className="absolute bottom-2 size-4" />
                  </span>
                  <span className="line-clamp-2 w-full text-center text-xs leading-snug break-all">{s.name}</span>
                </Button>
              </Menu>
            ))}
          </div>
        ) : (
          <EmptyState
            title={q ? "No service matches" : "No services yet"}
            description={q ? "Try fewer words." : "Install a service from the Store and its folder shows here."}
          />
        )}
      </section>
      {panel}
    </div>
  );
}

/** One service's documents, a file each, named by its id. */
function Folder({ service, documents }: { service: string; documents: Entry[] }) {
  const search = useSearchParams();
  const q = search?.get("q") ?? "";
  const view: View = (search?.get("view") as View | null) ?? FRAMES.applications!.view!;
  const [chosen, setChosen] = useState<string | null>(null);
  const go = useOpenHref();

  const words = q.toLowerCase().split(" ").filter(Boolean);
  const list = documents.filter((d) => words.every((w) => `${hashOf(d.id)} ${d.key}`.toLowerCase().includes(w)));
  const pick = list.find((d) => d.id === chosen) ?? null;
  const menu = (d: Entry): MenuItem[] => [
    { label: "Open in Text Editor", primary: true, onSelect: () => go(docHref({ id: d.id })) },
    "rule",
    copyItem("Copy id", d.id),
    copyItem("Copy key", d.key),
  ];

  return (
    <SidePane
      label="Preview"
      side={
        pick ? (
          <>
            <p className="font-mono font-medium break-all text-foreground">{hashOf(pick.id)}</p>
            <dl className="grid grid-cols-[6rem_1fr] gap-x-3 gap-y-2 text-xs">
              <dt className="text-faint">Kind</dt>
              <dd>Document</dd>
              <dt className="text-faint">Service</dt>
              <dd>{service}</dd>
              <dt className="text-faint">Key</dt>
              <dd className="font-mono break-all">{pick.key}</dd>
            </dl>
            <div className="mt-auto flex justify-end gap-2">
              <Button onClick={() => go(docHref({ id: pick.id }))}>Open in Text Editor</Button>
            </div>
          </>
        ) : null
      }
    >
      <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-6 max-md:p-4">
        <nav aria-label="Folder" className="flex items-center gap-1 text-ui text-muted-foreground">
          <Button variant="ghost" size="sm" onClick={() => go("/applications")} className="-ml-2 text-muted-foreground">
            <Icons.ArrowLeft />
            Applications
          </Button>
          <span className="flex items-center gap-2 px-2 text-foreground">
            <Mark slug={service} />
            {service}
          </span>
        </nav>
        {list.length && view === "list" ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Key</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((d) => (
                <Menu key={d.id} items={menu(d)}>
                  <TableRow
                    data-state={d.id === chosen ? "selected" : undefined}
                    onClick={() => setChosen(d.id)}
                    onDoubleClick={() => go(docHref({ id: d.id }))}
                    className="cursor-pointer"
                  >
                    <TableCell className="font-mono">{hashOf(d.id)}</TableCell>
                    <TableCell className="max-w-96 truncate font-mono text-muted-foreground" title={d.key}>
                      {d.key}
                    </TableCell>
                  </TableRow>
                </Menu>
              ))}
            </TableBody>
          </Table>
        ) : list.length ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">
            {list.map((d) => (
              <Menu key={d.id} items={menu(d)}>
                <Button
                  variant="ghost"
                  onClick={() => setChosen(d.id)}
                  onDoubleClick={() => go(docHref({ id: d.id }))}
                  aria-pressed={d.id === chosen}
                  title={d.key}
                  className={cn(
                    "h-auto w-full min-w-0 flex-col justify-start gap-2 overflow-hidden rounded-lg px-2 py-2 font-normal whitespace-normal",
                    d.id === chosen && "bg-primary/15 ring-1 ring-primary/40 hover:bg-primary/15",
                  )}
                >
                  <span
                    data-file-ext
                    className="relative grid h-13 w-10.5 shrink-0 place-items-end justify-center rounded-sm bg-foreground/85 pb-2 font-mono text-xs font-bold text-background"
                    aria-hidden
                  >
                    JSON
                  </span>
                  <span className="line-clamp-2 w-full text-center font-mono text-xs leading-snug break-all">{hashOf(d.id)}</span>
                </Button>
              </Menu>
            ))}
          </div>
        ) : (
          <EmptyState
            title={q ? "No document matches" : "No documents"}
            description={q ? "Try fewer words, or part of a key." : "This service brought no documents."}
          />
        )}
      </section>
    </SidePane>
  );
}
