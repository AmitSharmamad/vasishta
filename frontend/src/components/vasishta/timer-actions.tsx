"use client";

// The two lifecycle actions a timer row offers: Stop, which keeps the row and
// its fires but arms no more, and Remove, which takes the row and its fires
// with it. Both are irreversible here, so each confirms first. On success we
// router.refresh() and the server leaf re-reads the new state. The calls go
// through /api/agent/timers/{id}; the server's own refusal surfaces as the error.
// The row's right-click menu (TimerMenu) opens it, copies it and asks the same
// two questions.
import { useRouter } from "next/navigation";
import { useState, type ReactElement } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Menu, copyItem, type MenuItem } from "@/components/app/menu";
import { copyLink } from "@/components/app/link-menu";
import { useOpenHref } from "@/components/os/open";

type Act = "stop" | "remove";

const SAYS: Record<Act, { title: string; body: string; verb: string; busy: string; done: string }> = {
  stop: {
    title: "Stop",
    body: "It won’t run again. Past runs stay, and you can ask the agent to schedule it again.",
    verb: "Stop timer",
    busy: "Stopping…",
    done: "It won’t run again.",
  },
  remove: {
    title: "Remove",
    body: "This deletes the timer, its past runs and their notifications. You can’t undo this.",
    verb: "Remove timer",
    busy: "Removing…",
    done: "Its past runs were deleted too.",
  },
};

/** Stop and Remove, each behind its question: `ask` opens one, `dialog` is drawn once beside what asks. */
function useActs(id: string, label: string) {
  const router = useRouter();
  const [open, setOpen] = useState<Act | null>(null);
  const [busy, setBusy] = useState(false);

  const act = async (what: Act) => {
    if (busy) return;
    setBusy(true);
    const path = what === "stop" ? `/api/agent/timers/${encodeURIComponent(id)}/stop` : `/api/agent/timers/${encodeURIComponent(id)}`;
    try {
      const res = await fetch(path, { method: what === "stop" ? "POST" : "DELETE" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
      toast.success(`${what === "stop" ? "Stopped" : "Removed"} ${label}`, { description: SAYS[what].done });
      setOpen(null);
      router.refresh();
    } catch (e) {
      const message = e instanceof Error ? e.message : `could not ${what} the timer`;
      toast.error(`Couldn’t ${what} ${label}`, { description: message });
    } finally {
      setBusy(false);
    }
  };

  const says = open ? SAYS[open] : null;
  const dialog = (
    <AlertDialog open={open !== null} onOpenChange={(next) => setOpen(next ? open : null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {says?.title} {label}?
          </AlertDialogTitle>
          <AlertDialogDescription>{says?.body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            disabled={busy}
            onClick={() => {
              if (open) void act(open);
            }}
          >
            {busy ? says?.busy : says?.verb}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { ask: setOpen, busy, dialog };
}

export function TimerActions({ id, label, state }: { id: string; label: string; state: string }) {
  const { ask, busy, dialog } = useActs(id, label);
  return (
    <>
      {state === "live" ? (
        <Button type="button" variant="outline" size="sm" onClick={() => ask("stop")} disabled={busy} aria-label={`Stop ${label}`}>
          Stop
        </Button>
      ) : null}
      <Button type="button" variant="ghost" size="sm" onClick={() => ask("remove")} disabled={busy} aria-label={`Remove ${label}`} className="text-muted-foreground hover:text-danger">
        Remove
      </Button>
      {dialog}
    </>
  );
}

/** A timer row's right-click menu: open it, copy it, Stop, Remove. */
export function TimerMenu({
  id,
  label,
  state,
  href,
  cron,
  children,
}: {
  id: string;
  label: string;
  state: string;
  /** The timer's own page, its fires. */
  href: string;
  /** Its schedule, the cron line as written. */
  cron: string;
  children: ReactElement;
}) {
  const open = useOpenHref();
  const { ask, dialog } = useActs(id, label);
  const items: MenuItem[] = [
    { label: "Open", primary: true, onSelect: () => open(href) },
    { label: "Open in new window", onSelect: () => open(href, true) },
    "rule",
    copyItem("Copy id", id),
    copyItem("Copy schedule", cron),
    copyLink("Copy link", href),
    "rule",
    ...(state === "live" ? [{ label: "Stop…", onSelect: () => ask("stop") }] : []),
    { label: "Remove…", danger: true, onSelect: () => ask("remove") },
  ];
  return (
    <>
      <Menu items={items} label={label}>
        {children}
      </Menu>
      {dialog}
    </>
  );
}
