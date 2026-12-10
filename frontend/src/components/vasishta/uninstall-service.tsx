"use client";

// Uninstall a service from its side panel: one quiet button, one confirm.
// DELETE /api/agent/services/<name> removes the row and everything that hangs
// off it — its documents, its credential, its webhooks and their events. The
// same removal the agent's uninstall tool runs; here the confirm dialog is the
// user's approval.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Icons } from "@/lib/icons";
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

export function UninstallService({ slug }: { slug: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const uninstall = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/agent/services/${encodeURIComponent(slug)}`, { method: "DELETE" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
      toast.success(`${slug} uninstalled`, {
        description: "Its docs, credential and webhooks were removed too.",
      });
      router.push("/applications");
      router.refresh();
    } catch (e) {
      const message = e instanceof Error ? e.message : "could not uninstall the service";
      toast.error(`Couldn’t uninstall ${slug}`, { description: message });
      setBusy(false);
      setOpen(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" disabled={busy}>
          <Icons.Uninstall /> Uninstall…
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Uninstall {slug}?</AlertDialogTitle>
          <AlertDialogDescription>
            This removes its docs, saved credential and webhooks, and it no longer shows in
            search. Reinstall it to bring it back.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={busy}
            onClick={(e) => {
              e.preventDefault();
              void uninstall();
            }}
          >
            {busy ? "Uninstalling…" : "Uninstall"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
