"use client";

// System Monitor: what is running on the agent's side. Three numbers across
// the top (chats today, live listeners, services ready), a bar for every hour
// of today lit by how many chats moved in it, then tabs: the chats as
// processes (when each began, when it last moved, how long it has run), the
// listeners (webhooks and timers, and what each does when it fires), and the
// services' standing. Refresh reads it all again.
import { useRouter } from "next/navigation";
import type { ChatRow, TimerRow, WebhookRow } from "@/lib/agent";
import { cronToEnglish } from "@/lib/cron";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type Running = {
  chats: ChatRow[];
  webhooks: WebhookRow[];
  timers: TimerRow[];
  services: { ready: number; needs: string[] };
};

const isToday = (at: string) => new Date(at).toDateString() === new Date().toDateString();

function span(from: string, to: string): string {
  const minutes = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 60_000));
  return minutes < 60 ? `${minutes} min` : minutes < 24 * 60 ? `${Math.round(minutes / 60)} h` : `${Math.round(minutes / 1440)} d`;
}

export function MonitorApp({ running }: { running: Running }) {
  const router = useRouter();
  const today = running.chats.filter((c) => isToday(c.at));
  const hours = Array.from({ length: 24 }, (_, h) => today.filter((c) => new Date(c.at).getHours() === h).length);
  const peak = Math.max(1, ...hours);
  const live = running.webhooks.filter((w) => w.state === "live").length + running.timers.filter((t) => t.state === "live").length;
  const stats = [
    { label: "Chats today", value: today.length },
    { label: "Live listeners", value: live },
    { label: "Services ready", value: running.services.ready, note: running.services.needs.length ? `${running.services.needs.length} need you` : undefined },
  ];

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="grid grid-cols-3 gap-2.5">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col gap-1 rounded-lg bg-card p-3 shadow-card">
            <span className="text-xs text-faint">{s.label}</span>
            <span className="text-xl font-semibold tabular-nums">{s.value}</span>
            {s.note ? <span className="text-xs text-warning">{s.note}</span> : null}
          </div>
        ))}
      </div>

      <figure className="flex flex-col gap-1.5 rounded-lg bg-card p-3 shadow-card">
        <figcaption className="flex items-center justify-between text-xs text-faint">
          Chat activity today, by hour
          <Button variant="ghost" size="xs" onClick={() => router.refresh()}>
            <Icons.Retry />
            Refresh
          </Button>
        </figcaption>
        <div className="flex h-24 items-end gap-0.5" role="img" aria-label={`Chat activity by hour; busiest hour has ${peak}`}>
          {hours.map((n, h) => (
            <span key={h} title={`${h}:00 · ${n}`} className="flex-1 rounded-t-sm bg-success/70" style={{ height: `${n ? Math.max(8, (n / peak) * 100) : 2}%`, opacity: n ? 1 : 0.25 }} />
          ))}
        </div>
        <div className="flex justify-between text-xs text-faint tabular-nums">
          <span>00</span>
          <span>06</span>
          <span>12</span>
          <span>18</span>
          <span>23</span>
        </div>
      </figure>

      <Tabs defaultValue="chats">
        <TabsList>
          <TabsTrigger value="chats">Chats</TabsTrigger>
          <TabsTrigger value="listeners">Listeners</TabsTrigger>
          <TabsTrigger value="services">Services</TabsTrigger>
        </TabsList>
        <TabsContent value="chats">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Chat</TableHead>
                <TableHead>Began</TableHead>
                <TableHead>Last moved</TableHead>
                <TableHead className="text-right">Ran for</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {running.chats.slice(0, 20).map((c) => (
                <TableRow key={c.id} className="cursor-pointer" onClick={() => router.push(`/chat/${encodeURIComponent(c.id)}`)}>
                  <TableCell className="max-w-72 truncate">{c.name}</TableCell>
                  <TableCell className="tabular-nums text-muted-foreground">{new Date(c.started).toLocaleString()}</TableCell>
                  <TableCell className="tabular-nums text-muted-foreground">{new Date(c.at).toLocaleString()}</TableCell>
                  <TableCell className="text-right tabular-nums">{span(c.started, c.at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>
        <TabsContent value="listeners">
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
              {running.webhooks.map((w) => (
                <TableRow key={w.id}>
                  <TableCell>{w.label}</TableCell>
                  <TableCell className="text-muted-foreground">Webhook · {w.state}</TableCell>
                  <TableCell className="text-muted-foreground">On an event</TableCell>
                  <TableCell>{w.config.outcome.kind}</TableCell>
                </TableRow>
              ))}
              {running.timers.map((t) => (
                <TableRow key={t.id}>
                  <TableCell>{t.label}</TableCell>
                  <TableCell className="text-muted-foreground">Timer · {t.state}</TableCell>
                  <TableCell className="text-muted-foreground">{cronToEnglish(t.config.cron)}</TableCell>
                  <TableCell>{t.config.outcome.kind}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>
        <TabsContent value="services" className="flex flex-col gap-2 pt-2 text-ui">
          <span className="flex items-center gap-2">
            <Icons.Check className="size-4 text-success" />
            {running.services.ready} ready
          </span>
          {running.services.needs.map((name) => (
            <span key={name} className="flex items-center gap-2 text-warning">
              <Icons.NeedsYou className="size-4" />
              {name} needs you
            </span>
          ))}
        </TabsContent>
      </Tabs>
    </div>
  );
}
