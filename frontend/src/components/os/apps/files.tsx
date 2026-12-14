"use client";

// Files: the agent's memories as a file manager, inside the desktop's window
// frame (frame.tsx), which holds the places (all, facts, procedures, the pinned
// rule), the filter, the order (most used, newest, A to Z) and the view (a grid
// of documents, or a list with their columns), all in the window's address.
// Here: the memories, narrowed and ordered as the address says, and on the
// right the chosen one's preview: its whole text, how often it was used, its
// pointer, and Forget, which refreshes the window. A double click, or Open in
// Text Editor, reads the memory there as markdown. A memory's right-click menu
// opens its preview or Text Editor, copies its text or id, shows its day on the
// Timeline, and forgets it after asking.
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import type { MemoryRow } from "@/lib/agent";
import { hashOfId } from "@/lib/chat-stream";
import { cn } from "@/lib/utils";
import { FRAMES } from "../apps";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/app/empty-state";
import { Menu, copyItem, type MenuItem } from "@/components/app/menu";
import { timelineHref } from "@/components/vasishta/journey";
import { useOpenHref } from "../open";
import { SidePane } from "../side-pane";
import { appHref } from "./media";

type Place = "all" | "fact" | "procedure" | "pinned";

type View = "grid" | "list";
type Sort = "used" | "new" | "az";

const SORTS: { sort: Sort; label: string; by: (a: MemoryRow, b: MemoryRow) => number }[] = [
  { sort: "used", label: "Most used", by: (a, b) => b.used - a.used },
  { sort: "new", label: "Newest", by: (a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at) },
  { sort: "az", label: "A to Z", by: (a, b) => a.body.localeCompare(b.body) },
];

const inPlace = (m: MemoryRow, place: Place) => (place === "all" ? true : place === "pinned" ? m.pinned : m.kind === place);

export function FilesBrowser({ memories }: { memories: MemoryRow[] }) {
  const router = useRouter();
  const search = useSearchParams();
  const asked = search?.get("place");
  const place: Place = asked === "fact" || asked === "procedure" || asked === "pinned" ? asked : "all";
  const q = search?.get("q") ?? "";
  const view: View = (search?.get("view") as View | null) ?? FRAMES.memories!.view!;
  const sort = SORTS.find((s) => s.sort === search?.get("sort")) ?? SORTS[0]!;
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = useOpenHref();

  const shown = memories
    .filter((m) => inPlace(m, place) && q.toLowerCase().split(/\s+/).every((w) => m.body.toLowerCase().includes(w)))
    .sort(sort.by);
  const pick = shown.find((m) => m.id === chosen) ?? null;
  const forget = async (m: MemoryRow) => {
    setBusy(true);
    const res = await fetch(`/api/agent/memories/${encodeURIComponent(m.id)}`, { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return toast.error("Couldn’t forget this memory");
    toast.success("Forgotten");
    setChosen(null);
    router.refresh();
  };
  /** The memory in Text Editor's window, read as markdown (media-app.tsx MemoryText). */
  const read = (m: MemoryRow) => go(appHref("Memory", { type: "Memory", props: { id: m.id } }));
  const menu = (m: MemoryRow): MenuItem[] => [
    { label: "Open", primary: true, onSelect: () => setChosen(m.id) },
    { label: "Open in Text Editor", onSelect: () => read(m) },
    "rule",
    copyItem("Copy text", m.body),
    copyItem("Copy id", m.id),
    "rule",
    { label: "Show in Timeline", onSelect: () => go(timelineHref(new Date(m.created_at))) },
    "rule",
    {
      label: "Forget…",
      danger: true,
      confirm: { title: "Forget this memory?", body: "The agent won’t use it again. You can’t undo this." },
      onSelect: () => void forget(m),
    },
  ];

  return (
    <SidePane
      label="Preview"
      side={
        pick ? (
          <>
            <p className="whitespace-pre-wrap text-foreground">{pick.body}</p>
            <dl className="grid grid-cols-[6rem_1fr] gap-x-3 gap-y-2 text-xs">
              <dt className="text-faint">Kind</dt>
              <dd>{pick.kind === "procedure" ? "Procedure" : "Fact"}</dd>
              <dt className="text-faint">Used</dt>
              <dd className="tabular-nums">{pick.used} times</dd>
              <dt className="text-faint">Shown</dt>
              <dd className="tabular-nums">{pick.shown} times</dd>
              <dt className="text-faint">Last used</dt>
              <dd>{pick.last_used_at ? new Date(pick.last_used_at).toLocaleString() : "Never"}</dd>
              <dt className="text-faint">Pointer</dt>
              <dd className="font-mono">memory#{hashOfId(pick.id)}</dd>
            </dl>
            <div className="mt-auto flex justify-end gap-2">
              <Button variant="destructive" disabled={busy} onClick={() => forget(pick)}>
                Forget
              </Button>
              <Button onClick={() => read(pick)}>Open in Text Editor</Button>
            </div>
          </>
        ) : null
      }
    >
      <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-6 max-md:p-4">
        {shown.length && view === "list" ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Memory</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead className="text-right">Used</TableHead>
                <TableHead>Last used</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((m) => (
                <Menu key={m.id} items={menu(m)}>
                  <TableRow data-state={m.id === chosen ? "selected" : undefined} onClick={() => setChosen(m.id)} onDoubleClick={() => read(m)} className="cursor-pointer">
                    <TableCell className="max-w-96 truncate">{m.body}</TableCell>
                    <TableCell className="text-muted-foreground">{m.kind === "procedure" ? "Procedure" : "Fact"}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.used}</TableCell>
                    <TableCell className="text-muted-foreground tabular-nums">{m.last_used_at ? new Date(m.last_used_at).toLocaleDateString() : "Never"}</TableCell>
                  </TableRow>
                </Menu>
              ))}
            </TableBody>
          </Table>
        ) : shown.length ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">
            {shown.map((m) => (
              <Menu key={m.id} items={menu(m)}>
                <Button
                  variant="ghost"
                  onClick={() => setChosen(m.id)}
                  onDoubleClick={() => read(m)}
                  aria-pressed={m.id === chosen}
                  className={cn(
                    "h-auto w-full min-w-0 flex-col justify-start gap-2 overflow-hidden rounded-lg px-2 py-2 font-normal whitespace-normal",
                    m.id === chosen && "bg-primary/15 ring-1 ring-primary/40 hover:bg-primary/15",
                  )}
                >
                  <span
                    data-file-ext
                    className={cn(
                      "relative grid h-13 w-10.5 shrink-0 place-items-end justify-center rounded-sm pb-2 font-mono text-xs font-bold",
                      m.kind === "procedure" ? "bg-paused text-background" : "bg-foreground/85 text-background",
                    )}
                    aria-hidden
                  >
                    {m.kind === "procedure" ? "PROC" : "FACT"}
                  </span>
                  <span className="line-clamp-2 w-full text-center text-xs leading-snug break-words">{m.body}</span>
                </Button>
              </Menu>
            ))}
          </div>
        ) : (
          <EmptyState title={q ? "No memory matches" : "Nothing here yet"} description={q ? "Try fewer words." : "The agent keeps what it learns here."} />
        )}
      </section>
    </SidePane>
  );
}
