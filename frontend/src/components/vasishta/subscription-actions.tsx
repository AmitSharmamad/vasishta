"use client";

// The one lifecycle action a webhook row offers: Stop. A stopped webhook keeps
// its row and its events but takes nothing more; the vendor's own registration
// is the agent's to undo. Irreversible here, so it confirms first. On success
// we router.refresh() and the server leaf re-reads the new state. The POST
// goes through /api/agent/webhooks/{id}/stop; the server's own refusal
// surfaces as the error. The row's right-click menu (WebhookMenu) opens it,
// copies it, opens its service and asks the same Stop question.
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
import { serviceHref } from "@/lib/gate";

/** Only a webhook still taking events can be stopped. */
const stoppable = (state: string) => state === "live" || state === "pending_handshake";

/** Stop, behind its question: `ask` opens the question, `dialog` is drawn once beside what asks. */
function useStop(id: string, label: string) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const stop = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/agent/webhooks/${encodeURIComponent(id)}/stop`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
      toast.success(`Stopped ${label}`, { description: "It won’t take new events." });
      setOpen(false);
      router.refresh();
    } catch (e) {
      const message = e instanceof Error ? e.message : "could not stop the webhook";
      toast.error(`Couldn’t stop ${label}`, { description: message });
    } finally {
      setBusy(false);
    }
  };

  const dialog = (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Stop {label}?</AlertDialogTitle>
          <AlertDialogDescription>
            New events will be turned away. Past events stay, and you can ask the agent to
            listen again.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            disabled={busy}
            onClick={() => {
              void stop();
            }}
          >
            {busy ? "Stopping…" : "Stop webhook"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { ask: () => setOpen(true), busy, dialog };
}

export function SubscriptionActions({ id, label, state }: { id: string; label: string; state: string }) {
  const { ask, busy, dialog } = useStop(id, label);
  if (!stoppable(state)) return null;
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={ask} disabled={busy} aria-label={`Stop ${label}`}>
        Stop
      </Button>
      {dialog}
    </>
  );
}

/** A webhook row's right-click menu: open it, copy it, open its service, Stop. */
export function WebhookMenu({
  id,
  label,
  state,
  href,
  service,
  children,
}: {
  id: string;
  label: string;
  state: string;
  /** The webhook's own page, its events. */
  href: string;
  /** The service it listens to, when known. */
  service?: string;
  children: ReactElement;
}) {
  const open = useOpenHref();
  const { ask, dialog } = useStop(id, label);
  const items: MenuItem[] = [
    { label: "Open", primary: true, onSelect: () => open(href) },
    { label: "Open in new window", onSelect: () => open(href, true) },
    "rule",
    copyItem("Copy id", id),
    copyLink("Copy link", href),
    "rule",
    ...(service ? [{ label: "Open its service", onSelect: () => open(serviceHref(service)) }] : []),
    "rule",
    ...(stoppable(state) ? [{ label: "Stop…", danger: true, onSelect: ask }] : []),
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
