// The one list of pages a desktop window can show (components/os/window.tsx),
// each by its address: a page of the app, rendered as its own route renders it
// with the params and the query the window's address carries, or one of the
// desktop's own apps (components/os/apps), sent as the data it draws.
//
// Next ships a client component in a server action's answer only if the page
// that called the action already registers it, and it registers only what its
// own server modules import. So the desktop's page imports this module too
// (app/os/page.tsx), and every client part these pages use is the desktop's.
import type { ReactNode } from "react";
import { AgentError, documents, instructions, listApps, listChats, listFiles, listMemories, listServices, listTimers, listWebhooks, settings, type AppRow, type ChatRow, type FileRow } from "@/lib/agent";
import type { ModelChoices } from "@/components/chat/console";
import { charts } from "@/lib/benchmark";
import { gateFace, gateOfStanding } from "@/lib/gate";
import { readHelp } from "@/lib/help";
import { catalog } from "@/lib/store";
import type { DesktopAppData } from "@/components/os/apps/desktop-app";
import { Pane } from "@/components/os/pane";
import { ServicePanel } from "@/components/vasishta/service-panel";
import ReviewPage from "@/app/chat/[session]/review/page";
import JourneyPage from "@/app/journey/page";
import ToolPage from "@/app/tools/[tool]/page";
import ToolsPage from "@/app/tools/page";
import NotificationsPage from "@/app/admin/notifications/page";
import SettingsPage from "@/app/admin/settings/page";
import AppearancePage from "@/app/appearance/page";
import AboutPage from "@/app/about/page";
import ClockPage from "@/app/clock/page";
import TimerPage from "@/app/clock/[id]/page";
import WebhookPage from "@/app/webhooks/[id]/page";
import WebhooksPage from "@/app/webhooks/page";

type Search = Promise<Record<string, string>>;
type Part = Record<string, string>;

/** Each page by its address, `:name` a part it takes as a param. A page may name its own title. */
export type Shows = ({ page: ReactNode } | { app: DesktopAppData }) & { title?: string };

/** The packages installed, as apps; none when the server is away. */
async function packageApps(): Promise<AppRow[]> {
  try {
    return (await listApps()).filter((app) => app.origin === "package");
  } catch (error) {
    if (error instanceof AgentError) return [];
    throw error;
  }
}

/** The sandbox's files, for the apps that keep a library of them; none when the server is away. */
async function sandboxFiles(): Promise<FileRow[]> {
  try {
    return await listFiles();
  } catch (error) {
    if (error instanceof AgentError) return [];
    throw error;
  }
}

/** The file a window was opened on, as apps/media.ts appHref writes it into `item`. */
async function itemOf(search: Search): Promise<{ path: string; name: string; content_type: string } | null> {
  const raw = (await search).item;
  if (!raw) return null;
  try {
    const props = JSON.parse(raw) as Record<string, unknown>;
    if (typeof props.path !== "string") return null;
    const name = typeof props.name === "string" ? props.name : props.path.slice(props.path.lastIndexOf("/") + 1);
    return { path: props.path, name, content_type: typeof props.content_type === "string" ? props.content_type : "" };
  } catch {
    return null;
  }
}

/** What the Chats app opens with: the models a turn may name, what the model is told, and the latest chats. */
async function chatsData(): Promise<{ models: ModelChoices | null; prompt: string | null; chats: ChatRow[] }> {
  try {
    const [shown, prompt, list] = await Promise.all([settings(), instructions(), listChats(0, 24)]);
    return { models: { startup: shown.model, switchable: shown.models, window: shown.window_tokens }, prompt, chats: list.chats };
  } catch (error) {
    if (error instanceof AgentError) return { models: null, prompt: null, chats: [] };
    throw error;
  }
}

const PAGES: { at: string; title: string; show: (part: Part, search: Search) => Shows | Promise<Shows> }[] = [
  { at: "chats", title: "Chats", show: async () => ({ app: { kind: "chats", ...(await chatsData()) } }) },
  { at: "memories", title: "Memories", show: async () => ({ app: { kind: "files", memories: await listMemories() } }) },
  {
    at: "sandbox",
    title: "Sandbox",
    show: async () => {
      const [files, apps] = await Promise.all([listFiles(), packageApps()]);
      return { app: { kind: "sandbox", files, apps } };
    },
  },
  {
    at: "applications",
    title: "Applications",
    // The services as folders, the one open (`open`) in its panel beside them,
    // or one service's documents (`service`). `error` is a failed sign-in, back from its route.
    show: async (_, search) => {
      const params = await search;
      const { service, open, error } = params;
      const [list, entries] = await Promise.all([listServices(), service ? documents(service) : []]);
      const rest = new URLSearchParams(params);
      rest.delete("open");
      rest.delete("error");
      const close = rest.size ? `/applications?${rest.toString()}` : "/applications";
      const panel = open ? <ServicePanel key={open} slug={open} error={error || undefined} closeHref={close} frame={(parts) => <Pane {...parts} close={close} />} /> : null;
      return { app: { kind: "applications", services: list.services, service: service ?? null, documents: entries, open: open ?? null, panel } };
    },
  },
  {
    at: "installer",
    title: "Installer",
    // A .agent file to install (`item`), or an installed package to uninstall by its name (`remove`).
    show: async (_, search) => ({ app: { kind: "installer", file: await itemOf(search), remove: (await search).remove ?? null } }),
  },
  {
    at: "apps/:name",
    title: "App",
    show: async (part, search) => {
      const app = (await packageApps()).find((row) => row.name === part.name);
      if (!app?.entry) return { page: <p className="p-4 text-ui text-muted-foreground">No app named {part.name} is installed.</p> };
      return { title: app.name, app: { kind: "package", name: app.name, entry: app.entry, file: await itemOf(search) } };
    },
  },
  { at: "store", title: "Store", show: async () => ({ app: { kind: "store", catalog: await catalog() } }) },
  { at: "monitor", title: "System Monitor", show: async () => ({ app: { kind: "monitor", running: await running() } }) },
  { at: "benchmark", title: "Benchmark", show: async () => ({ app: { kind: "benchmark", charts: await charts() } }) },
  { at: "terminal", title: "Terminal", show: () => ({ app: { kind: "terminal" } }) },
  { at: "music", title: "Music", show: async () => ({ app: { kind: "music", files: await sandboxFiles() } }) },
  { at: "videos", title: "Videos", show: async () => ({ app: { kind: "videos", files: await sandboxFiles() } }) },
  { at: "youtube", title: "YouTube", show: () => ({ app: { kind: "youtube" } }) },
  { at: "maps", title: "Maps", show: () => ({ app: { kind: "maps" } }) },
  { at: "gallery", title: "Gallery", show: async () => ({ app: { kind: "gallery", files: await sandboxFiles() } }) },
  { at: "notepad", title: "Notepad", show: async () => ({ app: { kind: "notepad", files: await sandboxFiles() } }) },
  // A page the agent wrote to open in a tab (`item`).
  { at: "browser", title: "Browser", show: async (_, search) => ({ app: { kind: "browser", file: await itemOf(search) } }) },
  { at: "text-editor", title: "Text Editor", show: () => ({ app: { kind: "text-editor" } }) },
  { at: "spreadsheet", title: "Spreadsheet", show: () => ({ app: { kind: "spreadsheet" } }) },
  { at: "documents", title: "Documents", show: () => ({ app: { kind: "documents" } }) },
  { at: "slides", title: "Slides", show: () => ({ app: { kind: "slides" } }) },
  { at: "excalidraw", title: "Excalidraw", show: () => ({ app: { kind: "excalidraw" } }) },
  { at: "charts", title: "Charts", show: () => ({ app: { kind: "charts" } }) },
  { at: "vimeo", title: "Vimeo", show: () => ({ app: { kind: "vimeo" } }) },
  { at: "spotify", title: "Spotify", show: () => ({ app: { kind: "spotify" } }) },
  { at: "google-calendar", title: "Google Calendar", show: () => ({ app: { kind: "google-calendar" } }) },
  { at: "google-docs", title: "Google Docs", show: () => ({ app: { kind: "google-docs" } }) },
  { at: "google-sheets", title: "Google Sheets", show: () => ({ app: { kind: "google-sheets" } }) },
  { at: "google-slides", title: "Google Slides", show: () => ({ app: { kind: "google-slides" } }) },
  { at: "google-drive", title: "Google Drive", show: () => ({ app: { kind: "google-drive" } }) },
  { at: "mario", title: "Mario", show: () => ({ app: { kind: "mario" } }) },
  { at: "fuse", title: "Fuse", show: () => ({ app: { kind: "fuse" } }) },
  { at: "chess", title: "Chess", show: () => ({ app: { kind: "chess" } }) },
  { at: "tic-tac-toe", title: "Tic Tac Toe", show: () => ({ app: { kind: "tic-tac-toe" } }) },
  { at: "sudoku", title: "Sudoku", show: () => ({ app: { kind: "sudoku" } }) },
  { at: "throttle", title: "Throttle", show: () => ({ app: { kind: "throttle" } }) },
  { at: "about", title: "About Vasishta", show: () => ({ page: <AboutPage /> }) },
  { at: "manual", title: "Manual", show: async () => ({ app: { kind: "help", help: await readHelp() } }) },
  { at: "journey", title: "Timeline", show: (_, search) => ({ page: <JourneyPage searchParams={search} /> }) },
  { at: "tools", title: "Tools", show: () => ({ page: <ToolsPage /> }) },
  { at: "tools/:tool", title: "Tools", show: (part) => ({ page: <ToolPage params={Promise.resolve({ tool: part.tool! })} /> }) },
  { at: "chat/:session/review", title: "Run review", show: (part) => ({ page: <ReviewPage params={Promise.resolve({ session: part.session! })} /> }) },
  { at: "webhooks", title: "Webhooks", show: (_, search) => ({ page: <WebhooksPage searchParams={search} /> }) },
  { at: "webhooks/:id", title: "Webhook", show: (part) => ({ page: <WebhookPage params={Promise.resolve({ id: part.id! })} /> }) },
  { at: "clock", title: "Clock", show: (_, search) => ({ page: <ClockPage searchParams={search} /> }) },
  { at: "clock/:id", title: "Timer", show: (part) => ({ page: <TimerPage params={Promise.resolve({ id: part.id! })} /> }) },
  { at: "admin/notifications", title: "Notifications", show: (_, search) => ({ page: <NotificationsPage searchParams={search} /> }) },
  { at: "admin/settings", title: "Settings", show: () => ({ page: <SettingsPage /> }) },
  { at: "appearance", title: "Appearance", show: () => ({ page: <AppearancePage /> }) },
];

/** A window's page: its title and the page itself (or a desktop app's data); null when no window can show it. */
export async function pageAt(href: string): Promise<({ title: string } & Shows) | null> {
  const url = new URL(href, "http://desktop");
  const path = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const search: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    search[key] ??= value;
  });
  for (const { at, title, show } of PAGES) {
    const parts = at.split("/");
    if (parts.length !== path.length) continue;
    const part: Part = {};
    if (parts.every((p, i) => (p.startsWith(":") ? ((part[p.slice(1)] = path[i]!), true) : p === path[i]))) {
      return { title, ...(await show(part, Promise.resolve(search))) };
    }
  }
  return null;
}

/** How the installed services stand: how many are ready, and which need the user. */
export async function servicesStanding(): Promise<{ ready: number; needs: string[] }> {
  try {
    const services = (await listServices("", 0, 500)).services ?? [];
    const groups = services.map((s) => ({ name: s.name, group: gateFace(gateOfStanding(s)).group }));
    return { ready: groups.filter((g) => g.group !== "needs").length, needs: groups.filter((g) => g.group === "needs").map((g) => g.name) };
  } catch (error) {
    if (error instanceof AgentError) return { ready: 0, needs: [] };
    throw error;
  }
}

/** What is running on the agent's side, for System Monitor. */
async function running() {
  const [chats, webhooks, timers, services] = await Promise.all([
    listChats(0, 50).then((l) => l.chats),
    listWebhooks(),
    listTimers("", 0, 50),
    servicesStanding(),
  ]);
  return { chats, webhooks, timers, services };
}
