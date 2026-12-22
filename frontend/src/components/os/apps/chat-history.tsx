"use client";

// The Chats app's history, down its left side as a chat app keeps it: every chat,
// latest activity first, in the rail's date groups (primary-nav.tsx byDay), with
// a filter on top and "Show more" at the foot. A click opens the chat in a tab
// (or brings its tab forward); the one in front is lit. A right click offers it
// in a new window, on the desktop, or its link. The list is read when the panel opens and again
// whenever a tab names a new chat, so what you just started shows at the top.
import { useEffect, useState } from "react";
import type { ChatList, ChatRow } from "@/lib/agent";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/app/search-field";
import { Menu, copyItem } from "@/components/app/menu";
import { byDay } from "@/components/vasishta/primary-nav";
import { chatHref } from "../links";
import { linkTo } from "../open";

const PAGE = 50;

export function ChatHistory({
  first,
  front,
  fresh,
  onOpen,
  onNewWindow,
  onDesktop,
}: {
  /** The chats the window opened with, shown until the list is read. */
  first: ChatRow[];
  /** The chat in the tab in front. */
  front: string | null;
  /** Changes when a tab names a new chat: the list is read again. */
  fresh: string;
  onOpen: (id: string) => void;
  onNewWindow: (id: string) => void;
  /** Puts a chat on the desktop; none on a plain page. */
  onDesktop?: (id: string) => void;
}) {
  const [rows, setRows] = useState(first);
  const [total, setTotal] = useState(first.length);
  const [q, setQ] = useState("");
  const [more, setMore] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(`/api/agent/chats?limit=${PAGE}`)
      .then((res) => (res.ok ? (res.json() as Promise<ChatList>) : null))
      .then((list) => {
        if (!alive || !list) return;
        setRows(list.chats);
        setTotal(list.total);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [fresh]);

  const showMore = () => {
    setMore(true);
    fetch(`/api/agent/chats?limit=${PAGE}&offset=${rows.length}`)
      .then((res) => (res.ok ? (res.json() as Promise<ChatList>) : null))
      .then((list) => {
        if (list) {
          setRows((all) => [...all, ...list.chats.filter((c) => !all.some((a) => a.id === c.id))]);
          setTotal(list.total);
        }
      })
      .catch(() => {})
      .finally(() => setMore(false));
  };

  const words = q.trim().toLowerCase();
  const shown = words ? rows.filter((r) => r.name.toLowerCase().includes(words)) : rows;
  return (
    <aside
      aria-label="Chat history"
      data-places="sidebar"
      className="flex w-56 shrink-0 flex-col bg-card shadow-[1px_0_0_0_var(--border)] max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-20 max-md:shadow-raised"
    >
      <div className="flex h-12 shrink-0 items-center px-2">
        <SearchField aria-label="Filter chats" placeholder="Filter chats" value={q} onChange={(e) => setQ(e.target.value)} wrapClassName="w-full" />
      </div>
      <nav aria-label="Chats" className="scroll-quiet flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-2">
        {byDay(shown).map((group) => (
          <section key={group.key} aria-labelledby={`history-${group.key}`} className="flex flex-col gap-1">
            <h2 id={`history-${group.key}`} className="label-sm px-2 pt-2">
              {group.label}
            </h2>
            <ul className="flex flex-col">
              {group.rows.map((row) => (
                <li key={row.id}>
                  <Menu
                    label={row.name}
                    items={[
                      { label: "Open", primary: true, onSelect: () => onOpen(row.id) },
                      { label: "Open in new window", onSelect: () => onNewWindow(row.id) },
                      ...(onDesktop ? [{ label: "Open on desktop", onSelect: () => onDesktop(row.id) }] : []),
                      "rule",
                      copyItem("Copy link", linkTo(chatHref(row.id))),
                    ]}
                  >
                    <Button
                      variant="ghost"
                      aria-current={row.id === front ? "page" : undefined}
                      onClick={() => onOpen(row.id)}
                      onAuxClick={(event) => event.button === 1 && onNewWindow(row.id)}
                      className={cn("h-8 w-full justify-start px-2 font-normal", row.id === front ? "bg-wash text-foreground" : "text-muted-foreground hover:text-foreground")}
                    >
                      <span className="truncate">{row.name || "Untitled chat"}</span>
                    </Button>
                  </Menu>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {!shown.length ? <p className="px-2 pt-2 text-ui text-muted-foreground">{words ? "No chat matches." : "No chats yet."}</p> : null}
        {!words && rows.length < total ? (
          <Button variant="ghost" size="sm" onClick={showMore} disabled={more} className="self-start text-muted-foreground">
            {more ? "Loading…" : "Show more"}
          </Button>
        ) : null}
      </nav>
    </aside>
  );
}
