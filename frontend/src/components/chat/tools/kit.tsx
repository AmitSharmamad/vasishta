"use client";

// The pieces every tool card is built from, and nothing more: the frame (one
// hairline card, its head in the tool's own idiom), bands that split request
// from response, a tab bar, a data grid, file tiles, an error block. A card
// owns everything inside its frame — the kit never decides what a tool says.
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Icons } from "@/lib/icons";
import { Working } from "@/components/motion";
import { State } from "@/components/app/state";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { sizeOf, type Attachment } from "@/lib/chat-stream";
import { viewOf } from "@/lib/files";
import { cn } from "@/lib/utils";
import { DEFAULT_APPS, appHref, type AppView } from "@/components/os/apps/media";
import { FileMenu, packageFor, packageHref } from "@/components/os/apps/open-with";
import { AppIcon } from "@/components/os/apps/sandbox";
import { PACKAGES } from "@/components/os/apps";
import { useOpenHref } from "@/components/os/open";
import { usePackages } from "@/components/os/packages";
import { cellFace, type Json } from "../code";
import type { Phase, ToolError } from "./types";

// --- formatting -------------------------------------------------------------------

/** 312 → "312 ms", 2300 → "2.3 s", 95000 → "1 m 35 s". */
export function duration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)} m ${s % 60} s`;
}

export { sizeOf };

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

// --- the frame --------------------------------------------------------------------

/** The card. `head` is the tool's first line (a request line, a search box,
 *  a prompt); `aside` sits at its right edge. A failed call wears a madder
 *  edge; a running one a spinner in the aside — nothing else moves. */
export function Frame({
  phase,
  head,
  aside,
  children,
  className,
}: {
  phase: Phase;
  head: ReactNode;
  aside?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-busy={phase === "running" || undefined}
      className={cn(
        "min-w-0 overflow-hidden rounded-lg border bg-card text-ui shadow-card",
        phase === "failed" ? "border-danger/35" : "border-border",
        className,
      )}
    >
      <header className="flex min-h-10 min-w-0 items-center gap-3 px-3 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">{head}</div>
        {aside || phase === "running" ? (
          <div className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground tabular-nums">
            {phase === "running" ? (
              <Working className="size-3.5" label="Running" />
            ) : null}
            {aside}
          </div>
        ) : null}
      </header>
      {children}
    </section>
  );
}

/** A section of the card under its own one-line head — "Request",
 *  "Response", "Output" — with whatever reads the section at its right. */
export function Band({
  title,
  aside,
  children,
  flush = false,
}: {
  title?: ReactNode;
  aside?: ReactNode;
  children?: ReactNode;
  /** Children run edge to edge (grids, terminals) instead of padded. */
  flush?: boolean;
}) {
  return (
    <div className="border-t border-border">
      {title || aside ? (
        <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1 bg-inset/50 px-3 py-2 text-xs text-muted-foreground">
          {title ? <div className="flex min-w-0 items-center gap-2">{title}</div> : null}
          <span className="flex-1" />
          {aside}
        </div>
      ) : null}
      {children ? <div className={cn(!flush && "px-3 py-3", title || aside ? "border-t border-border-muted" : "")}>{children}</div> : null}
    </div>
  );
}

/** Quiet facts in a row — `200 OK`, `312 ms`, `4.2 KB` — spaced, not dotted. */
export function Facts({ children }: { children: ReactNode }) {
  return <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">{children}</span>;
}

/** What happened, in the channel's words, as the house state atom. */
export function Outcome({ phase, label, tone }: { phase: Phase; label: ReactNode; tone?: "ok" | "warn" }) {
  if (phase === "running") return <State state="running" label={label} className="text-xs" />;
  if (phase === "failed") return <State state="error" label={label} className="text-xs" />;
  return <State state={tone === "warn" ? "pending" : "ok"} label={label} className="text-xs" />;
}

// --- tabs -------------------------------------------------------------------------

export type Tab = { value: string; label: string; count?: number };

/** A row of quiet tabs; the active one is ink with a saffron underline. A
 *  single tab is only its name — there is nothing to choose. */
export function Tabs({ tabs, value, onChange }: { tabs: Tab[]; value: string; onChange: (value: string) => void }) {
  if (tabs.length === 0) return null;
  if (tabs.length === 1) {
    const t = tabs[0]!;
    return (
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        {t.label}
        {t.count !== undefined ? <span className="text-faint tabular-nums">{t.count}</span> : null}
      </span>
    );
  }
  return (
    <div role="tablist" className="-mb-2 flex items-center gap-1">
      {tabs.map((t) => {
        const on = t.value === value;
        return (
          <Button
            key={t.value}
            role="tab"
            aria-selected={on}
            variant="ghost"
            size="xs"
            onClick={() => onChange(t.value)}
            className={cn(
              "relative h-7 rounded-none px-2 font-normal hover:bg-transparent",
              on ? "text-foreground after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            {t.count !== undefined ? <span className="text-faint tabular-nums">{t.count}</span> : null}
          </Button>
        );
      })}
    </div>
  );
}

/** The selected tab, defaulting to the first and surviving a tab that vanishes. */
export function useTab(tabs: Tab[]): [string, (value: string) => void] {
  const [picked, setPicked] = useState<string | null>(null);
  const value = tabs.some((t) => t.value === picked) ? picked! : (tabs[0]?.value ?? "");
  return [value, setPicked];
}

// --- small atoms -----------------------------------------------------------------

/** An identifier or value set apart: a service slug, an event, a tag. */
export function Chip({ children, tone, className }: { children: ReactNode; tone?: "accent" | "paused" | "success" | "danger"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full min-w-0 items-center gap-1 rounded-sm border px-2 py-px font-mono text-xs leading-4",
        tone === "accent"
          ? "border-foreground/30 text-foreground"
          : tone === "paused"
            ? "border-paused/30 text-paused"
            : tone === "success"
              ? "border-success/30 text-success"
              : tone === "danger"
                ? "border-danger/30 text-danger"
                : "border-border bg-secondary/60 text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-ui text-muted-foreground">{children}</p>;
}

export function CopyButton({ text, what }: { text: string; what: string }) {
  const [done, setDone] = useState(false);
  const copy = () =>
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      })
      .catch(() => toast.error("Couldn't copy — the clipboard was refused"));
  return (
    <Button variant="ghost" size="icon-xs" onClick={copy} aria-label={`Copy ${what}`} className="text-muted-foreground">
      {done ? <Icons.Check className="text-success" /> : <Icons.Copy />}
    </Button>
  );
}

/** Plain monospaced text, wrapped — output, a body, a page as served. */
export function Mono({ children, tone }: { children: ReactNode; tone?: "dim" | "warn" | "error" }) {
  return (
    <pre
      className={cn(
        "font-mono text-ui leading-6 break-words whitespace-pre-wrap",
        tone === "dim" ? "text-muted-foreground" : tone === "warn" ? "text-warning" : tone === "error" ? "text-danger" : "text-foreground",
      )}
    >
      {children}
    </pre>
  );
}

// --- key / value -----------------------------------------------------------------

export type Pair = { key: string; value: Json | undefined; where?: string };

/** Parameters, headers, inputs: the name, where it goes when that matters,
 *  and the value as it reads. */
export function PairTable({ pairs }: { pairs: Pair[] }) {
  const located = pairs.some((p) => p.where);
  return (
    <dl className={cn("grid gap-x-6 gap-y-2 font-mono text-ui leading-5", located ? "grid-cols-[auto_auto_1fr]" : "grid-cols-[auto_1fr]")}>
      {pairs.map((p, i) => (
        <div key={`${p.where ?? ""}${p.key}${i}`} className="contents">
          <dt className="text-muted-foreground">{p.key}</dt>
          {located ? <dd className="text-xs leading-5 text-faint">{p.where}</dd> : null}
          <dd className="min-w-0 break-all text-foreground">{typeof p.value === "string" ? p.value : cellFace(p.value)}</dd>
        </div>
      ))}
    </dl>
  );
}

// --- the grid --------------------------------------------------------------------

const GRID_CAP = 100;

/** Rows under named columns: a faint row number, numbers right-aligned in
 *  tabular digits, null faint, anything nested as a short line. Capped, with
 *  the remainder named. */
export function DataGrid({ columns, rows, cap = GRID_CAP }: { columns: string[]; rows: (Json | undefined)[][]; cap?: number }) {
  const shown = rows.slice(0, cap);
  const numeric = columns.map((_, j) => shown.length > 0 && shown.every((r) => r[j] === null || r[j] === undefined || typeof r[j] === "number"));
  return (
    <div className="max-h-[28rem] overflow-auto [&_[data-slot=table-container]]:overflow-visible">
      <Table className="font-mono text-xs">
        <TableHeader className="sticky top-0 z-10 bg-inset">
          <TableRow>
            <TableHead className="h-8 w-10 pr-0 text-right font-mono font-normal text-faint">#</TableHead>
            {columns.map((c, j) => (
              <TableHead key={c + j} className={cn("h-8 font-mono font-medium text-muted-foreground", numeric[j] && "text-right")}>
                {c}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((row, i) => (
            <TableRow key={i} className="hover:bg-wash">
              <TableCell className="h-8 w-10 pr-0 text-right text-faint tabular-nums">{i + 1}</TableCell>
              {columns.map((c, j) => {
                const cell = row[j];
                return (
                  <TableCell
                    key={c + j}
                    title={typeof cell === "string" && cell.length > 40 ? cell : undefined}
                    className={cn("h-8 max-w-80 truncate text-foreground", numeric[j] && "text-right tabular-nums")}
                  >
                    {cellFace(cell)}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {rows.length > cap ? (
        <p className="border-t border-border-muted px-3 py-2 text-xs text-muted-foreground">
          Showing {cap} of {rows.length.toLocaleString()} rows.
        </p>
      ) : null}
    </div>
  );
}

/** Columns and rows as CSV, for the grid's copy button. */
export function toCsv(columns: string[], rows: (Json | undefined)[][]): string {
  const field = (v: Json | undefined) => {
    if (v === undefined || v === null) return "";
    const s = typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.map(field), ...rows.map((r) => columns.map((_, j) => field(r[j])))].map((r) => r.join(",")).join("\n");
}

/** A list of records as columns + rows: the union of their keys, first rows
 *  deciding the order. */
export function recordsGrid(records: { [key: string]: Json }[]): { columns: string[]; rows: (Json | undefined)[][] } {
  const columns: string[] = [];
  for (const r of records.slice(0, GRID_CAP)) for (const k of Object.keys(r)) if (!columns.includes(k)) columns.push(k);
  return { columns, rows: records.map((r) => columns.map((c) => r[c])) };
}

// --- files -----------------------------------------------------------------------

/** The glyph of the installed package a file opens in, as the dock wears it. */
function OwnIcon({ name }: { name: string }) {
  const Icon = PACKAGES[name] ?? Icons.AppGrid;
  return <Icon className="size-5" />;
}

function fileGlyph(type: string) {
  if (type.startsWith("image/")) return Icons.FileImage;
  if (type.startsWith("video/")) return Icons.FileVideo;
  if (type.startsWith("audio/")) return Icons.FileAudio;
  if (/csv|spreadsheet|excel|parquet/.test(type)) return Icons.FileSheet;
  if (/json|javascript|python|x-sh|yaml|xml|typescript/.test(type)) return Icons.FileCode;
  if (type.startsWith("text/") || type === "application/pdf") return Icons.FileText;
  return Icons.File;
}

/** What a call produced or staged, one tile each: its kind as a glyph, its
 *  name, its size. A tile opens the file viewer. */

export function FileTiles({ files, onOpenFile }: { files: Attachment[]; onOpenFile?: (file: Attachment) => void }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2">
      {files.map((f) => {
        const Glyph = fileGlyph(f.content_type);
        return (
          <li key={f.staged_file} className="min-w-0">
            <FileMenu file={{ path: f.staged_file, name: f.name, content_type: f.content_type }} onOpen={onOpenFile && (() => onOpenFile(f))}>
              <Button
                variant="outline"
                onClick={() => onOpenFile?.(f)}
                disabled={!onOpenFile}
                className="h-auto w-full justify-start gap-2 px-2 py-2 text-left font-normal disabled:opacity-100"
              >
                <Glyph className="size-4 text-muted-foreground" aria-hidden />
                <span className="grid min-w-0 flex-1">
                  <span className="truncate text-ui text-foreground">{f.name}</span>
                  <span className="truncate text-xs text-muted-foreground tabular-nums">
                    {sizeOf(f.bytes)} <span className="text-faint">{f.content_type}</span>
                  </span>
                </span>
              </Button>
            </FileMenu>
          </li>
        );
      })}
    </ul>
  );
}

/** The files a stretch of work made, in the talk itself: each the icon the Library
 *  gives it and its name. A click opens it in its app's window, an installed package's
 *  first when it is the default for the type; a file no app opens goes to the chat's own viewer. */
export function FileCards({ files, onOpenFile }: { files: Attachment[]; onOpenFile: (file: Attachment) => void }) {
  const go = useOpenHref();
  const packages = usePackages();
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Files made">
      {files.map((f) => {
        const found = viewOf(f);
        const view = found && found in DEFAULT_APPS ? (found as AppView) : null;
        const file = { path: f.staged_file, name: f.name, content_type: f.content_type };
        const own = packageFor(packages, file);
        const open = () => {
          if (own) go(packageHref(own, file));
          else if (view) go(appHref(view, { type: view, props: { path: f.staged_file, name: f.name } }));
          else onOpenFile(f);
        };
        const Glyph = fileGlyph(f.content_type);
        return (
          <li key={f.staged_file} className="max-w-full min-w-0">
            <FileMenu file={file} onOpen={own || view ? undefined : () => onOpenFile(f)}>
              <Button
                variant="ghost"
                onClick={open}
                title={`Open ${f.name}`}
                className="h-auto max-w-104 min-w-0 shrink justify-start rounded-lg border border-border bg-card py-2 pr-4 pl-2 text-foreground shadow-card hover:border-input hover:bg-card hover:text-foreground max-md:max-w-full"
              >
                {own ? (
                  <span data-app-icon data-app={own.name} className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-muted-foreground" aria-hidden>
                    <OwnIcon name={own.name} />
                  </span>
                ) : view ? (
                  <AppIcon view={view} className="size-10" />
                ) : (
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground" aria-hidden>
                    <Glyph className="size-5" />
                  </span>
                )}
                <span className="truncate">{f.name}</span>
              </Button>
            </FileMenu>
          </li>
        );
      })}
    </ul>
  );
}

// --- failure ---------------------------------------------------------------------

/** A failure explained: the channel's message (as JSON when it is), then how
 *  to fix it, with the action that does when the card is given one. */
export function Failure({ error, children, fix }: { error: ToolError; children?: ReactNode; fix?: ReactNode }) {
  return (
    <div className="grid gap-3">
      {children ?? (error.message ? <Mono>{error.message}</Mono> : null)}
      {error.hint || fix ? (
        <div className="flex flex-wrap items-center gap-3 rounded-md bg-wash px-3 py-2">
          {error.hint ? <p className="min-w-0 flex-1 text-ui text-muted-foreground">{error.hint}</p> : <span className="flex-1" />}
          {fix}
        </div>
      ) : null}
    </div>
  );
}

const HTTP: Record<number, string> = {
  200: "OK", 201: "Created", 202: "Accepted", 204: "No Content", 301: "Moved", 302: "Found", 304: "Not Modified",
  400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed",
  408: "Request Timeout", 409: "Conflict", 410: "Gone", 413: "Payload Too Large", 415: "Unsupported Media Type",
  422: "Unprocessable Entity", 429: "Too Many Requests", 500: "Internal Server Error", 501: "Not Implemented",
  502: "Bad Gateway", 503: "Service Unavailable", 504: "Gateway Timeout",
};

export function httpReason(code: number): string {
  return HTTP[code] ?? "";
}

/** A refusal or raw error code as words: "malformed_call" → "Malformed call". */
export function words(code: string): string {
  const s = code.replace(/[_:]+/g, " ").trim();
  return s ? s[0]!.toUpperCase() + s.slice(1) : "Failed";
}
