"use client";

// What the desktop shows when no window is in front of it: the way back into a
// conversation, since Chats is an app of its own now and the desktop no longer
// holds a chat. One box to ask (Enter opens Chats in a new tab and sends it),
// and the three latest chats to pick up. It steps aside as soon as a window is
// shown, and never covers one. Its recent chats are read again each time it shows.
import { useEffect, useState } from "react";
import type { ChatList, ChatRow } from "@/lib/agent";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";

export function DesktopHome({ chats, onAsk, onChat }: { chats: ChatRow[]; onAsk: (text: string) => void; onChat: (id: string) => void }) {
  const [text, setText] = useState("");
  // Read again each time the desktop shows, so a chat started since (or a list the server
  // missed when the desktop first loaded) is there; the desktop's own list stands meanwhile.
  const [rows, setRows] = useState(chats);
  useEffect(() => {
    let alive = true;
    fetch("/api/agent/chats?limit=3")
      .then((res) => (res.ok ? (res.json() as Promise<ChatList>) : null))
      .then((list) => alive && list && setRows(list.chats))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const recent = rows.slice(0, 3);
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center p-6 max-md:p-4">
      <div className="pointer-events-auto flex w-full max-w-xl flex-col gap-6" onPointerDown={(event) => event.stopPropagation()}>
        <h1 className="type-h1 text-center">What should we do?</h1>
        <form
          role="search"
          aria-label="Ask Vasishta"
          onSubmit={(event) => {
            event.preventDefault();
            const asked = text.trim();
            if (!asked) return;
            setText("");
            onAsk(asked);
          }}
          className="relative"
        >
          <Icons.Chat className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            aria-label="Ask Vasishta"
            placeholder="Ask Vasishta"
            value={text}
            onChange={(event) => setText(event.target.value)}
            autoComplete="off"
            className="h-11 rounded-full bg-field/90 pr-24 pl-11 text-read shadow-raised"
          />
          <span className="pointer-events-none absolute top-1/2 right-4 flex -translate-y-1/2 items-center gap-1 text-xs text-muted-foreground max-sm:hidden">
            <Kbd>Enter</Kbd> to send
          </span>
        </form>
        {recent.length ? (
          <section aria-labelledby="desktop-recent" className="flex flex-col gap-2">
            <h2 id="desktop-recent" className="label-sm px-2">
              Pick up where you left off
            </h2>
            <ul className="flex flex-col gap-1">
              {recent.map((row) => (
                <li key={row.id}>
                  <Button variant="ghost" onClick={() => onChat(row.id)} className="h-10 w-full justify-start gap-3 rounded-lg px-3 font-normal text-foreground">
                    <Icons.Chat className="text-muted-foreground" aria-hidden />
                    <span className="truncate">{row.name}</span>
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
