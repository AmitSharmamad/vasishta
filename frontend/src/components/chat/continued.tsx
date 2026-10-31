"use client";

// A chat that continued another opens on a card, not a bubble: where it came
// from, the agent's brief as prose, and the results it carried, one line each
// with the pointer chip that reads back from the old chat. The old chat ends on
// one settled line saying where the work went.
import Link from "next/link";
import { Icons } from "@/lib/icons";
import { Prose } from "@/components/vasishta/markdown";
import type { Entry } from "@/lib/chat-stream";
import { PointerChip } from "./pointers";
import { ToolGlyph } from "./tool-icons";
import { Settled } from "./wait-card";

type Opening = Extract<Entry, { kind: "opening" }>;

export function OpeningCard({ entry }: { entry: Opening }) {
  return (
    <div className="rise overflow-hidden rounded-lg border border-border bg-card shadow-card">
      <div className="flex items-center gap-2 border-b border-border bg-inset/60 px-3.5 py-2 text-xs text-muted-foreground">
        <Icons.ArrowRight className="size-3 shrink-0 text-faint" aria-hidden />
        <span>Continued from</span>
        <Link href={`/chat/${encodeURIComponent(entry.chat)}`} className="font-mono text-foreground hover:underline">
          {entry.chat}
        </Link>
      </div>
      <div className="px-3.5 py-3 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0">
        <Prose source={entry.brief} size="answer" breaks />
      </div>
      {entry.pointers.length ? (
        <ul className="border-t border-border" aria-label="Carried results">
          {entry.pointers.map((row) => (
            <li key={row.pointer} className="flex min-h-8 items-center gap-2.5 px-3.5 text-ui">
              <ToolGlyph name={row.tool} className="size-3 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-foreground">{row.reason}</span>
              <PointerChip pointer={row.pointer} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function ContinuedLine({ chat }: { chat: string }) {
  return (
    <Settled tone="done">
      Continued in{" "}
      <Link href={`/chat/${encodeURIComponent(chat)}`} className="font-mono hover:underline">
        {chat}
      </Link>
    </Settled>
  );
}
