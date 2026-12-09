"use client";

// Notifications in the rail, and their flyout. The row counts what is unread
// on the agent's server (GET /api/agent/notifications), read on mount and on a
// slow timer; clicking it opens a flyout anchored beside the row (not a modal,
// which would block the page, nor a sheet from the far edge): the unread
// messages grouped Today, Yesterday and Earlier, each read where you stand
// (it leaves with a short fade), Mark all read, and the full history one link
// away on the notifications page. Esc or a click outside closes it. A right
// click on a message marks it read, copies it, or marks them all read.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Icons } from "@/lib/icons";
import { CountBadge } from "@/components/app/count-badge";
import { Menu, copyItem } from "@/components/app/menu";
import { toast } from "sonner";
import type { NotificationRow } from "@/lib/agent";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { LocalTime } from "@/components/vasishta/local-time";
import { chatOf, markRead, seconds } from "@/components/vasishta/notifications-console";

const POLL_MS = 30_000;

async function fetchUnread(): Promise<NotificationRow[]> {
  const res = await fetch("/api/agent/notifications", { cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data?.error === "string" ? data.error : `HTTP ${res.status}`);
  return data as NotificationRow[];
}

// --- the bell ----------------------------------------------------------------

export function NotificationsBell({ wide }: { wide: boolean }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<NotificationRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The read lands in the callbacks, never in the effect itself.
  const refresh = useCallback(
    () =>
      fetchUnread()
        .then((next) => {
          setRows(next);
          setError(null);
        })
        .catch((e: unknown) => {
          setRows(null);
          setError(e instanceof Error ? e.message : "could not read the notifications");
        }),
    [],
  );

  // On mount and on the timer while the tab is visible; opening the pane
  // re-reads from its own handler.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    void refresh();
    return () => clearInterval(timer);
  }, [refresh]);
  const show = (next: boolean) => {
    setOpen(next);
    if (next) void refresh();
  };

  const count = rows?.length ?? 0;
  const label = rows ? (count === 0 ? "Nothing unread" : `${count} unread`) : "No count yet";

  // A rail row like the links around it: the icon on the rail's axis, the word
  // beside it when the rail is wide with the unread count on the right (as
  // Search shows its shortcut); collapsed, the count rides the icon.
  const trigger = (
    <Button
      variant="ghost"
      aria-label={`Notifications, ${label}`}
      className={cn(
        // Open, the row keeps a lighter wash than the current page's, so the two never read alike.
        "h-9 w-full justify-start gap-2 px-3 text-nav-small font-normal hover:bg-wash/60 hover:text-foreground data-[state=open]:bg-wash/40 data-[state=open]:text-foreground",
        count > 0 ? "text-foreground" : "text-muted-foreground",
      )}
    >
      <span className="relative flex w-5 shrink-0 justify-center">
        <Icons.Notifications className="size-4.5" aria-hidden />
        {count > 0 && !wide ? (
          <span
            aria-hidden
            className="absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 font-mono text-xs leading-none font-medium text-background tabular-nums"
          >
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
      </span>
      <span className={wide ? "flex-1 truncate text-left" : "sr-only"}>Notifications</span>
      {count > 0 && wide ? (
        <span aria-hidden>
          <CountBadge value={count} active />
        </span>
      ) : null}
    </Button>
  );

  return (
    <>
      <Popover open={open} onOpenChange={show}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>{trigger}</PopoverTrigger>
          </TooltipTrigger>
          {open ? null : <TooltipContent side="right">{wide ? label : `Notifications, ${label}`}</TooltipContent>}
        </Tooltip>
        <Inbox rows={rows} error={error} onChange={refresh} onClose={() => show(false)} />
      </Popover>
    </>
  );
}

// --- the flyout --------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;

/** Unread messages in the groups an inbox uses: Today, Yesterday, Earlier. */
function grouped(rows: NotificationRow[]): { label: string; rows: NotificationRow[] }[] {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const out = new Map<string, NotificationRow[]>();
  for (const n of rows) {
    const at = Date.parse(n.received_at);
    const label = at >= today ? "Today" : at >= today - DAY_MS ? "Yesterday" : "Earlier";
    out.set(label, [...(out.get(label) ?? []), n]);
  }
  return ["Today", "Yesterday", "Earlier"].filter((l) => out.has(l)).map((l) => ({ label: l, rows: out.get(l)! }));
}

function Inbox({
  rows,
  error,
  onChange,
  onClose,
}: {
  rows: NotificationRow[] | null;
  error: string | null;
  /** Re-reads the unread list after a write. */
  onChange: () => Promise<void>;
  onClose: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // Read ones fade out before the list re-reads, so a row never just vanishes.
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [itemError, setItemError] = useState<{ id: string; message: string } | null>(null);
  const settle = () =>
    setTimeout(() => {
      void onChange().then(() => setGone(new Set()));
      router.refresh(); // a server leaf underneath (the notifications page) re-reads
    }, 220);

  const read = async (n: NotificationRow) => {
    if (busy || gone.has(n.id)) return;
    setItemError(null);
    setGone((g) => new Set(g).add(n.id));
    try {
      await markRead(n.id);
      settle();
    } catch (e) {
      setGone((g) => {
        const next = new Set(g);
        next.delete(n.id);
        return next;
      });
      setItemError({ id: n.id, message: e instanceof Error ? e.message : "Couldn’t mark as read" });
    }
  };

  const readAll = async () => {
    if (busy || !rows || rows.length === 0) return;
    setBusy(true);
    let done = 0;
    try {
      for (const n of rows) {
        await markRead(n.id);
        done += 1;
        setGone((g) => new Set(g).add(n.id));
      }
      toast.success(`Marked ${done} ${done === 1 ? "message" : "messages"} as read`);
    } catch (e) {
      toast.error(`Marked ${done} of ${rows.length} as read`, {
        description: e instanceof Error ? e.message : "Couldn’t mark as read",
      });
    } finally {
      setBusy(false);
      settle();
    }
  };

  const left = (rows ?? []).filter((n) => !gone.has(n.id)).length;

  return (
    <PopoverContent
      side="right"
      align="start"
      sideOffset={16}
      collisionPadding={16}
      aria-label="Notifications"
      className="flex max-h-140 w-100 flex-col gap-0 overflow-hidden rounded-lg p-0 shadow-raised"
    >
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <h2 className="type-h3">Notifications</h2>
        {left > 0 ? <CountBadge value={left} active /> : null}
        {left > 0 ? (
          <Button variant="ghost" size="sm" onClick={readAll} disabled={busy} className="ml-auto text-muted-foreground">
            Mark all read
          </Button>
        ) : null}
      </div>

      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto">
        {error ? (
          <div className="grid justify-items-center gap-3 px-6 py-10 text-center">
            <p className="text-sm font-medium text-foreground">Couldn’t load your notifications.</p>
            <p className="text-ui text-muted-foreground">The agent’s server didn’t answer.</p>
            <Button variant="outline" size="sm" onClick={() => void onChange()}>
              <Icons.Retry aria-hidden /> Try again
            </Button>
          </div>
        ) : rows === null ? (
          <div className="grid gap-3 px-4 py-4" aria-busy>
            {[0, 1, 2].map((i) => (
              <div key={i} className="grid gap-2">
                <span className="placeholder-breathe h-3 w-4/5 rounded-sm bg-wash" />
                <span className="placeholder-breathe h-2.5 w-1/4 rounded-sm bg-wash" />
              </div>
            ))}
          </div>
        ) : left === 0 ? (
          <div className="rise grid justify-items-center gap-2 px-6 py-12 text-center">
            <span className="mb-1 flex size-10 items-center justify-center rounded-full bg-secondary text-muted-foreground">
              <Icons.Check className="size-5" aria-hidden />
            </span>
            <p className="text-sm font-medium text-foreground">You’re all caught up</p>
            <p className="text-ui text-muted-foreground">New messages from the agent show up here.</p>
          </div>
        ) : (
          grouped(rows).map((group) => (
            <section key={group.label} aria-label={group.label} className="py-1">
              <h3 className="label-sm px-4 pt-2 pb-1">{group.label}</h3>
              <ul>
                {group.rows.map((n, i) => (
                  <Menu
                    key={n.id}
                    label="Notification"
                    items={[
                      { label: "Mark as read", primary: true, onSelect: () => void read(n) },
                      copyItem("Copy text", n.message),
                      "rule",
                      { label: "Mark all read", onSelect: () => void readAll() },
                    ]}
                  >
                  <li
                    className={cn(
                      "group/note rise relative grid grid-cols-[8px_minmax(0,1fr)_auto] items-start gap-3 px-4 py-2 transition-[opacity,transform] duration-200 hover:bg-wash/60",
                      gone.has(n.id) && "pointer-events-none translate-x-2 opacity-0",
                    )}
                    style={{ animationDelay: `${Math.min(i * 30, 240)}ms` }}
                  >
                    <span className="mt-2 size-2 rounded-full bg-foreground" aria-hidden />
                    <span className="min-w-0">
                      <span className="line-clamp-3 text-sm leading-5 text-foreground">
                        {chatOf(n) ? (
                          <Link href={chatOf(n)!} onClick={onClose} title="Open the chat" className="hover:underline">
                            {n.message}
                          </Link>
                        ) : (
                          n.message
                        )}
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        <LocalTime seconds={seconds(n.received_at)} relative />
                      </span>
                      {itemError?.id === n.id ? <span className="mt-1 block text-ui text-danger">{itemError.message}</span> : null}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => void read(n)}
                      disabled={busy}
                      aria-label="Mark as read"
                      title="Mark as read"
                      className="text-muted-foreground transition-opacity hover:text-foreground pointer-fine:opacity-0 pointer-fine:group-hover/note:opacity-100 pointer-fine:focus-visible:opacity-100"
                    >
                      <Icons.Check aria-hidden />
                    </Button>
                  </li>
                  </Menu>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      <Link
        href="/admin/notifications"
        onClick={onClose}
        className="flex items-center justify-between border-t border-border px-4 py-3 text-ui text-muted-foreground transition-colors hover:bg-wash/60 hover:text-foreground"
      >
        See all notifications
        <Icons.ArrowRight className="size-4" aria-hidden />
      </Link>
    </PopoverContent>
  );
}
