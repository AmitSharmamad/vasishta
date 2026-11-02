"use client";

// The chat's history, on the chat's own name in the top bar ("Chat · New chat ▾"),
// as ChatGPT and Claude make a chat's title its switcher: New chat first, then
// the latest chats in the rail's date groups (byDay in primary-nav.tsx), this
// one lit; a click opens the chat. The list is read again on every open, so
// new chats show. A right click on a chat opens the rail's own chat menu.
import Link from "next/link";
import { useState } from "react";
import type { ChatList, ChatRow } from "@/lib/agent";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { byDay, chatItems } from "@/components/vasishta/primary-nav";
import { Menu } from "@/components/app/menu";
import { useOpenHref } from "./open";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { chatHref } from "./links";

export function HistoryMenu({
  chat,
  chats,
  label,
}: {
  chat: string | null;
  chats: ChatRow[];
  /** What the trigger says: the chat's name, as the bar names where you are. */
  label: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(chats);
  const go = useOpenHref();
  // What the chat menu opens closes the list first, as a click on its row does.
  const openHere = (href: string, fresh?: boolean) => {
    setOpen(false);
    go(href, fresh);
  };
  const onOpenChange = (to: boolean) => {
    setOpen(to);
    if (!to) return;
    fetch("/api/agent/chats?limit=24")
      .then((res) => (res.ok ? (res.json() as Promise<ChatList>) : null))
      .then((list) => list && setRows(list.chats))
      .catch(() => {});
  };
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="min-w-0 max-w-80 gap-1 rounded-lg px-2 font-medium text-foreground data-[state=open]:bg-wash"
        >
          <span className="truncate">{label}</span>
          <Icons.ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="sr-only">, your chats</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={8}
        // A chat picked from the list opens in its tab and the list closes, as a menu's pick does.
        onClick={(event) => (event.target as Element).closest("a") && setOpen(false)}
        className="flex max-h-[70vh] w-80 flex-col gap-3 overflow-y-auto rounded-xl p-2 shadow-raised scroll-quiet"
      >
        <Link
          href="/chat/new"
          onClick={() => setOpen(false)}
          className="flex items-center gap-2 rounded-md px-2 py-2 text-ui font-medium text-foreground hover:bg-wash"
        >
          <Icons.NewChat className="size-4" aria-hidden />
          New chat
        </Link>
        {rows.length ? null : (
          <p className="px-2 py-6 text-center text-ui text-muted-foreground">
            No chats yet
          </p>
        )}
        {byDay(rows).map((group) => (
          <section key={group.key} className="flex flex-col">
            <h2 className="label-sm px-2 pb-1">{group.label}</h2>
            {group.rows.map((row) => (
              <Menu key={row.id} items={chatItems(row.id, openHere)} label={row.name}>
                <Link
                  onClick={() => setOpen(false)}
                  href={chatHref(row.id)}
                  title={row.name}
                  aria-current={row.id === chat ? "page" : undefined}
                  className={cn(
                    "truncate rounded-md px-2 py-2 text-ui hover:bg-wash hover:text-wash-foreground",
                    row.id === chat
                      ? "bg-wash font-medium text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {row.name}
                </Link>
              </Menu>
            ))}
          </section>
        ))}
      </PopoverContent>
    </Popover>
  );
}
