"use client";

// Arch's own parts (Settings › Appearance › Look › Arch), drawn as an Arch rice
// draws its desktop: a desktop menu that cascades, and the fetch block the
// Terminal prints as it opens. The desktop and the Terminal mount them only
// under Arch; os.css draws the rest of the look.
import { Icons } from "@/lib/icons";
import type { MenuItem } from "@/components/app/menu";
import { APPS, PLACES, TILE_APPS, type App } from "./apps";

/** What the fetch block says; null where the server did not answer. */
export type ArchFacts = {
  who: string | null;
  agent: string | null;
  model: string | null;
  memories: number | null;
  timers: number | null;
  services: { ready: number; all: number } | null;
};

function json<T>(url: string): Promise<T | null> {
  return fetch(url)
    .then((res) => (res.ok ? (res.json() as Promise<T>) : null))
    .catch(() => null);
}

/** The facts, read from the routes the rest of the desktop already reads. */
export async function readFacts(): Promise<ArchFacts> {
  const [me, about, memories, timers, services] = await Promise.all([
    json<{ name: string }>("/api/agent/me"),
    json<{ agent: string | null; model: string | null }>("/api/about"),
    json<unknown[]>("/api/agent/memories"),
    json<{ state: string }[]>("/api/agent/timers?limit=200"),
    json<{ gate: string }[]>("/api/agent/services"),
  ]);
  return {
    who: me?.name ?? null,
    agent: about?.agent ?? null,
    model: about?.model ?? null,
    memories: memories ? memories.length : null,
    timers: timers ? timers.filter((t) => t.state === "live").length : null,
    services: services ? { ready: services.filter((s) => s.gate === "ready" || s.gate === "open").length, all: services.length } : null,
  };
}

/** The desktop menu under Arch: the everyday apps first, then the rest in submenus, as Openbox's root menu. */
export function archMenu({ open, newChat, home, lock }: { open: (href: string) => void; newChat: () => void; home: () => void; lock: () => void }): MenuItem[] {
  const item = ({ href, label, Icon }: App): MenuItem => ({ label, Icon, onSelect: () => open(href) });
  return [
    { label: "Terminal", Icon: Icons.Bash, onSelect: () => open("/terminal") },
    { label: "Library", Icon: Icons.Folder, onSelect: () => open("/sandbox") },
    { label: "Notepad", Icon: Icons.Notepad, onSelect: () => open("/notepad") },
    { label: "New chat", Icon: Icons.Chat, onSelect: newChat },
    "rule",
    { label: "Applications", Icon: Icons.AppGrid, items: APPS.map(item) },
    { label: "More apps", Icon: Icons.Store, items: TILE_APPS.map(item) },
    { label: "Places", Icon: Icons.Library, items: PLACES.map(item) },
    {
      label: "Settings",
      Icon: Icons.Settings,
      items: [
        { label: "Settings", Icon: Icons.Settings, onSelect: () => open("/admin/settings") },
        { label: "Appearance", Icon: Icons.Appearance, onSelect: () => open("/appearance") },
        { label: "Tools", Icon: Icons.Tools, onSelect: () => open("/tools") },
      ],
    },
    "rule",
    { label: "Show desktop", Icon: Icons.Minimise, onSelect: home },
    { label: "Lock screen", Icon: Icons.Locked, onSelect: lock },
  ];
}

/** The fetch block's colours, as 24-bit terminal codes. */
const TONE = { cyan: "97;175;239", teal: "86;182;194", green: "152;195;121", yellow: "229;192;123", red: "224;108;117", violet: "198;120;221", dim: "61;74;87", ink: "200;204;212" };
const paint = (tone: string, text: string) => `\x1b[38;2;${tone}m${text}\x1b[0m`;

/** The ring Vasishta's mark draws, in dots and hashes, as a fetch draws a distribution's logo. */
function ring(): string[] {
  const cols = 30;
  const rows = 14;
  return Array.from({ length: rows }, (_, y) =>
    Array.from({ length: cols }, (_, x) => {
      const d = Math.hypot((x - cols / 2 + 0.5) / (cols / 2), (y - rows / 2 + 0.5) / (rows / 2));
      return (d > 0.62 && d < 0.92) || d < 0.22 ? paint(TONE.teal, "#") : paint(TONE.dim, ".");
    }).join(""),
  );
}

/** What the Terminal prints as it opens under Arch: the ring beside the facts when the window is wide enough, the facts alone when not. */
export function fetchBlock(facts: ArchFacts, cols: number): string {
  const who = `${facts.who ?? "you"}@vasishta`;
  const lines = [
    paint(TONE.cyan, who),
    paint(TONE.dim, "─".repeat(who.length)),
    ...(
      [
        [TONE.teal, "agent", facts.agent ? `vasishta ${facts.agent}` : null],
        [TONE.cyan, "model", facts.model],
        [TONE.green, "memories", facts.memories == null ? null : String(facts.memories)],
        [TONE.yellow, "timers", facts.timers == null ? null : `${facts.timers} live`],
        [TONE.violet, "services", facts.services ? `${facts.services.ready} of ${facts.services.all} ready` : null],
        [TONE.red, "shell", "sh"],
      ] as const
    )
      .filter(([, , value]) => value !== null)
      .map(([tone, key, value]) => `${paint(tone, key.padEnd(9))}${value}`),
    "",
    Object.values(TONE)
      .map((tone) => `\x1b[48;2;${tone}m   \x1b[0m`)
      .join(""),
  ];
  if (cols < 72) return `${lines.join("\r\n")}\r\n\r\n`;
  const art = ring();
  const top = Math.max(0, Math.floor((art.length - lines.length) / 2));
  return `${art.map((row, i) => `${row}    ${lines[i - top] ?? ""}`).join("\r\n")}\r\n\r\n`;
}
