"use client";

// The interactive half of the notifications leaf — one message per event,
// unread until read. Reads are the server leaf's job; this owns the one
// write (POST /api/agent/notifications/{id}/read) and calls router.refresh()
// so the server re-reads. Decisions are not taken here any more — the agent
// asks in the chat; a notification only tells.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import type { NotificationRow } from "@/lib/agent";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { EmptyState, ErrorState } from "@/components/app/empty-state";
import { PageSection } from "@/components/app/page";
import { RowList } from "@/components/app/row-list";
import { Button } from "@/components/ui/button";
import { LocalTime } from "@/components/vasishta/local-time";

/** The event's arrival as the unix seconds LocalTime reads. */
export const seconds = (iso: string): number => Math.floor(Date.parse(iso) / 1000);

/** The chat a notification's event went to; null when its outcome was no chat's. */
export const chatOf = (n: NotificationRow): string | null => (n.chat ? `/chat/${n.chat}` : null);

/** Where a notification came from, as an app's icon: the clock's timer, the chat it ended in, or a webhook. */
export function SourceIcon({ note, className }: { note: NotificationRow; className?: string }) {
  const { app, Icon } = note.timer_id
    ? { app: "clock", Icon: Icons.Timer }
    : note.chat
      ? { app: "chats", Icon: Icons.Chat }
      : { app: "webhooks", Icon: Icons.Webhook };
  return (
    <span data-app-icon data-app={app} aria-hidden className={cn("grid size-7 shrink-0 place-items-center rounded-md bg-secondary text-muted-foreground [&_svg]:size-4", className)}>
      <Icon />
    </span>
  );
}

export async function markRead(id: string): Promise<void> {
  const res = await fetch(`/api/agent/notifications/${encodeURIComponent(id)}/read`, { method: "POST" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
}

/** The message; one a chat ended with is that chat's link, cut short since the chat has it whole. */
function Message({ n, className }: { n: NotificationRow; className: string }) {
  const chat = chatOf(n);
  if (!chat) return <p className={className}>{n.message}</p>;
  return (
    <p className={className}>
      <Link href={chat} title="Open the chat" className="line-clamp-3 hover:underline">
        {n.message}
      </Link>
    </p>
  );
}

// --- the unread row ----------------------------------------------------------

function UnreadRow({
  n,
  busy,
  error,
  onRead,
}: {
  n: NotificationRow;
  busy: boolean;
  error: string | null;
  onRead: () => void;
}) {
  return (
    <li className="px-4 py-3 transition-colors hover:bg-wash">
      <div className="flex items-start gap-4 max-md:flex-wrap">
        <SourceIcon note={n} />
        <div className="min-w-0 flex-1">
          <Message n={n} className="text-sm text-foreground" />
          {error ? <p className="mt-1 text-ui break-words text-danger">{error}</p> : null}
        </div>
        <div className="flex shrink-0 items-center gap-2 max-md:w-full max-md:flex-wrap max-md:justify-end">
          <LocalTime seconds={seconds(n.received_at)} relative className="text-ui text-muted-foreground" />
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={onRead}
            disabled={busy}
            aria-label="Mark as read"
            title="Mark as read"
          >
            <Icons.Check className="size-4" aria-hidden />
          </Button>
        </div>
      </div>
    </li>
  );
}

// --- the read log ------------------------------------------------------------

function HistoryRow({ n }: { n: NotificationRow }) {
  return (
    <li className="flex items-center gap-4 px-4 py-2 transition-colors hover:bg-wash max-md:flex-wrap max-md:gap-x-3 max-md:gap-y-1">
      <SourceIcon note={n} />
      <Message n={n} className="min-w-0 flex-1 truncate text-sm text-foreground max-md:line-clamp-2 max-md:whitespace-normal" />
      <LocalTime
        seconds={seconds(n.received_at)}
        relative
        className="w-20 shrink-0 text-right text-ui text-muted-foreground max-md:w-auto max-md:text-left"
      />
    </li>
  );
}

// --- the console ------------------------------------------------------------

type Filter = "all" | "unread" | "read";

export function NotificationsConsole({
  unread,
  history,
  historyTruncated,
  filter,
  note,
}: {
  unread: NotificationRow[];
  history: NotificationRow[];
  historyTruncated: boolean;
  filter: Filter;
  note?: string | null;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{ id: string; message: string } | null>(null);

  const read = async (n: NotificationRow) => {
    if (busyId != null) return;
    setBusyId(n.id);
    setActionError(null);
    try {
      await markRead(n.id);
      toast.success("Marked as read", { description: n.message });
      router.refresh();
    } catch (e) {
      const message = e instanceof Error ? e.message : "could not mark as read";
      setActionError({ id: n.id, message });
      toast.error("Couldn’t mark as read", { description: message });
    } finally {
      setBusyId(null);
    }
  };

  const readAll = async () => {
    if (busyId != null || unread.length === 0) return;
    setBusyId("all");
    setActionError(null);
    let done = 0;
    try {
      for (const n of unread) {
        await markRead(n.id);
        done += 1;
      }
      toast.success(`Marked ${done} ${done === 1 ? "message" : "messages"} as read`);
    } catch (e) {
      const message = e instanceof Error ? e.message : "could not mark as read";
      toast.error(`Marked ${done} of ${unread.length} as read`, { description: message });
    } finally {
      setBusyId(null);
      router.refresh();
    }
  };

  if (note) {
    return <ErrorState title="Couldn’t load your notifications." message={note} />;
  }
  const showUnread = filter !== "read";
  const showHistory = filter !== "unread";

  return (
    <>
      {showUnread ? (
        <PageSection
          title="Unread"
          actions={
            unread.length > 0 ? (
              <Button type="button" size="icon-sm" variant="ghost" onClick={readAll} disabled={busyId != null} aria-label="Mark all read" title="Mark all read" className="tap">
                <Icons.ReadAll aria-hidden />
              </Button>
            ) : undefined
          }
        >
          {unread.length === 0 ? (
            <EmptyState
              title="Nothing unread"
              description="New messages from the agent show up here."
            />
          ) : (
            <RowList>
              {unread.map((n) => (
                <UnreadRow
                  key={n.id}
                  n={n}
                  busy={busyId === n.id || busyId === "all"}
                  error={actionError?.id === n.id ? actionError.message : null}
                  onRead={() => read(n)}
                />
              ))}
            </RowList>
          )}
        </PageSection>
      ) : null}

      {showHistory ? (
        <PageSection title="Read" description={historyTruncated ? `Showing the latest ${history.length}.` : undefined}>
          {history.length === 0 ? (
            <EmptyState title="No read messages yet" />
          ) : (
            <RowList>
              {history.map((n) => (
                <HistoryRow key={n.id} n={n} />
              ))}
            </RowList>
          )}
        </PageSection>
      ) : null}
    </>
  );
}
