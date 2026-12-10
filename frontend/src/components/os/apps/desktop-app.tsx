"use client";

// The desktop's own apps, drawn in the window on the browser's side with the
// data a server action read for them (app/os/actions). They are not sent back
// rendered, as the app's pages are: Next resolves a client component in an
// action's answer only when the calling page already ships it, and these
// apps have no page of their own to ship them. Importing them here puts them
// in the desktop's own bundle.
import type { ReactNode } from "react";
import type { AppRow, ChatRow, Entry, FileRow, MemoryRow, ServiceRow } from "@/lib/agent";
import type { ModelChoices } from "@/components/chat/console";
import type { Listed } from "@/lib/store";
import type { Help } from "@/lib/help";
import type { Charts } from "@/lib/benchmark";
import { FilesBrowser } from "./files";
import { InstallerApp } from "./installer";
import { PackageApp, type Opened } from "./package-app";
import { SandboxBrowser } from "./sandbox";
import { ApplicationsApp } from "./applications";
import { StoreApp } from "./store";
import { MonitorApp, type Running } from "./monitor";
import { BenchmarkApp } from "./benchmark";
import { MediaApp } from "./media-app";
import { NotepadApp } from "./notepad";
import { BrowserApp } from "./browser";
import { ChatsApp } from "./chats";
import { TerminalApp } from "./terminal";
import { HelpApp } from "./help";
import { MarioApp } from "./mario";
import { FuseApp } from "./fuse";
import { ChessApp } from "./chess";
import { TicTacToeApp } from "./tic-tac-toe";
import { SudokuApp } from "./sudoku";
import { ThrottleApp } from "./throttle";

/** Which desktop app a window shows, with what it was read with. */
export type DesktopAppData =
  | { kind: "chats"; models: ModelChoices | null; prompt: string | null; chats: ChatRow[] }
  | { kind: "files"; memories: MemoryRow[] }
  | { kind: "sandbox"; files: FileRow[]; apps: AppRow[] }
  | { kind: "applications"; services: ServiceRow[]; service: string | null; documents: Entry[]; open: string | null; panel: ReactNode }
  | { kind: "installer"; file: { path: string; name: string } | null; remove: string | null }
  | { kind: "store"; catalog: Listed[] }
  | { kind: "package"; name: string; entry: string; file: Opened | null }
  | { kind: "monitor"; running: Running }
  | { kind: "benchmark"; charts: Charts }
  | { kind: "terminal" }
  | { kind: "music"; files: FileRow[] }
  | { kind: "videos"; files: FileRow[] }
  | { kind: "youtube" }
  | { kind: "maps" }
  | { kind: "gallery"; files: FileRow[] }
  | { kind: "notepad"; files: FileRow[] }
  | { kind: "browser"; file: { path: string; name: string } | null }
  | { kind: "text-editor" }
  | { kind: "spreadsheet" }
  | { kind: "documents" }
  | { kind: "slides" }
  | { kind: "excalidraw" }
  | { kind: "charts" }
  | { kind: "vimeo" }
  | { kind: "spotify" }
  | { kind: "google-calendar" }
  | { kind: "google-docs" }
  | { kind: "google-sheets" }
  | { kind: "google-slides" }
  | { kind: "google-drive" }
  | { kind: "mario" }
  | { kind: "fuse" }
  | { kind: "chess" }
  | { kind: "tic-tac-toe" }
  | { kind: "sudoku" }
  | { kind: "throttle" }
  | { kind: "help"; help: Help | null };

export function DesktopApp({ app }: { app: DesktopAppData }) {
  if (app.kind === "chats") return <ChatsApp models={app.models} prompt={app.prompt} chats={app.chats} />;
  if (app.kind === "files") return <FilesBrowser memories={app.memories} />;
  if (app.kind === "sandbox") return <SandboxBrowser files={app.files} apps={app.apps} />;
  if (app.kind === "applications") return <ApplicationsApp services={app.services} service={app.service} documents={app.documents} open={app.open} panel={app.panel} />;
  if (app.kind === "store") return <StoreApp catalog={app.catalog} />;
  if (app.kind === "installer") return <InstallerApp key={app.remove ?? app.file?.path ?? ""} file={app.file} remove={app.remove} />;
  if (app.kind === "package") return <PackageApp name={app.name} entry={app.entry} file={app.file} />;
  if (app.kind === "monitor") return <MonitorApp running={app.running} />;
  if (app.kind === "benchmark") return <BenchmarkApp charts={app.charts} />;
  if (app.kind === "music") return <MediaApp app="/music" files={app.files} />;
  if (app.kind === "videos") return <MediaApp app="/videos" files={app.files} />;
  if (app.kind === "youtube") return <MediaApp app="/youtube" />;
  if (app.kind === "maps") return <MediaApp app="/maps" />;
  if (app.kind === "gallery") return <MediaApp app="/gallery" files={app.files} />;
  if (app.kind === "notepad") return <NotepadApp files={app.files} />;
  if (app.kind === "browser") return <BrowserApp file={app.file} />;
  if (app.kind === "text-editor") return <MediaApp app="/text-editor" />;
  if (app.kind === "spreadsheet") return <MediaApp app="/spreadsheet" />;
  if (app.kind === "documents") return <MediaApp app="/documents" />;
  if (app.kind === "slides") return <MediaApp app="/slides" />;
  if (app.kind === "excalidraw") return <MediaApp app="/excalidraw" />;
  if (app.kind === "charts") return <MediaApp app="/charts" />;
  if (app.kind === "vimeo") return <MediaApp app="/vimeo" />;
  if (app.kind === "spotify") return <MediaApp app="/spotify" />;
  if (app.kind === "google-calendar") return <MediaApp app="/google-calendar" />;
  if (app.kind === "google-docs") return <MediaApp app="/google-docs" />;
  if (app.kind === "google-sheets") return <MediaApp app="/google-sheets" />;
  if (app.kind === "google-slides") return <MediaApp app="/google-slides" />;
  if (app.kind === "google-drive") return <MediaApp app="/google-drive" />;
  if (app.kind === "mario") return <MarioApp />;
  if (app.kind === "fuse") return <FuseApp />;
  if (app.kind === "chess") return <ChessApp />;
  if (app.kind === "tic-tac-toe") return <TicTacToeApp />;
  if (app.kind === "sudoku") return <SudokuApp />;
  if (app.kind === "throttle") return <ThrottleApp />;
  if (app.kind === "help") return <HelpApp help={app.help} />;
  return <TerminalApp />;
}
