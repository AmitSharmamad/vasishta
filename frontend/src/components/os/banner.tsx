"use client";

// What the desktop raises on its own. The banner: a notification that arrives
// while you work slides in under the top bar for a few seconds (Open, Dismiss)
// and stays in the clock menu; one a timer fired is the Clock's, named so, and
// stays until dismissed, its Open going to that timer; one a chat ended with opens that chat; the ones already unread when the desktop opened
// are not raised again. And whether the chat on the ground is waiting on you:
// a live wait card in the console (it wears `.gate-arrive` until answered),
// so the top bar can say so from anywhere and bring you to it.
import { useEffect, useRef, useState, type RefObject } from "react";
import { unread } from "@/app/os/actions";
import type { NotificationRow } from "@/lib/agent";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { chatOf } from "@/components/vasishta/notifications-console";

/** How often the desktop asks for new notifications. */
const POLL_MS = 20_000;
/** How long a banner stays before it folds into the clock menu. */
const SHOWN_MS = 8_000;

export function Banner({ onOpen }: { onOpen: (href: string) => void }) {
  const seen = useRef<Set<string> | null>(null);
  const [note, setNote] = useState<NotificationRow | null>(null);

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      const rows = await unread().catch(() => []);
      if (!alive) return;
      if (seen.current === null) {
        seen.current = new Set(rows.map((r) => r.id));
        return;
      }
      const fresh = rows.find((r) => !seen.current!.has(r.id));
      rows.forEach((r) => seen.current!.add(r.id));
      if (fresh) setNote(fresh);
    };
    void poll();
    const timer = setInterval(poll, POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!note || note.timer_id) return;
    const timer = setTimeout(() => setNote(null), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [note]);

  if (!note) return null;
  return (
    <div
      role="status"
      className="absolute top-3 left-1/2 z-50 flex w-[26rem] -translate-x-1/2 gap-3 rounded-xl border border-border bg-popover p-3 shadow-raised transition-[opacity,translate] duration-200 starting:-translate-y-2 starting:opacity-0 motion-reduce:transition-none"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground">
        {note.timer_id ? <Icons.Timer /> : <Icons.Notifications />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {note.timer_id ? <p className="type-h4">Clock</p> : null}
        <p className="line-clamp-3 text-ui">{note.message}</p>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => setNote(null)}>
            Dismiss
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setNote(null);
              onOpen(chatOf(note) ?? (note.timer_id ? `/clock/${note.timer_id}` : "/admin/notifications"));
            }}
          >
            Open
          </Button>
        </div>
      </div>
      <span className="text-xs text-faint">now</span>
    </div>
  );
}

/** The chat's live wait card under `root`, while there is one. */
export function useWaiting(root: RefObject<HTMLElement | null>): HTMLElement | null {
  const [card, setCard] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const at = root.current;
    if (!at) return;
    const look = () => setCard(at.querySelector<HTMLElement>(".gate-arrive"));
    look();
    const watch = new MutationObserver(look);
    watch.observe(at, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
    return () => watch.disconnect();
  }, [root]);
  return card;
}

/** Whether the chat on the ground has a turn in flight: the console's glow
 *  wears `data-turn="running"` while it does. */
export function useWorking(root: RefObject<HTMLElement | null>): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const at = root.current;
    if (!at) return;
    const look = () => setOn(at.querySelector('[data-turn="running"]') !== null);
    look();
    const watch = new MutationObserver(look);
    watch.observe(at, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-turn"] });
    return () => watch.disconnect();
  }, [root]);
  return on;
}

/** The top bar's quiet word while the agent works on the chat: a white dot
 *  that breathes. White is the agent's ink; saffron stays for what waits on you. */
export function WorkingPill({ ground, onShow }: { ground: RefObject<HTMLElement | null>; onShow: () => void }) {
  const working = useWorking(ground);
  if (!working) return null;
  return (
    <Button variant="ghost" size="sm" onClick={onShow} className="rise ml-1 h-7 shrink-0 gap-2 rounded-full border border-border px-3 text-foreground">
      <span className="run-breathe size-1.5 rounded-full bg-foreground" aria-hidden />
      Working
    </Button>
  );
}
