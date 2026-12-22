"use client";

// System Monitor: what runs right now, and only that. Two numbers across the
// top (chats running, live listeners), then tabs: the chats running as the ps
// tool lists them (GET /ps, which the server sends again each time a turn
// begins or ends, while the window is open), each with what it was asked, the chat it
// was forked from and the model it runs on; each row follows its chat's turn
// (GET /chats/{id}/turn) for its calls still running and its tokens, and leaves
// when the turn ends; and Stop. Then the live listeners (webhooks and timers,
// when each fires and what it does). A chat's row opens it.
import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import type { TimerRow, WebhookRow } from "@/lib/agent";
import { followChat, listProcesses, stopChat, type ProcessRow } from "@/lib/agent-stream";
import { addUsage, fmtTokens, hashOf, NO_USAGE, usageLine, type Usage } from "@/lib/chat-stream";
import { cronToEnglish } from "@/lib/cron";
import { AGAIN } from "@/lib/processes";
import { EmptyState, ErrorState } from "@/components/app/empty-state";
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type Running = {
  webhooks: WebhookRow[];
  timers: TimerRow[];
};

/** The user's chats running now, as the server sends them on each change; null until the first, and while it fails. */
function useProcesses(): [ProcessRow[] | null, Dispatch<SetStateAction<ProcessRow[] | null>>, boolean] {
  const [processes, setProcesses] = useState<ProcessRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const control = new AbortController();
    const read = async () => {
      for await (const rows of listProcesses(control.signal)) {
        setProcesses(rows);
        setFailed(false);
      }
    };
    const keepReading = async () => {
      while (!control.signal.aborted) {
        await read().catch(() => {
          if (control.signal.aborted) return;
          setProcesses(null);
          setFailed(true);
        });
        await new Promise((done) => setTimeout(done, AGAIN));
      }
    };
    void keepReading();
    return () => control.abort();
  }, []);
  return [processes, setProcesses, failed];
}

/** One running chat's row: it follows the chat's turn for its calls and tokens, and calls `ended` once the turn is over. */
function ProcessLine({ row, ended, stop }: { row: ProcessRow; ended: (chat: string) => void; stop: (chat: string) => void }) {
  const router = useRouter();
  const [usage, setUsage] = useState<Usage>(NO_USAGE);
  /** The calls still running, by call id, as the turn tells them; null until it tells one, so the read's own list shows. */
  const [calls, setCalls] = useState<Map<string, string> | null>(null);
  useEffect(() => {
    const control = new AbortController();
    const follow = async () => {
      const turn = await followChat(hashOf(row.chat), control.signal);
      for await (const event of turn?.events ?? []) {
        if (event.kind === "usage") setUsage((sum) => addUsage(sum, event));
        if (event.kind === "tool_call") setCalls((now) => new Map(now ?? []).set(event.id, `${event.name}: ${String(event.call.reason ?? "")}`));
        if (event.kind === "tool_result")
          setCalls((now) => {
            const next = new Map(now ?? []);
            next.delete(event.id);
            return next;
          });
      }
      if (!control.signal.aborted) ended(row.chat);
    };
    follow().catch(() => undefined);
    return () => control.abort();
  }, [row.chat, ended]);
  const going = calls ? [...calls.values()] : row.calls;
  const tokens = usage.input + usage.output;

  return (
    <TableRow className="cursor-pointer" onClick={() => router.push(`/chat/${encodeURIComponent(hashOf(row.chat))}`)}>
      <TableCell className="w-full max-w-0 truncate" title={row.asked}>{row.asked}</TableCell>
      <TableCell className="font-mono text-muted-foreground">{row.parent ?? "You"}</TableCell>
      <TableCell className="max-w-40 truncate font-mono text-muted-foreground" title={row.model ?? undefined}>{row.model ?? "Starting"}</TableCell>
      <TableCell className="max-w-48 truncate text-muted-foreground" title={going.join("\n")}>{going.join(", ") || "Thinking"}</TableCell>
      <TableCell className="text-right tabular-nums text-muted-foreground" title={tokens > 0 ? usageLine(usage) : undefined}>{tokens > 0 ? fmtTokens(tokens) : "None yet"}</TableCell>
      <TableCell className="text-right">
        <Button
          variant="outline"
          size="xs"
          onClick={(event) => {
            event.stopPropagation();
            stop(row.chat);
          }}
        >
          Stop
        </Button>
      </TableCell>
    </TableRow>
  );
}

export function MonitorApp({ running }: { running: Running }) {
  const [processes, setProcesses, failed] = useProcesses();
  const webhooks = running.webhooks.filter((w) => w.state === "live");
  const timers = running.timers.filter((t) => t.state === "live");
  const stats = [
    { label: "Chats running", value: processes === null ? <Working label="Reading" /> : processes.length },
    { label: "Live listeners", value: webhooks.length + timers.length },
  ];
  /** A chat whose turn is over leaves the list at once. */
  const ended = useCallback((chat: string) => setProcesses((now) => now && now.filter((one) => one.chat !== chat)), [setProcesses]);
  /** The chat's turn cut, and every chat forked from it; its row goes when its turn ends, the next read says the rest. */
  const stop = (chat: string) => void stopChat(hashOf(chat));

  return (
    <div className="flex flex-col gap-4 p-6 max-md:p-4">
      <div className="grid grid-cols-2 gap-2">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col gap-1 rounded-lg bg-card p-3 shadow-card">
            <span className="text-xs text-faint">{s.label}</span>
            <span className="type-h1 tabular-nums">{s.value}</span>
          </div>
        ))}
      </div>

      <Tabs defaultValue="processes">
        <TabsList>
          <TabsTrigger value="processes">Processes</TabsTrigger>
          <TabsTrigger value="listeners">Listeners</TabsTrigger>
        </TabsList>
        <TabsContent value="processes">
          {processes === null && failed ? (
            <ErrorState title="Cannot read what runs" message="The agent's server did not answer. This tries again by itself." hint="" />
          ) : processes === null ? (
            <div className="py-6">
              <Working label="Reading what runs" />
            </div>
          ) : processes.length === 0 ? (
            <EmptyState title="No chat is running" description="A chat shows here while it works, and leaves when it ends." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Chat</TableHead>
                  <TableHead>Forked from</TableHead>
                  <TableHead>Model</TableHead>
                  <TableHead>Running now</TableHead>
                  <TableHead className="text-right">Tokens</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {processes.map((p) => (
                  <ProcessLine key={p.chat} row={p} ended={ended} stop={stop} />
                ))}
              </TableBody>
            </Table>
          )}
        </TabsContent>
        <TabsContent value="listeners">
          {webhooks.length + timers.length === 0 ? (
            <EmptyState title="No listener is live" description="A webhook or a timer a chat sets up shows here while it listens." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Listener</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>When it fires</TableHead>
                  <TableHead>Does</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {webhooks.map((w) => (
                  <TableRow key={w.id}>
                    <TableCell>{w.label}</TableCell>
                    <TableCell className="text-muted-foreground">Webhook</TableCell>
                    <TableCell className="text-muted-foreground">On an event</TableCell>
                    <TableCell>{w.config.outcome.kind}</TableCell>
                  </TableRow>
                ))}
                {timers.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell>{t.label}</TableCell>
                    <TableCell className="text-muted-foreground">Timer</TableCell>
                    <TableCell className="text-muted-foreground">{cronToEnglish(t.config.cron)} (UTC)</TableCell>
                    <TableCell>{t.config.outcome.kind}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
