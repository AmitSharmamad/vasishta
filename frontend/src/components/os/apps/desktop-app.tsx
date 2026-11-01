"use client";

// The desktop's own apps, drawn in the window on the browser's side with the
// data a server action read for them (app/os/actions). They are not sent back
// rendered, as the app's pages are: Next resolves a client component in an
// action's answer only when the calling page already ships it, and these
// apps have no page of their own to ship them. Importing them here puts them
// in the desktop's own bundle.
import type { AppRow, FileRow, MemoryRow } from "@/lib/agent";
import type { Help } from "@/lib/help";
import { FilesBrowser } from "./files";
import { InstallerApp } from "./installer";
import { PackageApp, type Opened } from "./package-app";
import { SandboxBrowser } from "./sandbox";
import { MonitorApp, type Running } from "./monitor";
import { MediaApp } from "./media-app";
import { GitHubApp } from "./github";
import { SlackApp } from "./slack";
import { TerminalApp } from "./terminal";
import { HelpApp } from "./help";
import { MarioApp } from "./mario";
import { ChessApp } from "./chess";
import { TicTacToeApp } from "./tic-tac-toe";
import { SudokuApp } from "./sudoku";

/** Which desktop app a window shows, with what it was read with. */
export type DesktopAppData =
  | { kind: "files"; memories: MemoryRow[] }
  | { kind: "sandbox"; files: FileRow[]; apps: AppRow[] }
  | { kind: "installer"; file: { path: string; name: string } | null; remove: string | null }
  | { kind: "package"; name: string; entry: string; file: Opened | null }
  | { kind: "monitor"; running: Running }
  | { kind: "terminal" }
  | { kind: "music" }
  | { kind: "videos" }
  | { kind: "youtube" }
  | { kind: "maps" }
  | { kind: "preview" }
  | { kind: "text-editor" }
  | { kind: "spreadsheet" }
  | { kind: "excalidraw" }
  | { kind: "slack" }
  | { kind: "github" }
  | { kind: "mario" }
  | { kind: "chess" }
  | { kind: "tic-tac-toe" }
  | { kind: "sudoku" }
  | { kind: "help"; help: Help | null };

export function DesktopApp({ app }: { app: DesktopAppData }) {
  if (app.kind === "files") return <FilesBrowser memories={app.memories} />;
  if (app.kind === "sandbox") return <SandboxBrowser files={app.files} apps={app.apps} />;
  if (app.kind === "installer") return <InstallerApp key={app.remove ?? app.file?.path ?? ""} file={app.file} remove={app.remove} />;
  if (app.kind === "package") return <PackageApp name={app.name} entry={app.entry} file={app.file} />;
  if (app.kind === "monitor") return <MonitorApp running={app.running} />;
  if (app.kind === "music") return <MediaApp app="/music" />;
  if (app.kind === "videos") return <MediaApp app="/videos" />;
  if (app.kind === "youtube") return <MediaApp app="/youtube" />;
  if (app.kind === "maps") return <MediaApp app="/maps" />;
  if (app.kind === "preview") return <MediaApp app="/preview" />;
  if (app.kind === "text-editor") return <MediaApp app="/text-editor" />;
  if (app.kind === "spreadsheet") return <MediaApp app="/spreadsheet" />;
  if (app.kind === "excalidraw") return <MediaApp app="/excalidraw" />;
  if (app.kind === "slack") return <SlackApp />;
  if (app.kind === "github") return <GitHubApp />;
  if (app.kind === "mario") return <MarioApp />;
  if (app.kind === "chess") return <ChessApp />;
  if (app.kind === "tic-tac-toe") return <TicTacToeApp />;
  if (app.kind === "sudoku") return <SudokuApp />;
  if (app.kind === "help") return <HelpApp help={app.help} />;
  return <TerminalApp />;
}
