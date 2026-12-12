"use client";

// The chats this one forked, beside it as tmux keeps panes. Each forked chat is drawn as a
// chat with no input bar, since the chat that forked it runs it, through tell and stop. The
// status line at the foot names this chat and every chat under it with its state; a click
// there zooms one to the whole width, and This chat comes back. Which chats: the ones this
// chat's own fork, join and stop calls name, and the ones running now under it, as GET /ps
// sends them (lib/processes.ts). A pane closes once a join or a stop has taken its chat.
import Link from "next/link";
import type { ReactNode } from "react";
import { Icons } from "@/lib/icons";
import { hashOf, pointerOf, type Entry } from "@/lib/chat-stream";
import type { ProcessRow } from "@/lib/agent-stream";
import { stateWord } from "@/lib/status";
import { cn } from "@/lib/utils";
import { State } from "@/components/app/state";
import { Button } from "@/components/ui/button";

/** A chat under this one: how deep, where it stands, and whether its pane is still open. */
export type Fork = { chat: string; depth: number; state: string; open: boolean };

/** How many characters of a chat's id the panes and the status line show. */
const SHORT = 8;

function bodyOf(result: string): unknown {
  try {
    return JSON.parse(pointerOf(result).body);
  } catch {
    return null;
  }
}

function recordOf(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** Whether a fork's result says its chat still runs: a fork not waited on answers so at once. */
export function forkRuns(result: string): boolean {
  const state = recordOf(bodyOf(result))?.state;
  return state === "running" || state === "waiting on the user";
}

/** The chats this one forked by its own calls, each as the last of its calls left it. */
function called(entries: Entry[]): Map<string, Fork> {
  const known = new Map<string, Fork>();
  const put = (chat: unknown, state: string, open: boolean) => {
    if (typeof chat !== "string") return;
    const id = hashOf(chat);
    known.set(id, { chat: id, depth: 1, state, open });
  };
  for (const entry of entries) {
    if (entry.kind !== "tool" || entry.result === undefined) continue;
    const body = bodyOf(entry.result);
    const record = recordOf(body);
    if (entry.name === "fork" && record) put(record.chat, String(record.state ?? ""), true);
    if (entry.name === "join" && Array.isArray(body)) for (const row of body) put(recordOf(row)?.chat, String(recordOf(row)?.state ?? ""), false);
    if (entry.name === "stop" && Array.isArray(record?.chats)) for (const chat of record.chats as unknown[]) put(chat, "stopped", false);
  }
  return known;
}

/** Every chat under this one: the ones its calls name, then the ones running now under it, deepest last. */
export function forksOf(chat: string, entries: Entry[], running: ProcessRow[]): Fork[] {
  const known = called(entries);
  const under = new Map<string, ProcessRow[]>();
  for (const row of running) if (row.parent) under.set(hashOf(row.parent), [...(under.get(hashOf(row.parent)) ?? []), row]);
  const walk = (parent: string, depth: number) => {
    for (const row of under.get(parent) ?? []) {
      const id = hashOf(row.chat);
      known.set(id, { chat: id, depth, state: "running", open: known.get(id)?.open ?? true });
      walk(id, depth + 1);
    }
  };
  walk(chat, 1);
  return [...known.values()];
}

/** The panes: beside the talk, every open fork stacked; zoomed, the one chat alone. Each chat
 *  is drawn once and kept, so zooming moves the view it has, still following its turn. */
export function ForkPanes({
  forks,
  zoom,
  side,
  pane,
  onZoom,
}: {
  forks: Fork[];
  zoom: string | null;
  side: boolean;
  pane: (chat: string) => ReactNode;
  onZoom: (chat: string | null) => void;
}) {
  const shown = forks.filter((fork) => (side && fork.open) || fork.chat === zoom);
  if (!shown.length) return null;
  return (
    <div className={cn("flex min-h-0 min-w-0 flex-col", zoom ? "flex-1" : "w-[45%] shrink-0 border-l border-border")}>
      {shown.map((fork) => (
        <section
          key={fork.chat}
          aria-label={`Forked chat ${fork.chat}`}
          className={cn("flex min-h-0 flex-1 flex-col border-t border-border first:border-t-0", zoom && zoom !== fork.chat && "hidden")}
        >
          <PaneBar fork={fork} n={forks.indexOf(fork) + 1} zoomed={zoom === fork.chat} onZoom={() => onZoom(zoom === fork.chat ? null : fork.chat)} />
          <div className="flex min-h-0 flex-1 flex-col">{pane(fork.chat)}</div>
        </section>
      ))}
    </div>
  );
}

/** A pane's bar: its number on the status line, its chat, where it stands, zoom and open in a tab. */
export function PaneBar({ fork, n, onZoom, zoomed = false }: { fork: Fork; n: number; onZoom: () => void; zoomed?: boolean }) {
  return (
    <div className="flex h-8 shrink-0 items-center gap-2 border-b border-border bg-inset/60 px-3 text-xs text-muted-foreground">
      <span className="tabular-nums text-faint">{n}</span>
      <Link href={`/chat/${encodeURIComponent(fork.chat)}`} title="Open in a tab" className="font-mono text-foreground hover:underline">
        chat#{fork.chat.slice(0, SHORT)}
      </Link>
      <State state={fork.state} label={stateWord(fork.state)} className="text-xs" />
      <span className="flex-1" />
      <Button variant="ghost" size="icon-xs" onClick={onZoom} aria-label={zoomed ? "Back to this chat" : "Zoom to the whole width"} className="text-muted-foreground">
        {zoomed ? <Icons.Shrink aria-hidden /> : <Icons.Enlarge aria-hidden />}
      </Button>
    </div>
  );
}

/** The status line: this chat, then every chat under it with its state; the one in view marked. */
export function StatusLine({ chat, forks, zoom, onZoom }: { chat: string; forks: Fork[]; zoom: string | null; onZoom: (chat: string | null) => void }) {
  return (
    <nav aria-label="Chats under this one" className="flex h-8 shrink-0 items-center gap-1 overflow-x-auto border-t border-border bg-inset px-2 text-xs">
      <Item current={zoom === null} onClick={() => onZoom(null)}>
        <span className="tabular-nums text-faint">0</span>
        <span>This chat</span>
        <span className="font-mono text-faint">#{chat.slice(0, SHORT)}</span>
      </Item>
      {forks.map((fork, i) => (
        <Item key={fork.chat} current={zoom === fork.chat} onClick={() => onZoom(zoom === fork.chat ? null : fork.chat)}>
          <span className="tabular-nums text-faint">{i + 1}</span>
          {fork.depth > 1 ? <span className="text-faint">{"└".padStart(fork.depth - 1, " ")}</span> : null}
          <span className="font-mono">chat#{fork.chat.slice(0, SHORT)}</span>
          <State state={fork.state} label={stateWord(fork.state)} className={cn("text-xs", fork.open ? "" : "text-muted-foreground")} />
        </Item>
      ))}
    </nav>
  );
}

function Item({ current, onClick, children }: { current: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Button
      variant="ghost"
      size="xs"
      onClick={onClick}
      aria-current={current ? "true" : undefined}
      className={cn("h-6 shrink-0 gap-2 px-2 font-normal", current ? "bg-background text-foreground shadow-card" : "text-muted-foreground")}
    >
      {children}
    </Button>
  );
}
