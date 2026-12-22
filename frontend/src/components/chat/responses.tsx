"use client";

// A tool's response, read the way its own channel would show it — from the
// model-facing result string alone, the one contract the console receives:
//
//   Rest      the response body as JSON (a 2xx; the exact code is not sent),
//             a staged file's facts, or {"ok":false,"error":"HTTP 404",…}
//   Postgres  {columns, rows, rowcount} | {rowcount}, or "SQLSTATE …" on failure
//   Python /  stdout, then a "## stderr" block, then "## staged files" (one
//   Bash      JSON line each, the attachment shape); "exit:N" / "timeout" on failure
//   Search    `id — title` + snippet blocks between `---`, notes before, facets after
//   GetDocs   contracts between `---`, a closing `missing:` line
//   Recall …  {ok, memories:[…]} | {ok, id, state}; Fold … {ok, folded:[…]}
//
// Each reading is a status for the band (what happened, in the channel's
// words) and one or more views; Raw — the text verbatim — is always last.
import { PointerChip } from "./pointers";
import Link from "next/link";
import type { ReactNode } from "react";
import { Icons } from "@/lib/icons";
import { State } from "@/components/app/state";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Prose } from "@/components/vasishta/markdown";
import { argsOf, resultMarkdown, sizeOf, type Attachment } from "@/lib/chat-stream";
import { docHref } from "@/lib/search-url";
import { cn } from "@/lib/utils";
import { Clamp, Highlighted, JsonTree, cellFace, parseJson, tableOf, type Json } from "./code";
import { Note, Ticket, TimerLine } from "./request";
import { FileTiles, plural } from "./tools/kit";
import { Mark } from "@/lib/marks";
import { FileMenu } from "@/components/os/apps/open-with";
import { appAddress } from "@/components/os/apps/registry";

export type View = {
  key: string;
  label: string;
  long: boolean;
  render: () => ReactNode;
  /** Runs edge to edge in the card — a terminal pane, a grid — instead of padded. */
  flush?: boolean;
};
export type Reading = {
  status: ReactNode;
  views: View[];
};

type Ctx = {
  name: string;
  body: string;
  failed: boolean;
  /** The call's arguments — a reminder's message, a question's options. */
  args?: unknown;
  onOpenFile?: (file: Attachment) => void;
};

const LONG = 1600;
const ROW_CAP = 50;

export function readResponse(ctx: Ctx): Reading {
  const raw: View = {
    key: "raw",
    label: "Raw",
    long: ctx.body.length > LONG,
    render: () => (
      <pre className="font-mono text-ui leading-6 break-words whitespace-pre-wrap text-muted-foreground">
        {ctx.body || "empty"}
      </pre>
    ),
  };
  const response = ctx.name === "rest" ? restResponseOf(ctx.body) : null;
  const reading: Reading = response ? restResponse(ctx, response) : ctx.failed ? failure(ctx) : success(ctx);
  // A short result the status already says in full ("3 rows affected",
  // "Memory #12 saved") needs no body; copy still holds the text.
  if (reading.views.length === 0 && ctx.body.length < 240) return { status: reading.status, views: [] };
  return { ...reading, views: [...reading.views, raw] };
}

// --- outcome -------------------------------------------------------------------

/** A step's result in a few words, for its row on the rail — "8 hits",
 *  "200 · 30 items", "Exit 1", "3 folded" — read from the same string the
 *  card reads. */
export function outcomeOf(name: string, body: string, failed: boolean): string {
  const response = name === "rest" ? restResponseOf(body) : null;
  if (response) {
    const head = response.status >= 400 ? `${response.status} ${response.reason}`.trim() : String(response.status);
    if (response.status >= 400) return head;
    if (response.staged) return `${head} · file`;
    const b = response.body;
    if (Array.isArray(b)) return `${head} · ${b.length} item${b.length === 1 ? "" : "s"}`;
    const table = b !== null && b !== undefined && typeof b === "object" ? tableOf(b) : null;
    return table ? `${head} · ${table.rows.length} ${table.name ?? "items"}` : head;
  }
  if (failed) {
    const rec = asRecord(parseJson(body)) ?? {};
    const refusal = typeof rec.refusal === "string" ? rec.refusal : "";
    return refusal ? refusal.replace(/_/g, " ") : failureLabel(name, typeof rec.error === "string" ? rec.error : "");
  }
  const rec = asRecord(parseJson(body));
  const n = (k: string) => (rec && Array.isArray(rec[k]) ? (rec[k] as Json[]).length : null);
  const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
  switch (name) {
    case "Postgres":
      if (rec && Array.isArray(rec.rows)) return plural(rec.rows.length, "row");
      return rec && typeof rec.rowcount === "number" ? `${rec.rowcount} affected` : "done";
    case "python":
    case "bash": {
      const { stdout, files } = sandboxParts(body);
      const lines = stdout ? stdout.split("\n").length : 0;
      return ["Exit 0", lines ? plural(lines, "line") : "", files.length ? plural(files.length, "file") : ""].filter(Boolean).join(" · ");
    }
    case "search": {
      const found = searchParts(body);
      return found.total === 0 ? "no hits" : `${plural(found.hits.length, "hit")} of ${found.total}`;
    }
    case "fetch": {
      const docs = documentsOf(body).length;
      return plural(docs, "doc");
    }
    case "install":
    case "uninstall": {
      const rows = parseJson(body);
      if (!Array.isArray(rows)) return "done";
      const refused = rows.filter((r) => typeof asRecord(r)?.refusal === "string").length;
      const fine = rows.length - refused;
      const checked = rows.some((r) => asRecord(asRecord(r)?.installed)?.written === false);
      const word = name === "uninstall" ? "removed" : checked ? "checked" : "installed";
      return [`${fine} ${word}`, refused ? `${refused} refused` : ""].filter(Boolean).join(" · ");
    }
    case "update": {
      const rows = parseJson(body);
      if (!Array.isArray(rows)) return "done";
      const done = rows.map((r) => asRecord(asRecord(r)?.updated)).filter((d): d is { [key: string]: Json } => d !== null);
      const sum = (k: string) => done.reduce((n, d) => n + Number(d[k] ?? 0), 0);
      const refused = rows.length - done.length;
      return [
        done.length ? changesOf({ added: sum("added"), changed: sum("changed"), dropped: sum("dropped") }) : "",
        refused ? `${refused} refused` : "",
      ]
        .filter(Boolean)
        .join(" · ");
    }
    case "recall":
      return Array.isArray(parseJson(body)) ? plural((parseJson(body) as Json[]).length, "memory", "memories") : "done";
    case "remember":
      return "kept";
    case "revise":
      return "revised";
    case "forget":
      return "forgotten";
    case "schedule":
      return rec && typeof rec.state === "string" ? String(rec.state) : "set";
    case "scheduled":
      return Array.isArray(parseJson(body)) ? plural((parseJson(body) as Json[]).length, "timer") : "done";
    case "unschedule":
      return "removed";
    case "fold":
      return "folded";
    case "unfold":
      return "unfolded";
    case "read":
      return body.trim().startsWith("[") ? "table" : plural(body.split("\n").length, "line");
    case "Web":
      return body.startsWith("staged_file ") ? "read" : body.trim() === "no results" ? "no results" : plural(body.split(/^---$/m).length, "result");
    case "Recall":
      return n("memories") !== null ? plural(n("memories")!, "memory", "memories") : "done";
    case "Remember":
      return "saved";
    case "Revise":
      return "revised";
    case "Forget":
      return "forgotten";
    case "Fold":
    case "Unfold":
    case "Offload": {
      const k = `${name.toLowerCase()}ed`;
      return n(k) !== null ? `${n(k)} ${k}` : "done";
    }
    case "Remind":
      return "set";
    case "Reschedule":
      return "moved";
    case "Cancel":
      return "cancelled";
    case "Timers":
      return n("timers") !== null ? `${n("timers")} coming` : "done";
    case "Toolkit": {
      const m = /^(.*) — loaded/.exec(body.trim());
      return m ? `${m[1]!.split(", ").length} loaded` : "done";
    }
    case "Spawn":
      return "started";
    case "Ask": {
      if (!rec || !("answer" in rec)) return "answered";
      const a = rec.answer;
      if (a === null) return "cancelled";
      return Array.isArray(a) ? a.map(String).join(", ") : typeof a === "boolean" ? (a ? "yes" : "no") : String(a);
    }
    case "Man":
      return rec && Array.isArray(rec.topics) ? `${rec.topics.length} topics` : rec && typeof rec.title === "string" ? rec.title : "read";
    case "Audio":
    case "Video":
      return body.trim().split("\n")[0] ?? "done";
    case "web":
      return outcomeOf("rest", body, failed);
    case "grpc":
      return rec && typeof rec.status === "string" ? rec.status : "done";
    case "graphql": {
      const errors = rec && Array.isArray(rec.errors) ? rec.errors.length : 0;
      return [rec && typeof rec.status === "number" ? String(rec.status) : "", errors ? plural(errors, "error") : ""].filter(Boolean).join(" · ") || "done";
    }
    case "postgres":
    case "sqlite":
    case "mysql":
    case "sqlserver":
    case "clickhouse":
    case "snowflake":
    case "bigquery":
    case "redis":
    case "mongodb": {
      const error = asRecord(rec?.error);
      if (error) return typeof error.code === "string" || typeof error.code === "number" ? String(error.code) : "failed";
      if (n("documents") !== null) return plural(n("documents")!, "document");
      if (n("rows") !== null) return plural(n("rows")!, "row");
      return rec && typeof rec.rowcount === "number" ? `${rec.rowcount} affected` : "done";
    }
    case "new":
      return "started";
    case "fork":
      return rec && typeof rec.state === "string" ? rec.state : "done";
    case "join":
    case "ps": {
      const chats = parseJson(body);
      return Array.isArray(chats) ? plural(chats.length, "chat") : "done";
    }
    case "stop":
      return n("chats") !== null ? `${n("chats")} stopped` : "done";
    case "tell":
      return "told";
    default:
      return "done";
  }
}

// --- failure -------------------------------------------------------------------

const HTTP: Record<number, string> = {
  400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed",
  408: "Request Timeout", 409: "Conflict", 410: "Gone", 413: "Payload Too Large", 415: "Unsupported Media Type",
  422: "Unprocessable Entity", 429: "Too Many Requests", 500: "Internal Server Error", 501: "Not Implemented",
  502: "Bad Gateway", 503: "Service Unavailable", 504: "Gateway Timeout",
};

const SQLSTATE: Record<string, string> = {
  "42P01": "undefined table", "42703": "undefined column", "42601": "syntax error", "42883": "undefined function",
  "42501": "insufficient privilege", "23505": "unique violation", "23503": "foreign key violation",
  "23502": "not-null violation", "22P02": "invalid input", "57014": "query cancelled", "25006": "read-only transaction",
};
const SQLCLASS: Record<string, string> = {
  "08": "connection", "22": "data exception", "23": "integrity constraint", "25": "transaction state",
  "28": "authorization", "3D": "invalid database", "3F": "invalid schema", "40": "rollback", "42": "syntax or access rule",
  "53": "insufficient resources", "57": "operator intervention", "58": "system error",
};

/** The failure's own words, read per channel: "404 Not Found", "SQLSTATE 42P01
 *  · undefined table", "Exit 1", "Timed out" — the raw signal otherwise. */
function failureLabel(name: string, error: string): string {
  const http = /^HTTP (\d{3})$/.exec(error);
  if (http) {
    const code = Number(http[1]);
    return `${code} ${HTTP[code] ?? ""}`.trim();
  }
  if (error.startsWith("transport_error:")) return `Connection failed · ${error.slice(16)}`;
  const sql = /^SQLSTATE (\w{5})$/.exec(error);
  if (sql) {
    const code = sql[1]!;
    return `SQLSTATE ${code} · ${SQLSTATE[code] ?? SQLCLASS[code.slice(0, 2)] ?? "error"}`;
  }
  const exit = /^exit:(\d+)$/.exec(error);
  if (exit) return `Exit ${exit[1]}`;
  if (error === "timeout") return "Timed out";
  if (error === "oom") return "Out of memory";
  return error || `${name} failed`;
}

function failure(ctx: Ctx): { status: ReactNode; views: View[] } {
  const o = parseJson(ctx.body);
  const rec = o !== null && typeof o === "object" && !Array.isArray(o) ? o : {};
  const error = typeof rec.error === "string" ? rec.error : "";
  const refusal = typeof rec.refusal === "string" ? rec.refusal : "";
  const message = typeof rec.message === "string" ? rec.message : "";
  const label = refusal ? `Refused · ${refusal.replace(/_/g, " ")}` : failureLabel(ctx.name, error || (typeof rec.exit_code === "number" ? `exit:${rec.exit_code}` : ""));
  const status = <State state="error" label={label} className="text-xs" />;
  if (!message && ctx.name !== "python" && ctx.name !== "bash") return { status, views: [] };
  if (ctx.name === "python" || ctx.name === "bash") {
    const run = sandboxParts(ctx.body);
    const lines = (run.stderr || run.stdout || `exit ${error.replace("exit:", "")}`).trimEnd().split("\n");
    const last = lines.pop() ?? "";
    return {
      status,
      views: [
        {
          key: "error",
          label: "Error",
          long: message.length > LONG,
          flush: true,
          render: () => (
            <pre className="overflow-x-auto bg-inset px-3 py-3 font-mono text-xs leading-5 whitespace-pre-wrap">
              {lines.length ? <span className="text-muted-foreground">{lines.join("\n")}{"\n"}</span> : null}
              <span className="text-danger">{last}</span>
            </pre>
          ),
        },
      ],
    };
  }
  const inner = parseJson(message);
  return {
    status,
    views: [
      {
        key: "error",
        label: refusal ? "Refusal" : "Error",
        long: message.length > LONG,
        render: () => (
          <div className="border-l-2 border-danger pl-3">
            {inner !== undefined && typeof inner === "object" ? (
              <JsonTree value={inner} />
            ) : (
              <pre className="font-mono text-ui leading-6 break-words whitespace-pre-wrap text-foreground">{message}</pre>
            )}
          </div>
        ),
      },
    ],
  };
}

// --- success -------------------------------------------------------------------

function success(ctx: Ctx): Reading {
  switch (ctx.name) {
    case "rest":
      return rest(ctx);
    case "python":
    case "bash":
      return sandbox(ctx);
    case "search":
      return search(ctx);
    case "fetch":
      return docs(ctx);
    case "install":
    case "uninstall":
      return installed(ctx);
    case "update":
      return updated(ctx);
    case "recall":
    case "remember":
    case "revise":
    case "forget":
      return memory(ctx);
    case "schedule":
    case "scheduled":
    case "unschedule":
      return scheduled(ctx);
    case "fold":
    case "unfold":
    case "read":
      return pointers(ctx);
    case "Postgres":
      return postgres(ctx);
    case "Python":
    case "Bash":
      return sandbox(ctx);
    case "Search":
      return search(ctx);
    case "GetDocs":
      return docs(ctx);
    case "Recall":
    case "Remember":
    case "Revise":
    case "Forget":
      return memory(ctx);
    case "Fold":
    case "Unfold":
    case "Offload":
      return pointers(ctx);
    case "Web":
      return web(ctx);
    case "Remind":
    case "Reschedule":
    case "Cancel":
    case "Timers":
      return timers(ctx);
    case "Man":
      return man(ctx);
    case "Ask":
      return ask(ctx);
    case "Toolkit":
      return toolkit(ctx);
    case "Spawn":
      return spawned(ctx);
    case "web": {
      const response = restResponseOf(ctx.body);
      return response ? restResponse(ctx, response) : rest(ctx);
    }
    case "grpc":
      return grpc(ctx);
    case "graphql":
      return graphql(ctx);
    case "postgres":
    case "sqlite":
    case "mysql":
    case "sqlserver":
    case "clickhouse":
    case "snowflake":
    case "bigquery":
      return statement(ctx);
    case "redis":
      return redis(ctx);
    case "mongodb":
      return mongodb(ctx);
    case "Render":
      return { status: ok("Catalog"), views: [{ ...textView(ctx.body), label: "Catalog" }] };
    case "Audio":
    case "Video":
      return { status: ok(ctx.body.trim().split("\n")[0] || "done"), views: [] };
    default:
      return generic(ctx);
  }
}

const ok = (label: string) => <State state="ok" label={label} className="text-xs" />;

/** A staged file's facts — `{staged_file, content_type, bytes}` — as an
 *  attachment the file viewer opens. */
function stagedOf(value: Json | undefined, name?: string): Attachment | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const { staged_file, content_type, bytes } = value;
  if (typeof staged_file !== "string" || typeof bytes !== "number") return null;
  return {
    staged_file,
    content_type: typeof content_type === "string" ? content_type : "unknown",
    bytes,
    name: typeof value.name === "string" ? value.name : (name ?? staged_file.split("/").pop() ?? "file"),
  };
}

function FileChips({ files, onOpenFile }: { files: Attachment[]; onOpenFile?: (file: Attachment) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {files.map((f) => (
        <FileMenu key={f.staged_file} file={{ path: f.staged_file, name: f.name, content_type: f.content_type }} onOpen={onOpenFile && (() => onOpenFile(f))}>
          <Button
            variant="outline"
            size="xs"
            onClick={() => onOpenFile?.(f)}
            disabled={!onOpenFile}
            className="max-w-full rounded-full font-mono"
          >
            <Icons.Attach className="size-3" aria-hidden />
            <span className="truncate">{f.name}</span>
            <span className="text-muted-foreground tabular-nums">{sizeOf(f.bytes)}</span>
          </Button>
        </FileMenu>
      ))}
    </div>
  );
}

/** Records as a grid: the union of their keys as columns (first rows decide,
 *  a dozen at most), one row each, capped with the remainder named. */
function RecordGrid({ columns, rows }: { columns: string[]; rows: Array<Array<Json | undefined>> }) {
  const shown = rows.slice(0, ROW_CAP);
  return (
    <div className="-mx-3 [&_td]:h-8 [&_th]:h-8">
      <Table className="font-mono text-xs">
        <TableHeader>
          <TableRow>
            {columns.map((c) => (
              <TableHead key={c} className="font-mono">
                {c}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((row, i) => (
            <TableRow key={i}>
              {row.map((cell, j) => (
                <TableCell
                  key={j}
                  className={cn("max-w-72 truncate", typeof cell === "number" && "text-right tabular-nums")}
                  title={typeof cell === "string" ? cell : undefined}
                >
                  {cellFace(cell)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {rows.length > ROW_CAP ? (
        <p className="px-3 pt-2 text-xs text-muted-foreground">
          Showing {ROW_CAP} of {rows.length} rows — Raw holds them all.
        </p>
      ) : null}
    </div>
  );
}

function recordColumns(rows: { [key: string]: Json }[]): string[] {
  const seen: string[] = [];
  for (const row of rows.slice(0, ROW_CAP)) for (const k of Object.keys(row)) if (!seen.includes(k)) seen.push(k);
  return seen.slice(0, 12);
}

function rest(ctx: Ctx): { status: ReactNode; views: View[] } {
  if (ctx.body.trim() === "ok") return { status: ok("2xx · no content"), views: [] };
  const value = parseJson(ctx.body);
  const staged = stagedOf(value);
  if (staged) {
    return {
      status: ok(`2xx · ${staged.content_type}`),
      views: [
        {
          key: "file",
          label: "File",
          long: false,
          render: () => (
            <div className="grid gap-2">
              <p className="text-xs text-muted-foreground">The body was staged instead of inlined.</p>
              <FileChips files={[staged]} onOpenFile={ctx.onOpenFile} />
            </div>
          ),
        },
      ],
    };
  }
  if (value === undefined) return { status: ok("2xx"), views: [textView(ctx.body)] };
  if (typeof value === "string") {
    const lang = value.trimStart().startsWith("<") ? "xml" : "";
    return {
      status: ok("2xx · text"),
      views: [
        {
          key: "body",
          label: "Body",
          long: value.length > LONG,
          render: () =>
            lang ? (
              <Highlighted code={value} lang={lang} />
            ) : (
              <pre className="font-mono text-ui leading-6 break-words whitespace-pre-wrap text-foreground">{value}</pre>
            ),
        },
      ],
    };
  }
  const table = tableOf(value);
  const views: View[] = [];
  if (table) {
    const columns = recordColumns(table.rows);
    views.push({
      key: "table",
      label: table.name ? `Table · ${table.name}` : "Table",
      long: table.rows.length > 12,
      render: () => <RecordGrid columns={columns} rows={table.rows.map((r) => columns.map((c) => r[c]))} />,
    });
  }
  views.push({ key: "pretty", label: "Pretty", long: ctx.body.length > LONG, render: () => <JsonTree value={value} /> });
  const shape = Array.isArray(value)
    ? `${value.length} item${value.length === 1 ? "" : "s"}`
    : table
      ? `${table.rows.length} ${table.name ?? "records"}`
      : "JSON";
  return { status: ok(`2xx · ${shape}`), views };
}

type RestResponse = {
  status: number;
  reason: string;
  ms: number | null;
  headers: [string, string][];
  contentType: string;
  body: Json | undefined;
  staged: Attachment | null;
};

/** The rest tool's response object — the same shape for every status — or null. */
function restResponseOf(body: string): RestResponse | null {
  const v = parseJson(body);
  if (v === null || typeof v !== "object" || Array.isArray(v)) return null;
  if (typeof v.status !== "number" || !("elapsed_ms" in v)) return null;
  const headers: [string, string][] =
    v.headers && typeof v.headers === "object" && !Array.isArray(v.headers)
      ? Object.entries(v.headers).map(([k, x]) => [k, String(x)])
      : [];
  return {
    status: v.status,
    reason: typeof v.reason === "string" ? v.reason : (HTTP[v.status] ?? ""),
    ms: typeof v.elapsed_ms === "number" ? v.elapsed_ms : null,
    headers,
    contentType: (headers.find(([k]) => k === "content-type")?.[1] ?? "").split(";")[0]!.trim(),
    body: v.body === null ? undefined : v.body,
    staged: keptOf(v.file),
  };
}

/** A file the agent's server kept (`{path, content_type, bytes, name}`), as the viewer opens it. */
function keptOf(value: Json | undefined): Attachment | null {
  const rec = asRecord(value);
  if (!rec || typeof rec.path !== "string" || typeof rec.bytes !== "number") return null;
  return {
    staged_file: rec.path,
    content_type: typeof rec.content_type === "string" ? rec.content_type : "application/octet-stream",
    bytes: rec.bytes,
    name: typeof rec.name === "string" && rec.name ? rec.name : (rec.path.split("/").pop() ?? "file"),
  };
}

function errorLine(body: Json | undefined): string {
  if (typeof body === "string") return body.split("\n")[0] ?? "";
  if (!body || typeof body !== "object" || Array.isArray(body)) return "";
  const e = body.error;
  if (typeof body.message === "string") return body.message;
  if (e && typeof e === "object" && !Array.isArray(e) && typeof e.message === "string") return e.message;
  if (typeof e === "string") return e;
  return "";
}

/** The response read the way an API client shows it: the status as the
 *  verdict, then the body in the view its shape asks for — a table for a
 *  list of records, a tree for a record, the text for text, the file when it
 *  was staged — with the headers one tab away. */
function restResponse(ctx: Ctx, r: RestResponse): { status: ReactNode; views: View[] } {
  const failed = r.status >= 400;
  const tone = failed ? "danger" : r.status >= 300 ? "info" : "success";
  const facts = [r.contentType, r.ms !== null ? `${r.ms} ms` : ""].filter(Boolean).join(" · ");
  const status = (
    <span className="flex items-center gap-3">
      <State state={String(r.status)} tone={tone} label={`${r.status} ${r.reason}`.trim()} className="text-xs" />
      {facts ? <span>{facts}</span> : null}
    </span>
  );
  const views: View[] = [];
  const message = failed ? errorLine(r.body) : "";
  if (message) {
    views.push({
      key: "error",
      label: "Error",
      long: false,
      render: () => <p className="text-ui leading-6 text-foreground">{message}</p>,
    });
  }
  if (r.staged) {
    const staged = r.staged;
    views.push({
      key: "file",
      label: "File",
      long: false,
      render: () => (
        <div className="grid gap-2">
          <p className="text-xs text-muted-foreground">
            The body was too large to show inline, so it was kept where the sandbox reads it:{" "}
            <span className="font-mono text-foreground">{staged.staged_file}</span>
          </p>
          <FileTiles files={[staged]} onOpenFile={ctx.onOpenFile} />
        </div>
      ),
    });
  } else if (r.body !== undefined) {
    const value = r.body;
    if (typeof value === "string") {
      views.push({
        key: "body",
        label: "Body",
        long: value.length > LONG,
        render: () =>
          value.trimStart().startsWith("<") ? (
            <Highlighted code={value} lang="xml" />
          ) : (
            <pre className="font-mono text-ui leading-6 break-words whitespace-pre-wrap text-foreground">{value}</pre>
          ),
      });
    } else {
      const table = typeof value === "object" && value !== null ? tableOf(value) : null;
      if (table && !failed) {
        const columns = recordColumns(table.rows);
        views.push({
          key: "table",
          label: "Table",
          long: table.rows.length > 12,
          flush: true,
          render: () => (
            <div className="px-3">
              <RecordGrid columns={columns} rows={table.rows.map((row) => columns.map((c) => row[c]))} />
            </div>
          ),
        });
      }
      if (typeof value === "object" && value !== null) {
        views.push({ key: "tree", label: "Tree", long: JSON.stringify(value).length > LONG, render: () => <JsonTree value={value} /> });
      } else {
        views.push({ key: "body", label: "Body", long: false, render: () => <span className="font-mono text-ui">{String(value)}</span> });
      }
    }
  }
  if (r.headers.length) {
    views.push({
      key: "headers",
      label: `Headers ${r.headers.length}`,
      long: r.headers.length > 16,
      render: () => (
        <dl className="grid grid-cols-[minmax(8rem,max-content)_minmax(0,1fr)] gap-x-4 gap-y-1 font-mono text-xs">
          {r.headers.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="min-w-0 break-all text-foreground">{v}</dd>
            </div>
          ))}
        </dl>
      ),
    });
  }
  if (views.length === 0 || (views.length === 1 && views[0]!.key === "headers")) {
    views.unshift({ key: "empty", label: "Body", long: false, render: () => <p className="text-xs text-muted-foreground">No body.</p> });
  }
  return { status, views };
}

function postgres(ctx: Ctx): { status: ReactNode; views: View[] } {
  const value = parseJson(ctx.body);
  const rec = value !== null && typeof value === "object" && !Array.isArray(value) ? value : null;
  const rowcount = typeof rec?.rowcount === "number" ? rec.rowcount : null;
  if (rec && Array.isArray(rec.columns) && Array.isArray(rec.rows)) {
    const columns = rec.columns.map(String);
    const rows = rec.rows.map((r) => (Array.isArray(r) ? r : [r]));
    const n = rows.length;
    return {
      status: ok(`${n} row${n === 1 ? "" : "s"} · ${columns.length} column${columns.length === 1 ? "" : "s"}`),
      views: [
        {
          key: "result",
          label: "Result",
          long: n > 12,
          render: () =>
            n === 0 ? (
              <p className="text-xs text-muted-foreground">The statement returned no rows.</p>
            ) : (
              <RecordGrid columns={columns} rows={rows} />
            ),
        },
      ],
    };
  }
  if (rowcount !== null) {
    return { status: ok(`${rowcount} row${rowcount === 1 ? "" : "s"} affected`), views: [] };
  }
  return generic(ctx);
}

/** What came back, in the views the REST card gives a body: a table, a tree,
 *  the file it was kept in, the headers. Only the views; each tool says its own status. */
function bodyViews(ctx: Ctx, body: Json | undefined, file: Json | undefined, headers: Json | undefined, failed: boolean): View[] {
  const shown = restResponse(ctx, {
    status: failed ? 500 : 200,
    reason: "",
    ms: null,
    headers: Object.entries(asRecord(headers) ?? {}).map(([k, v]) => [k, String(v)]),
    contentType: "",
    body: body === null ? undefined : body,
    staged: keptOf(file),
  });
  return shown.views;
}

/** The facts beside a status: how long it took. */
function took(rec: { [key: string]: Json }): ReactNode {
  return typeof rec.elapsed_ms === "number" ? <span>{rec.elapsed_ms} ms</span> : null;
}

/** A gRPC answer: its status by gRPC's own name, then the message as REST's body is shown. */
function grpc(ctx: Ctx): Reading {
  const rec = asRecord(parseJson(ctx.body));
  if (!rec || !("elapsed_ms" in rec)) return generic(ctx);
  const code = typeof rec.status === "string" ? rec.status : "no status";
  const reason = typeof rec.reason === "string" ? rec.reason : "";
  const failed = code !== "OK";
  const status = (
    <span className="flex items-center gap-3">
      <State state={code} tone={failed ? "danger" : "success"} label={[code, failed ? reason : ""].filter(Boolean).join(" · ")} className="text-xs" />
      {took(rec)}
    </span>
  );
  return { status, views: bodyViews(ctx, rec.body, rec.file, rec.headers, failed) };
}

/** A GraphQL answer: the HTTP status, the data, and the errors apart, since 200 can carry them. */
function graphql(ctx: Ctx): Reading {
  const rec = asRecord(parseJson(ctx.body));
  if (!rec || typeof rec.status !== "number") return generic(ctx);
  const errors = Array.isArray(rec.errors) ? rec.errors : [];
  const data = rec.data ?? rec.body;
  const failed = rec.status >= 400 || (errors.length > 0 && (data === null || data === undefined));
  const tone = failed ? "danger" : errors.length ? "warning" : "success";
  const label = [`${rec.status} ${typeof rec.reason === "string" ? rec.reason : ""}`.trim(), errors.length ? plural(errors.length, "error") : ""].filter(Boolean).join(" · ");
  const status = (
    <span className="flex items-center gap-3">
      <State state={String(rec.status)} tone={tone} label={label} className="text-xs" />
      {took(rec)}
    </span>
  );
  const views = bodyViews(ctx, data, rec.file, rec.headers, failed);
  if (errors.length) views.unshift({ key: "errors", label: `Errors ${errors.length}`, long: JSON.stringify(errors).length > LONG, render: () => <JsonTree value={errors} /> });
  return { status, views };
}

/** What a database said was wrong: its code, its words, and the detail and hint Postgres adds. */
function databaseError(error: { [key: string]: Json }): Reading {
  const code = typeof error.code === "string" || typeof error.code === "number" ? String(error.code) : "";
  const named = typeof error.name === "string" ? error.name : "";
  const lines = ["message", "detail", "hint"].map((k) => error[k]).filter((v): v is string => typeof v === "string" && v !== "");
  return {
    status: <State state="error" label={[code, named].filter(Boolean).join(" · ") || "Failed"} className="text-xs" />,
    views: [
      {
        key: "error",
        label: "Error",
        long: false,
        render: () => (
          <div className="grid gap-1 border-l-2 border-danger pl-3">
            {lines.map((line, i) => (
              <p key={i} className={cn("text-ui leading-6 break-words", i === 0 ? "text-foreground" : "text-muted-foreground")}>
                {line}
              </p>
            ))}
          </div>
        ),
      },
    ],
  };
}

/** A SQL database's answer: its error, the file a large answer was kept in, else its rows. */
function statement(ctx: Ctx): Reading {
  const rec = asRecord(parseJson(ctx.body));
  const error = asRecord(rec?.error);
  if (error) return databaseError(error);
  if (rec && keptOf(rec.file)) return { status: ok("kept in a file"), views: bodyViews(ctx, undefined, rec.file, undefined, false) };
  return postgres(ctx);
}

/** A Redis answer: its error, else the reply as it came. */
function redis(ctx: Ctx): Reading {
  const error = asRecord(asRecord(parseJson(ctx.body))?.error);
  return error ? databaseError(error) : generic(ctx);
}

/** A MongoDB answer: its error, else the documents a read found or the reply a command gave. */
function mongodb(ctx: Ctx): Reading {
  const rec = asRecord(parseJson(ctx.body));
  if (!rec) return generic(ctx);
  const error = asRecord(rec.error);
  if (error) return databaseError(error);
  const documents = Array.isArray(rec.documents) ? rec.documents : null;
  const status = (
    <span className="flex items-center gap-3">
      {ok(documents ? plural(documents.length, "document") : "ok")}
      {took(rec)}
    </span>
  );
  return { status, views: bodyViews(ctx, documents ?? rec.body, rec.file, undefined, false) };
}

/** The sandbox's REPL text, back into its parts. */
function sandboxParts(body: string): { stdout: string; stderr: string; files: Attachment[]; cut: boolean } {
  const rec = asRecord(parseJson(body));
  if (!rec) return { stdout: body.trimEnd(), stderr: "", files: [], cut: false };
  const files = Array.isArray(rec.files) ? rec.files.map(keptOf).filter((f): f is Attachment => f !== null) : [];
  return {
    stdout: typeof rec.stdout === "string" ? rec.stdout.trimEnd() : "",
    stderr: typeof rec.stderr === "string" ? rec.stderr.trim() : "",
    files,
    cut: rec.cut === true,
  };
}

/** The files a sandbox run made, for the cards under its fold (work.tsx); none for any other call. */
export function filesOf(name: string, body: string): Attachment[] {
  return name === "python" || name === "bash" ? sandboxParts(body).files : [];
}

function sandbox(ctx: Ctx): Reading {
  const { stdout, stderr, files, cut } = sandboxParts(ctx.body);
  const lines = stdout ? stdout.split("\n").length : 0;
  const note = [
    lines ? `${lines} line${lines === 1 ? "" : "s"}` : "no output",
    cut ? "cut" : "",
    stderr ? "stderr" : "",
    files.length ? `${files.length} file${files.length === 1 ? "" : "s"} made` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    status: (
      <span className="flex items-center gap-3">
        <State state="ok" label="Exit 0" className="text-xs" />
        <span>{note}</span>
      </span>
    ),
    views: [
      {
        key: "output",
        label: "Output",
        long: ctx.body.length > LONG,
        flush: true,
        render: () => (
          <div>
            <pre className="overflow-x-auto bg-inset px-3 py-3 font-mono text-xs leading-5 whitespace-pre-wrap">
              {stdout ? <span className="text-foreground">{stdout}</span> : <span className="text-faint">No output.</span>}
              {stderr ? (
                <>
                  {"\n"}
                  <span className="text-warning">{stderr}</span>
                </>
              ) : null}
            </pre>
            {files.length ? (
              <div className="grid gap-2 border-t border-border-muted px-3 py-3">
                <p className="label-sm">Made</p>
                <FileTiles files={files} onOpenFile={ctx.onOpenFile} />
              </div>
            ) : null}
          </div>
        ),
      },
    ],
  };
}

/** A document hit, or an app hit (`app#name`, from a search with kind app): its key is then the app's name,
 *  and `address` a default package's desktop address. */
type Hit = { id: string; service: string; key: string; searchable: string; app: boolean; address: string | null };
type FoundPage = { hits: Hit[]; total: number; facets: [string, number][] };

function searchParts(body: string): FoundPage {
  const rec = asRecord(parseJson(body));
  const list = rec && Array.isArray(rec.hits) ? rec.hits : [];
  const hits: Hit[] = [];
  for (const item of list) {
    const h = asRecord(item);
    if (!h || typeof h.id !== "string") continue;
    const service = typeof h.service === "string" ? h.service : "";
    if (h.id.startsWith("app#")) {
      const description = typeof h.description === "string" ? h.description : "";
      const address = typeof h.address === "string" ? h.address : null;
      hits.push({ id: h.id, service, key: h.id.slice("app#".length), searchable: description, app: true, address });
      continue;
    }
    if (typeof h.key !== "string") continue;
    hits.push({
      id: h.id,
      service,
      key: h.key,
      searchable: typeof h.searchable === "string" ? h.searchable : "",
      app: false,
      address: null,
    });
  }
  const facets = asRecord(rec?.facets);
  return {
    hits,
    total: rec && typeof rec.total === "number" ? rec.total : hits.length,
    facets: facets ? Object.entries(facets).map(([name, n]) => [name, typeof n === "number" ? n : 0]) : [],
  };
}

function search(ctx: Ctx): { status: ReactNode; views: View[] } {
  const { hits, total, facets } = searchParts(ctx.body);
  const empty = total === 0;
  if (!empty && hits.length === 0) return generic(ctx);
  return {
    status: (
      <State
        state={empty ? "neutral" : "ok"}
        tone={empty ? "neutral" : undefined}
        label={empty ? "No hits" : `${hits.length} of ${total}`}
        className="text-xs"
      />
    ),
    views: [
      {
        key: "results",
        label: "Results",
        long: hits.length > 5,
        flush: true,
        render: () => (
          <div>
            {empty ? <p className="px-3 py-3 text-ui text-muted-foreground">Nothing matched in the installed services.</p> : null}
            <ol className="divide-y divide-border-muted">
              {hits.map((h) => (
                <SearchHit key={h.id} hit={h} />
              ))}
            </ol>
            {facets.length ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-border-muted bg-inset/60 px-3 py-2">
                <span className="mr-1 text-xs text-faint">Matches</span>
                {facets.map(([name, n]) => (
                  <span key={name} className="rounded-sm border border-border px-2 py-px font-mono text-xs text-muted-foreground">
                    {name} {n}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ),
      },
    ],
  };
}

function SearchHit({ hit }: { hit: Hit }) {
  if (hit.app) {
    return (
      <li className="grid min-w-0 gap-1 px-3 py-3">
        <p className="flex min-w-0 items-center gap-2 text-xs text-faint">
          <Mark slug={hit.key} className="size-3" />
          <span className="min-w-0 truncate font-mono">{hit.id}</span>
          {hit.service ? (
            <>
              <span aria-hidden>›</span>
              <span className="shrink-0">{hit.service}</span>
            </>
          ) : null}
        </p>
        <Link href={hit.address ?? appAddress(hit.key)} className="text-read leading-6 text-foreground hover:underline">
          {hit.searchable}
        </Link>
      </li>
    );
  }
  return (
    <li className="grid min-w-0 gap-1 px-3 py-3">
      <p className="flex min-w-0 items-center gap-2 text-xs text-faint">
        <Mark slug={hit.service} className="size-3" />
        <span className="shrink-0">{hit.service}</span>
        <span aria-hidden>›</span>
        <span className="min-w-0 truncate font-mono">{hit.key}</span>
      </p>
      <Link href={docHref({ id: hit.id })} className="text-read leading-6 text-foreground hover:underline">
        {hit.searchable}
      </Link>
    </li>
  );
}

/** The fetch reply: one document per key, as written. */
function documentsOf(body: string): { [key: string]: Json }[] {
  const list = parseJson(body);
  return Array.isArray(list) ? list.map(asRecord).filter((c): c is { [key: string]: Json } => c !== null) : [];
}

function docs(ctx: Ctx): { status: ReactNode; views: View[] } {
  const documents = documentsOf(ctx.body);
  return {
    status: ok(`${documents.length} document${documents.length === 1 ? "" : "s"}`),
    views: [
      {
        key: "documents",
        label: "Documents",
        long: ctx.body.length > LONG,
        render: () => (
          <div className="grid gap-4 divide-y divide-border-muted [&>*:not(:first-child)]:pt-4">
            {documents.map((doc, i) => {
              // Each document opens with its pointer, document#id, the one a call cites; the
              // rest is the operation as the service's documentation wrote it.
              const pointer = typeof doc.document === "string" ? doc.document : null;
              const { document: _document, ...rest } = doc;
              void _document;
              const content = String(doc.content ?? "");
              const parsed = doc.content === undefined ? rest : parseJson(content);
              return (
                <div key={pointer ?? String(doc.key ?? i)} className="grid gap-2">
                  <p className="flex items-center gap-2 font-mono text-xs">
                    {pointer ? <PointerChip pointer={pointer} own /> : <span className="text-foreground">{String(doc.key)}</span>}
                    {doc.writes === true ? <span className="text-muted-foreground">· writes</span> : null}
                  </p>
                  {parsed !== null && typeof parsed === "object" ? (
                    <JsonTree value={parsed} />
                  ) : (
                    <pre className="whitespace-pre-wrap font-mono text-xs text-muted-foreground">{content}</pre>
                  )}
                </div>
              );
            })}
          </div>
        ),
      },
    ],
  };
}

function memory(ctx: Ctx): { status: ReactNode; views: View[] } {
  const value = parseJson(ctx.body);
  if (Array.isArray(value)) {
    const list = value.map(asRecord).filter((m): m is { [key: string]: Json } => m !== null);
    return {
      status: ok(`${list.length} memor${list.length === 1 ? "y" : "ies"}`),
      views: [
        {
          key: "memories",
          label: "Memories",
          long: list.length > 6,
          render: () =>
            list.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nothing recalled.</p>
            ) : (
              <ul className="grid gap-4">
                {list.map((m) => (
                  <li key={String(m.id)} className="grid gap-1">
                    <p className="flex items-center gap-2 text-xs text-faint">
                      memory #{String(m.id)}
                      {typeof m.similarity === "number" ? <span>· {m.similarity.toFixed(2)}</span> : null}
                      {typeof m.shown === "number" ? <span>· shown {m.shown} · named {String(m.used ?? 0)}</span> : null}
                    </p>
                    <Note kind={String(m.kind ?? "fact")} tags={[]} body={String(m.body ?? "")} />
                  </li>
                ))}
              </ul>
            ),
        },
      ],
    };
  }
  const rec = asRecord(value);
  if (rec && rec.id !== undefined) {
    const verb = { remember: "kept", revise: "revised", forget: "forgotten" }[ctx.name] ?? "done";
    const views: View[] =
      typeof rec.body === "string"
        ? [{ key: "memory", label: "Memory", long: false, render: () => <Note kind={String(rec.kind ?? "fact")} tags={[]} body={String(rec.body)} /> }]
        : [];
    return { status: ok(`Memory #${String(rec.id)} ${verb}`), views };
  }
  return generic(ctx);
}

/** A timer as the model sees it back: its id, label, line and outcome; a
 *  listing is one such line per timer, nearest first when a query was asked. */
function scheduled(ctx: Ctx): { status: ReactNode; views: View[] } {
  const value = parseJson(ctx.body);
  const line = (rec: { [key: string]: Json }, struck = false) => (
    <div className="grid gap-1">
      <p className="flex items-center gap-2 text-xs text-faint">
        timer {String(rec.id ?? "")}
        {typeof rec.label === "string" ? <span className="text-muted-foreground">· {rec.label}</span> : null}
        {typeof rec.similarity === "number" ? <span>· {rec.similarity.toFixed(2)}</span> : null}
      </p>
      <TimerLine cron={String(rec.cron ?? "")} outcome={asRecord(rec.outcome) ?? {}} struck={struck} />
    </div>
  );
  if (Array.isArray(value)) {
    const list = value.map(asRecord).filter((t): t is { [key: string]: Json } => t !== null);
    return {
      status: ok(`${list.length} timer${list.length === 1 ? "" : "s"}`),
      views: [
        {
          key: "timers",
          label: "Timers",
          long: list.length > 6,
          render: () =>
            list.length === 0 ? (
              <p className="text-xs text-muted-foreground">No timers.</p>
            ) : (
              <ul className="grid gap-4">
                {list.map((t) => (
                  <li key={String(t.id)}>{line(t)}</li>
                ))}
              </ul>
            ),
        },
      ],
    };
  }
  const rec = asRecord(value);
  if (rec && typeof rec.id === "string") {
    const removed = ctx.name === "unschedule";
    const verb = removed ? "removed" : rec.state === "live" ? "set" : String(rec.state ?? "set");
    return {
      status: ok(`Timer ${rec.id} ${verb}`),
      views: [{ key: "timer", label: "Timer", long: false, render: () => line(rec, removed) }],
    };
  }
  return generic(ctx);
}

/** A fold or an unfold says only that it happened — the row carries the
 *  reason and the count; a read gives the result's text as it was saved, or,
 *  asked for nothing, the table of every result as rows. */
function pointers(ctx: Ctx): { status: ReactNode; views: View[] } {
  if (ctx.name === "read") {
    if (argsOf(ctx.args).pointer) return { status: ok(`${ctx.body.split("\n").length} lines`), views: [{ ...textView(ctx.body), label: "Text" }] };
    return { status: ok("table"), views: generic(ctx).views };
  }
  return { status: ok(ctx.name === "fold" ? "folded" : "unfolded"), views: [] };
}

/** An install's facts, or an uninstall's name. */
/** A batch's outcomes, one row per service: what landed, what was refused and why. */
function installed(ctx: Ctx): { status: ReactNode; views: View[] } {
  const value = parseJson(ctx.body);
  if (!Array.isArray(value)) return generic(ctx);
  const rows = value.map(asRecord).filter((r): r is { [key: string]: Json } => r !== null);
  const refused = rows.filter((r) => typeof r.refusal === "string");
  const fine = rows.length - refused.length;
  if (ctx.name === "uninstall") {
    const status = ok([`${fine} removed`, refused.length ? `${refused.length} refused` : ""].filter(Boolean).join(" · "));
    const cells = rows.map((r) => [r.name, r.refusal ?? "removed", r.message ?? ""]);
    return { status, views: [{ key: "rows", label: "Services", long: rows.length > 12, render: () => <RecordGrid columns={["name", "state", "message"]} rows={cells} /> }] };
  }
  const checked = rows.some((r) => asRecord(r.installed)?.written === false);
  // The verdict wears the batch's worst news: all in, some refused, none in.
  const status = (
    <State
      state="ok"
      tone={refused.length === 0 ? "success" : fine ? "warning" : "danger"}
      label={[`${fine} ${checked ? "checked" : "installed"}`, refused.length ? `${refused.length} refused` : ""].filter(Boolean).join(" · ")}
      className="text-xs"
    />
  );
  const outcomes: Outcome[] = rows.map((r) => {
    const done = asRecord(r.installed);
    const facts = [
      typeof done?.operations === "number" ? `${done.operations} operations` : "",
      typeof done?.documents === "number" ? `${done.documents} documents` : "",
      typeof done?.auth === "string" ? `${done.auth} auth` : "",
    ].filter(Boolean);
    return {
      name: String(r.name ?? ""),
      refusal: typeof r.refusal === "string" ? r.refusal : null,
      // The server writes its reasons lower case; a line reads as a sentence.
      line: typeof r.message === "string" ? r.message.charAt(0).toUpperCase() + r.message.slice(1) : facts.join(" · "),
    };
  });
  const judged = rows.flatMap((r) => {
    const judgments = Array.isArray(r.judgments) ? r.judgments.map(asRecord) : [];
    return judgments.flatMap((j) => (j ? [[r.name, j.key, j.unit, j.effect, j.agrees === null ? "–" : j.agrees ? "agrees" : "differs"]] : []));
  });
  const views: View[] = [
    { key: "rows", label: "Services", long: rows.length > 8, render: () => <ServiceOutcomes outcomes={outcomes} word={checked ? "check out" : "installed"} /> },
  ];
  if (judged.length) {
    views.push({ key: "documents", label: "Documents", long: judged.length > 12, render: () => <RecordGrid columns={["service", "key", "unit", "effect", "flag"]} rows={judged} /> });
  }
  return { status, views };
}

/** What an update does to a service's documents, in one line: "3 added · 4 changed · 1 dropped". */
function changesOf(done: { [key: string]: Json }): string {
  return `${Number(done.added ?? 0)} added · ${Number(done.changed ?? 0)} changed · ${Number(done.dropped ?? 0)} dropped`;
}

/** An update's outcomes, one row per service: what changes in its documents, or why it was refused. */
function updated(ctx: Ctx): { status: ReactNode; views: View[] } {
  const value = parseJson(ctx.body);
  if (!Array.isArray(value)) return generic(ctx);
  const rows = value.map(asRecord).filter((r): r is { [key: string]: Json } => r !== null);
  const refused = rows.filter((r) => typeof r.refusal === "string");
  const fine = rows.length - refused.length;
  const checked = argsOf(ctx.args).dry_run === true;
  const status = (
    <State
      state="ok"
      tone={refused.length === 0 ? "success" : fine ? "warning" : "danger"}
      label={[`${fine} ${checked ? "checked" : "updated"}`, refused.length ? `${refused.length} refused` : ""].filter(Boolean).join(" · ")}
      className="text-xs"
    />
  );
  const outcomes: Outcome[] = rows.map((r) => {
    const done = asRecord(r.updated);
    return {
      name: String(r.name ?? ""),
      refusal: typeof r.refusal === "string" ? r.refusal : null,
      // The server writes its reasons lower case; a line reads as a sentence.
      line: typeof r.message === "string" ? r.message.charAt(0).toUpperCase() + r.message.slice(1) : done ? changesOf(done) : "",
    };
  });
  return {
    status,
    views: [{ key: "rows", label: "Services", long: rows.length > 8, render: () => <ServiceOutcomes outcomes={outcomes} word={checked ? "check out" : "updated"} /> }],
  };
}

type Outcome = { name: string; refusal: string | null; line: string };

/** A refusal code in the words a person reads. */
const REFUSED: Record<string, string> = {
  payload_invalid: "Spec not valid",
  unreachable: "Didn't answer",
  malformed_call: "Call malformed",
  unknown_service: "Unknown service",
};

/** A batch, service by service: how many landed as a split bar, then each
 *  service with its mark, the verdict in a word, and why in a line (the
 *  facts it brought in, or the reason it was refused). No codes, no grid. */
function ServiceOutcomes({ outcomes, word }: { outcomes: Outcome[]; word: string }) {
  const fine = outcomes.filter((o) => !o.refusal).length;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <p className="shrink-0 text-ui text-muted-foreground">
          <span className="font-medium text-foreground tabular-nums">
            {fine} of {outcomes.length}
          </span>{" "}
          {word}
        </p>
        <span className="flex h-1.5 max-w-40 flex-1 gap-1 overflow-hidden rounded-full" aria-hidden>
          {outcomes.map((o, i) => (
            <span key={i} className={cn("bar-grow h-full flex-1", o.refusal ? "bg-danger" : "bg-success")} />
          ))}
        </span>
      </div>
      <ul className="flex flex-col gap-1">
        {outcomes.map((o) => (
          <li key={o.name} className="flex items-start gap-3 rounded-lg bg-inset/60 px-3 py-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-md bg-secondary text-foreground" aria-hidden>
              <Mark slug={o.name} className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-ui font-medium text-foreground">{o.name}</span>
                {o.refusal ? (
                  <span className="inline-flex items-center gap-1 text-ui text-danger">
                    <Icons.Error className="size-3.5" aria-hidden />
                    {REFUSED[o.refusal] ?? o.refusal.replace(/_/g, " ")}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-ui text-success">
                    <Icons.Check className="size-3.5" aria-hidden />
                    {word === "installed" ? "Installed" : word === "updated" ? "Updated" : "Checks out"}
                  </span>
                )}
              </div>
              {o.line ? <p className="mt-1 text-ui leading-5 break-words text-muted-foreground">{o.line}</p> : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function textView(body: string): View {
  const md = resultMarkdown(body);
  return {
    key: "text",
    label: "Text",
    long: body.length > LONG,
    render: () =>
      md ? (
        <div className="[&_p]:my-1 [&_p]:text-muted-foreground [&>div>*:first-child]:mt-0 [&>div>*:last-child]:mb-0">
          <Prose source={md} />
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">empty</p>
      ),
  };
}

/** An object's top level as fields: scalars as values, lists of scalars as
 *  tokens, anything nested as a short count — the first view of an unknown
 *  tool's object, so a new tool reads sensibly before it has its own card. */
function Fields({ value }: { value: { [key: string]: Json } }) {
  return (
    <dl className="grid grid-cols-[minmax(8rem,max-content)_minmax(0,1fr)] gap-x-4 gap-y-2 text-ui">
      {Object.entries(value).map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="font-mono text-xs leading-6 text-muted-foreground">{k}</dt>
          <dd className="min-w-0 leading-6 break-words text-foreground">
            {Array.isArray(v) && v.every((x) => x === null || typeof x !== "object") ? (
              <span className="flex flex-wrap gap-2">
                {v.map((x, i) => (
                  <span key={i} className="rounded-sm border border-border px-2 py-px font-mono text-xs text-muted-foreground">
                    {String(x)}
                  </span>
                ))}
              </span>
            ) : v !== null && typeof v === "object" ? (
              <span className="text-faint">{Array.isArray(v) ? `${v.length} items` : `${Object.keys(v).length} fields`}</span>
            ) : (
              cellFace(v)
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function asRecord(value: Json | undefined): { [key: string]: Json } | null {
  return value !== null && value !== undefined && typeof value === "object" && !Array.isArray(value) ? value : null;
}

function argsRecord(args: unknown): { [key: string]: unknown } {
  return args !== null && typeof args === "object" && !Array.isArray(args) ? (args as { [key: string]: unknown }) : {};
}

/** The web tool: search hits as `title — url` blocks, or a fetched page —
 *  `staged_file …`, a facts line, then the extracted text or its links. */
function web(ctx: Ctx): { status: ReactNode; views: View[] } {
  const body = ctx.body.trim();
  if (body === "no results") return { status: <State state="neutral" tone="neutral" label="No results" className="text-xs" />, views: [] };
  if (body.startsWith("staged_file ")) {
    const [first = "", facts = "", ...rest] = body.split("\n");
    const staged = first.slice(12).trim();
    const text = rest.join("\n").trim();
    const links = /^links \((\d+)\):/.exec(text);
    const bytes = Number(/· (\d+) bytes/.exec(facts)?.[1] ?? 0);
    const file: Attachment = { staged_file: staged, content_type: "text/markdown", bytes, name: staged.split("/").pop() ?? "page" };
    return {
      status: (
        <span className="flex min-w-0 items-center gap-3">
          {ok(links ? `${links[1]} links` : "Read")}
          <span className="min-w-0 truncate">{facts}</span>
        </span>
      ),
      views: [
        {
          key: "reader",
          label: links ? "Links" : "Reader",
          long: text.length > LONG,
          render: () => (
            <div className="grid gap-3">
              <div className="max-w-prose [&_p]:text-muted-foreground [&>div>*:first-child]:mt-0">
                <Prose source={text} />
              </div>
              <FileTiles files={[file]} onOpenFile={ctx.onOpenFile} />
            </div>
          ),
        },
      ],
    };
  }
  const hits = body
    .split(/^---$/m)
    .map((b) => b.trim())
    .filter(Boolean)
    .map((b) => {
      const [head = "", ...snippet] = b.split("\n");
      const m = /^(.*) — (https?:\/\/\S+)$/.exec(head);
      return m ? { title: m[1]!, url: m[2]!, snippet: snippet.join(" ").trim() } : null;
    })
    .filter((h): h is { title: string; url: string; snippet: string } => h !== null);
  if (hits.length === 0) return generic(ctx);
  return {
    status: ok(`${hits.length} result${hits.length === 1 ? "" : "s"}`),
    views: [
      {
        key: "results",
        label: "Results",
        long: hits.length > 5,
        flush: true,
        render: () => (
          <ol className="divide-y divide-border-muted">
            {hits.map((h) => {
              let host = h.url;
              let path = "";
              try {
                const u = new URL(h.url);
                host = u.hostname.replace(/^www\./, "");
                path = u.pathname === "/" ? "" : u.pathname;
              } catch {}
              return (
                <li key={h.url} className="grid min-w-0 gap-1 px-3 py-3">
                  <p className="min-w-0 truncate text-xs text-faint">
                    {host}
                    {path ? <span> › {path}</span> : null}
                  </p>
                  <a href={h.url} target="_blank" rel="noreferrer" className="text-read leading-6 text-foreground hover:underline">
                    {h.title}
                  </a>
                  {h.snippet ? <p className="text-ui leading-5 text-muted-foreground">{h.snippet}</p> : null}
                </li>
              );
            })}
          </ol>
        ),
      },
    ],
  };
}

/** The timer calls: a reminder set or moved reads as its ticket, a cancel as
 *  the ticket struck, the agenda as a short timeline. */
function timers(ctx: Ctx): { status: ReactNode; views: View[] } {
  const rec = asRecord(parseJson(ctx.body));
  if (!rec) return generic(ctx);
  const a = argsRecord(ctx.args);
  if (ctx.name === "Timers" && Array.isArray(rec.timers)) {
    const list = rec.timers.map(asRecord).filter((t): t is { [key: string]: Json } => t !== null);
    return {
      status: ok(list.length ? `${list.length} coming` : "Nothing coming"),
      views: list.length
        ? [
            {
              key: "agenda",
              label: "Agenda",
              long: list.length > 10,
              render: () => (
                <ol className="grid gap-2">
                  {list.map((t) => (
                    <li key={String(t.id)} className="grid gap-1">
                      <Ticket at={t.fire_at} message={String(t.message ?? "")} />
                      <p className="flex items-center gap-2 text-xs text-faint">
                        reminder #{String(t.id)}
                        {t.channel ? <span>on {String(t.channel)}</span> : null}
                        {t.tainted ? <State state="tainted" className="text-xs" /> : null}
                      </p>
                    </li>
                  ))}
                </ol>
              ),
            },
          ]
        : [],
    };
  }
  const label = { Remind: "Set", Reschedule: "Moved", Cancel: "Cancelled" }[ctx.name] ?? "Done";
  const status = (
    <span className="flex items-center gap-3">
      <State state={ctx.name === "Cancel" ? "cancelled" : "ok"} label={label} className="text-xs" />
      {rec.id !== undefined ? <span>reminder #{String(rec.id)}</span> : null}
    </span>
  );
  const at = rec.fire_at ?? a.fire_at;
  const message = typeof a.message === "string" ? a.message : "";
  if (at === undefined && !message) return { status, views: [] };
  return {
    status,
    views: [
      {
        key: "ticket",
        label: "Reminder",
        long: false,
        render: () => <Ticket at={at} message={message} struck={ctx.name === "Cancel"} />,
      },
    ],
  };
}

/** The manual: the index of topics, or a page of one topic with where it is. */
function man(ctx: Ctx): { status: ReactNode; views: View[] } {
  const rec = asRecord(parseJson(ctx.body));
  if (!rec) return generic(ctx);
  if (Array.isArray(rec.topics)) {
    const topics = rec.topics.map(asRecord).filter((t): t is { [key: string]: Json } => t !== null);
    return {
      status: ok(`${topics.length} topics`),
      views: [
        {
          key: "topics",
          label: "Topics",
          long: topics.length > 12,
          render: () => (
            <dl className="grid grid-cols-[minmax(8rem,max-content)_minmax(0,1fr)] gap-x-4 gap-y-2 text-ui">
              {topics.map((t) => (
                <div key={String(t.id)} className="contents">
                  <dt className="font-mono text-xs leading-6 text-foreground">{String(t.id)}</dt>
                  <dd className="leading-6 text-muted-foreground">{String(t.title ?? t.summary ?? "")}</dd>
                </div>
              ))}
            </dl>
          ),
        },
      ],
    };
  }
  if (typeof rec.text === "string") {
    const from = Number(rec.offset ?? 0);
    const total = Number(rec.total_chars ?? rec.text.length);
    const to = from + rec.text.length;
    const text = rec.text;
    return {
      status: (
        <span className="flex items-center gap-3">
          {ok(String(rec.title ?? rec.id ?? "Manual"))}
          <span className="tabular-nums">
            characters {from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()}
          </span>
        </span>
      ),
      views: [
        {
          key: "page",
          label: "Page",
          long: text.length > LONG,
          render: () => (
            <div className="max-w-prose [&>div>*:first-child]:mt-0">
              <Prose source={text} />
            </div>
          ),
        },
      ],
    };
  }
  return generic(ctx);
}

/** The user's answer, as they gave it. */
function ask(ctx: Ctx): { status: ReactNode; views: View[] } {
  const rec = asRecord(parseJson(ctx.body));
  if (!rec || !("answer" in rec)) return generic(ctx);
  const answer = rec.answer;
  if (answer === null) return { status: <State state="cancelled" label="Cancelled — moved on" className="text-xs" />, views: [] };
  const face = Array.isArray(answer) ? answer.map(String).join(", ") : typeof answer === "boolean" ? (answer ? "Yes" : "No") : String(answer);
  return {
    status: ok(rec.freeform ? "Answered in their own words" : "Answered"),
    views: [
      {
        key: "answer",
        label: "Answer",
        long: false,
        render: () => (
          <p className="ml-auto w-fit max-w-[85%] rounded-xl bg-secondary px-4 py-2 text-read leading-6 break-words whitespace-pre-wrap text-foreground">
            {face}
          </p>
        ),
      },
    ],
  };
}

/** `rest, postgres — loaded · tring — unknown`, as tokens. */
function toolkit(ctx: Ctx): { status: ReactNode; views: View[] } {
  const parts = Object.fromEntries(
    ctx.body
      .trim()
      .split(" · ")
      .map((p) => {
        const m = /^(.*) — (loaded|unknown)$/.exec(p.trim());
        return m ? [m[2]!, m[1]!.split(", ").filter(Boolean)] : ["", []];
      }),
  ) as { loaded?: string[]; unknown?: string[] };
  const loaded = parts.loaded ?? [];
  const unknown = parts.unknown ?? [];
  if (!loaded.length && !unknown.length) return generic(ctx);
  return {
    status: (
      <span className="flex items-center gap-3">
        {ok(`${loaded.length} loaded`)}
        {unknown.length ? <State state="warning" label={`${unknown.length} unknown`} className="text-xs" /> : null}
      </span>
    ),
    views: [
      {
        key: "tools",
        label: "Tools",
        long: false,
        render: () => (
          <div className="flex flex-wrap gap-2">
            {loaded.map((t) => (
              <span key={t} className="rounded-sm border border-border px-2 py-px font-mono text-xs text-muted-foreground">
                {t}
              </span>
            ))}
            {unknown.map((t) => (
              <span key={t} className="rounded-sm border border-warning/30 px-2 py-px font-mono text-xs text-warning">
                {t}
              </span>
            ))}
          </div>
        ),
      },
    ],
  };
}

/** Spawn's answer is only the child's id; the sub-agent row under the call
 *  carries it from there. */
function spawned(ctx: Ctx): { status: ReactNode; views: View[] } {
  const rec = asRecord(parseJson(ctx.body));
  if (!rec || typeof rec.spawned !== "string") return generic(ctx);
  return { status: ok("Sub-agent started"), views: [] };
}

function generic(ctx: Ctx): { status: ReactNode; views: View[] } {
  const value = parseJson(ctx.body);
  if (value !== undefined && value !== null && typeof value === "object") {
    const table = tableOf(value);
    const views: View[] = [];
    const record = asRecord(value);
    if (record && Object.keys(record).length > 0 && Object.keys(record).length <= 24) {
      views.push({ key: "fields", label: "Fields", long: Object.keys(record).length > 16, render: () => <Fields value={record} /> });
    }
    if (table) {
      const columns = recordColumns(table.rows);
      views.push({
        key: "table",
        label: "Table",
        long: table.rows.length > 12,
        render: () => <RecordGrid columns={columns} rows={table.rows.map((r) => columns.map((c) => r[c]))} />,
      });
    }
    views.push({ key: "tree", label: "Tree", long: ctx.body.length > LONG, render: () => <JsonTree value={value} /> });
    const said = record && typeof record.state === "string" ? record.state : record && typeof record.action === "string" ? record.action : "ok";
    return { status: <State state={said} className="text-xs" />, views };
  }
  return { status: ok("ok"), views: [textView(ctx.body)] };
}

export { Clamp };
