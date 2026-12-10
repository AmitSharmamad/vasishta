"use client";

// The memories leaf's list and its pane. A row is one memory the agent keeps:
// its first line, then its kind, how often the agent used it and when last.
// A row opens the memory in a sheet from the right (`?open=<id>`, so it is
// linkable and Back closes it): the whole body, its facts, and the one thing
// the user does with it, Forget, which confirms first. The agent writes
// memories through the chat; nothing is made or edited here. Reads are the
// server leaf's job; this owns the delete (DELETE /api/agent/memories/{id})
// and calls router.refresh() so the server re-reads. A row's right-click menu
// opens it, copies its text or id, shows its day on the Timeline, and forgets
// it after the same question.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import type { MemoryRow } from "@/lib/agent";
import { Icons } from "@/lib/icons";
import { RecordList, RecordRow } from "@/components/app/record-list";
import { copyItem, type MenuItem } from "@/components/app/menu";
import { Facts } from "@/components/app/facts";
import type { MetaItem } from "@/components/app/meta-list";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { LocalTime } from "@/components/vasishta/local-time";
import { timelineHref } from "@/components/vasishta/journey";
import { useOpenHref } from "@/components/os/open";
import { hashOfId } from "@/lib/chat-stream";

const seconds = (iso: string): number => Math.floor(Date.parse(iso) / 1000);

/** The row's one line: the memory's first line, the rest of it clamped away. */
function firstLine(body: string): string {
  return body.trim().split("\n", 1)[0] ?? "";
}

/** When the agent last used it, or never. */
function LastUsed({ m }: { m: MemoryRow }) {
  return m.last_used_at ? <LocalTime seconds={seconds(m.last_used_at)} relative /> : <span className="text-faint">never</span>;
}

const KIND_LABEL: Record<MemoryRow["kind"], string> = { fact: "Fact", procedure: "Procedure" };

/** Forget a memory for good (DELETE /api/agent/memories/{id}), saying how it went; true when it went. */
async function forget(m: MemoryRow): Promise<boolean> {
  try {
    const res = await fetch(`/api/agent/memories/${encodeURIComponent(m.id)}`, { method: "DELETE" });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
    toast.success("Memory forgotten", { description: firstLine(m.body).slice(0, 80) });
    return true;
  } catch (e) {
    const message = e instanceof Error ? e.message : "could not forget the memory";
    toast.error("Couldn’t forget this memory", { description: message });
    return false;
  }
}

const FORGET = { title: "Forget this memory?", body: "The agent won’t use it again. You can’t undo this." };

/** The memory in full, as a sheet from the right, Forget in its footer. */
function MemorySheet({ m, onClose }: { m: MemoryRow; onClose: () => void }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const forgetIt = async () => {
    if (busy) return;
    setBusy(true);
    const gone = await forget(m);
    setBusy(false);
    if (!gone) return;
    setConfirm(false);
    onClose();
    router.refresh();
  };

  // The header already says the kind, the uses and the last use.
  const facts: MetaItem[] = [
    ["Shown to the agent", `${m.shown} ${m.shown === 1 ? "time" : "times"}`],
    ["Saved", <LocalTime key="kept" seconds={seconds(m.created_at)} relative />],
    ["Updated", <LocalTime key="changed" seconds={seconds(m.updated_at)} relative />],
    ["ID", hashOfId(m.id), { mono: true }],
  ];

  return (
    <Sheet open onOpenChange={(open) => !open && !busy && onClose()}>
      <SheetContent
        side="right"
        className="w-full gap-0 bg-card sm:max-w-xl"
        // Land on the close button, never on Forget, the destructive action.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).querySelector<HTMLElement>("[data-slot=sheet-close], button[aria-label*=Close i], button:has(.sr-only)")?.focus();
        }}
      >
        {/* The body opens with its first line, so the title names the kind instead of repeating it. */}
        <SheetHeader className="gap-1 border-b border-border px-6 pt-6 pb-5">
          <SheetTitle className="pr-8 text-lg font-medium">{KIND_LABEL[m.kind]}</SheetTitle>
          <SheetDescription className="text-ui text-muted-foreground">
            Used {m.used} {m.used === 1 ? "time" : "times"} · last used <LastUsed m={m} />
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <p className="text-prose whitespace-pre-wrap text-foreground">{m.body}</p>
          <Facts items={facts} className="mt-6 sm:grid-cols-2 lg:grid-cols-2" />
        </div>
        <div className="flex items-center gap-2 border-t border-border px-6 py-3">
          <AlertDialog open={confirm} onOpenChange={setConfirm}>
            <AlertDialogTrigger asChild>
              <Button type="button" variant="ghost" size="sm" disabled={busy}>
                <Icons.Forget /> Forget…
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{FORGET.title}</AlertDialogTitle>
                <AlertDialogDescription>{FORGET.body}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  disabled={busy}
                  onClick={(e) => {
                    e.preventDefault();
                    void forgetIt();
                  }}
                >
                  {busy ? "Forgetting…" : "Forget memory"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function MemoriesConsole({
  rows,
  all,
  open,
  closeHref,
  footer,
}: {
  /** This page's rows. */
  rows: MemoryRow[];
  /** Every row, so an open id off this page still finds its memory. */
  all: MemoryRow[];
  /** The open memory's id from the URL, when one is. */
  open?: string;
  /** The list's own address, without `open`. */
  closeHref: string;
  /** The table's foot band: the count and the pager. */
  footer: React.ReactNode;
}) {
  const router = useRouter();
  const go = useOpenHref();
  const opened = open ? (all.find((m) => m.id === open) ?? null) : null;
  const openHref = (m: MemoryRow) => {
    const params = new URLSearchParams(closeHref.split("?")[1] ?? "");
    params.set("open", m.id);
    return `/memories?${params}`;
  };
  const close = () => router.replace(closeHref, { scroll: false });
  const menu = (m: MemoryRow): MenuItem[] => [
    { label: "Open", primary: true, onSelect: () => router.push(openHref(m), { scroll: false }) },
    "rule",
    copyItem("Copy text", m.body),
    copyItem("Copy id", m.id),
    "rule",
    { label: "Show in Timeline", onSelect: () => go(timelineHref(new Date(m.created_at))) },
    "rule",
    {
      label: "Forget…",
      danger: true,
      confirm: FORGET,
      onSelect: () =>
        void forget(m).then((gone) => {
          if (!gone) return;
          if (m.id === open) close();
          router.refresh();
        }),
    },
  ];

  return (
    <>
      <RecordList label="Memories" footer={footer}>
        {rows.map((m) => (
          <RecordRow
            key={m.id}
            href={openHref(m)}
            scroll={false}
            selected={m.id === open}
            menu={menu(m)}
            icon={m.kind === "fact" ? <Icons.Memory /> : <Icons.Procedure />}
            title={firstLine(m.body)}
            long
            meta={
              <>
                {m.pinned ? "Pinned rule · " : null}
                {KIND_LABEL[m.kind]} · {m.used ? `Used ${m.used} ${m.used === 1 ? "time" : "times"}, last ` : "Never used"}
                {m.used && m.last_used_at ? <LocalTime seconds={seconds(m.last_used_at)} relative /> : null}
              </>
            }
          />
        ))}
      </RecordList>
      {opened ? <MemorySheet key={opened.id} m={opened} onClose={close} /> : null}
    </>
  );
}
