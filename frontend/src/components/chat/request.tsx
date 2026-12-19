"use client";

// A tool call's request, built from its arguments alone and drawn in the
// channel's own idiom as the top of the open card: a head band — the query as
// the Search leaf would hold it, site lines for the docs it read, a request
// line with method, service and path for REST, a caption for a statement, a
// query or a script — and, when there is more to say, a params band under a
// hairline: path and query pairs, headers, a body, the text of a statement.
// No fills; the card around it is the only edge. Nothing here reads a result.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Icons, type IconType } from "@/lib/icons";
import { Mark } from "@/lib/marks";
import { localStamp } from "@/components/vasishta/local-time";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  argsOf,
  pairsOf,
  restRequest,
  searchQueryOf,
  stringsOf,
  targetsOf,
  type Pair,
} from "@/lib/chat-stream";
import { cronToEnglish } from "@/lib/cron";
import { cn } from "@/lib/utils";
import { SEGMENTED, segment } from "@/components/app/segmented";
import { stillness } from "@/lib/appearance";
import { Kbd } from "@/components/ui/kbd";
import { windowOf } from "@/atty/act";
import { CAP } from "@/atty/cursor";
import { PointerChip } from "./pointers";
import { Highlighted, JsonTree, parseJson, type Json } from "./code";

/** The call's input, the top of the open card: a band naming it in the
 *  channel's word (Request, Query, Code, Script, Statement…) with copy-as at
 *  its right, then the input drawn as that channel would show it — a search
 *  field, a request line, an editor, a terminal prompt, a brief. */
/** The services an install names: each a name and the file of its documents. */
export function specsOf(value: unknown): { name: string; file: string }[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const rec = item && typeof item === "object" && !Array.isArray(item) ? (item as Record<string, unknown>) : null;
    if (!rec || typeof rec.name !== "string") return [];
    return [
      {
        name: rec.name,
        file: typeof rec.file === "string" ? rec.file : "",
      },
    ];
  });
}

export function RequestCard({ name, args, curl }: { name: string; args: unknown; curl?: string }) {
  const a = argsOf(args);
  const targets = targetsOf(name, args);
  switch (name) {
    case "search": {
      const { query } = searchQueryOf(args);
      return (
        <InputBand
          label="Query"
          aside={
            <>
              <CopyText text={query} what="query" />
            </>
          }
        >
          <SearchRequest args={args} />
        </InputBand>
      );
    }
    case "fetch": {
      const keys = stringsOf(a.keys);
      return (
        <InputBand label="Operations" meta={`${keys.length} asked`}>
          <DocLines service={text(a.service)} keys={keys} />
        </InputBand>
      );
    }
    case "install": {
      const specs = specsOf(a.specs);
      return (
        <InputBand label={a.dry_run ? "Check" : "Install"} meta={`${text(a.tool)} · ${specs.length}`}>
          <div className="flex min-w-0 flex-wrap gap-2">
            {specs.map((spec) => (
              <span key={spec.name} title={spec.file}>
                <Token>
                  <Mark slug={spec.name} className="size-3" />
                  {spec.name}
                </Token>
              </span>
            ))}
          </div>
        </InputBand>
      );
    }
    case "update": {
      const specs = specsOf(a.specs);
      return (
        <InputBand label={a.dry_run ? "Check" : "Update"} meta={`${text(a.tool)} · ${specs.length}`}>
          <div className="flex min-w-0 flex-wrap gap-2">
            {specs.map((spec) => (
              <span key={spec.name} title={spec.file}>
                <Token>
                  <Mark slug={spec.name} className="size-3" />
                  {spec.name}
                </Token>
              </span>
            ))}
          </div>
        </InputBand>
      );
    }
    case "uninstall": {
      const names = stringsOf(a.names);
      return (
        <InputBand label="Uninstall" meta={String(names.length)}>
          <div className="flex flex-wrap gap-2">
            {names.map((name) => (
              <Token key={name}>
                <Mark slug={name} className="size-3" />
                {name}
              </Token>
            ))}
          </div>
        </InputBand>
      );
    }
    case "Toolkit": {
      const names = stringsOf(a.names);
      return (
        <InputBand label="Tools" meta={`${names.length} asked`}>
          <div className="flex flex-wrap gap-2">
            {names.map((n) => (
              <Token key={n}>
                <Mark slug={n} className="size-3" />
                {n}
              </Token>
            ))}
          </div>
        </InputBand>
      );
    }
    case "rest":
      return <RestRequest args={args} curl={curl} />;
    case "Postgres": {
      const statement = text(a.statement);
      return (
        <InputBand
          label="Statement"
          meta={
            <span className="inline-flex items-center gap-2">
              <Mark slug="postgres" className="size-3" />
              {text(a.source_id) || "database"}
            </span>
          }
          aside={<CopyText text={statement} what="SQL" />}
          flush
        >
          <Terminal>
            <Numbered code={statement} lang="sql" />
            {paramsOf(a.params).length ? <KeyValues rows={paramsOf(a.params)} className="mt-2" /> : null}
          </Terminal>
        </InputBand>
      );
    }
    case "python": {
      const code = text(a.code);
      return (
        <InputBand label="Code" meta="python · sandbox · no network" aside={<CopyText text={code} what="code" />} flush>
          <Terminal>
            <Numbered code={code} lang="python" />
          </Terminal>
        </InputBand>
      );
    }
    case "bash": {
      const script = text(a.script);
      return (
        <InputBand label="Script" meta="sh · sandbox · no network" aside={<CopyText text={script} what="script" />} flush>
          <Terminal>
            <Prompted script={script} />
          </Terminal>
        </InputBand>
      );
    }
    case "Web": {
      const fetch = text(a.type) === "fetch" || Boolean(a.link);
      const value = fetch ? text(a.link) : text(a.query);
      return (
        <InputBand label={fetch ? "Address" : "Query"} aside={<CopyText text={value} what={fetch ? "address" : "query"} />}>
          <Field icon={fetch ? Icons.Locked : Icons.Search}>
            {fetch ? <AddressText url={value} /> : <span className="text-foreground">{value}</span>}
            {!fetch && a.k != null ? <Token>k {text(a.k)}</Token> : null}
            {fetch && a.view ? <Token>{text(a.view)}</Token> : null}
          </Field>
        </InputBand>
      );
    }
    case "fold":
    case "unfold":
    case "read":
      return (
        <InputBand label={name === "read" && !a.pointer ? "Table" : "Pointers"} meta={name === "read" && a.offset ? `from ${text(a.offset)}` : undefined}>
          <div className="flex flex-wrap gap-2">
            {targets.map((h) => (
              <PointerChip key={h} pointer={h} />
            ))}
            {name === "read" && !a.pointer ? <span className="text-ui text-muted-foreground">every result of this chat</span> : null}
          </div>
        </InputBand>
      );
    case "Spawn":
      return (
        <>
          <InputBand label="Brief" aside={<CopyText text={text(a.goal)} what="brief" />}>
            <p className="text-read leading-6 text-foreground">{text(a.goal)}</p>
          </InputBand>
          <InputBand label="Carries" meta={carriedCount(a.pointers)}>
            <Carries pointers={a.pointers} />
          </InputBand>
        </>
      );
    case "remember":
      return (
        <InputBand label="Memory">
          <Note kind={text(a.kind) || "fact"} tags={[]} body={text(a.body)} />
        </InputBand>
      );
    case "recall":
      return (
        <InputBand label="Query">
          <Field icon={Icons.Search}>
            <span className="text-foreground">{text(a.query)}</span>
            {a.k != null ? <Token>k {text(a.k)}</Token> : null}
          </Field>
        </InputBand>
      );
    case "revise":
      return (
        <InputBand label={`Memory #${text(a.id)}`} meta="the new version">
          <Note kind={text(a.kind) || ""} tags={[]} body={a.body != null ? text(a.body) : ""} />
        </InputBand>
      );
    case "forget":
      return <InputBand label={`Memory #${text(a.id)}`} meta="to forget" />;
    case "schedule": {
      const outcome = argsOf(a.outcome);
      return (
        <InputBand label={a.id ? `Timer ${text(a.id)}` : "Timer"} meta={text(a.label) || undefined}>
          <TimerLine cron={text(a.cron)} outcome={outcome} />
        </InputBand>
      );
    }
    case "scheduled":
      return (
        <InputBand label="Query">
          <Field icon={Icons.Timer}>
            <span className="text-foreground">{a.query != null ? text(a.query) : "every timer"}</span>
            {a.count != null ? <Token>count {text(a.count)}</Token> : null}
          </Field>
        </InputBand>
      );
    case "unschedule":
      return <InputBand label={`Timer ${text(a.id)}`} meta="to remove" />;
    case "Remind":
    case "Reschedule":
      return (
        <InputBand
          label={name === "Remind" ? "Reminder" : `Reminder #${text(a.reminder_id)}`}
          meta={name === "Reschedule" ? "moves to" : a.channel ? `on ${text(a.channel)}` : undefined}
        >
          <Ticket at={a.fire_at} message={text(a.message)} />
        </InputBand>
      );
    case "Cancel":
      return <InputBand label={`Reminder #${text(a.reminder_id)}`} meta="to cancel" />;
    case "Timers":
      return <InputBand label="Agenda" meta={a.limit != null ? `up to ${text(a.limit)}` : "what is coming"} />;
    case "Man":
      return (
        <InputBand label="Manual" meta={a.offset ? `from character ${text(a.offset)}` : undefined}>
          {a.topic ? <Token>{text(a.topic)}</Token> : <span className="text-ui text-muted-foreground">the index of topics</span>}
        </InputBand>
      );
    case "Ask": {
      const options = stringsOf(a.options);
      return (
        <InputBand label="Question" meta={text(a.kind)}>
          <p className="text-read leading-6 text-foreground">{text(a.question)}</p>
          {options.length ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {options.map((o) => (
                <Token key={o}>{o}</Token>
              ))}
            </div>
          ) : null}
        </InputBand>
      );
    }
    case "Render": {
      const types = stringsOf(a.types);
      return (
        <InputBand label="Components" meta={text(a.action) === "describe" ? "describe" : "the catalog"}>
          {types.length ? (
            <div className="flex flex-wrap gap-2">
              {types.map((t) => (
                <Token key={t}>{t}</Token>
              ))}
            </div>
          ) : null}
        </InputBand>
      );
    }
    case "Websocket": {
      const inputs = pairsOf(a.inputs);
      return (
        <InputBand
          label="Stream"
          meta={[text(a.action), text(a.output)].filter(Boolean).join(" · ")}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {a.service ? (
              <Token>
                <Mark slug={text(a.service)} className="size-3" />
                {text(a.service)}
              </Token>
            ) : null}
            {a.stream ? <Token>{text(a.stream)}</Token> : null}
          </div>
          {inputs.length ? <KeyValues rows={inputs} className="mt-2" /> : null}
        </InputBand>
      );
    }
    case "webhook": {
      const outcome = argsOf(a.outcome);
      const registration = argsOf(a.registration);
      return (
        <InputBand label="Webhook" meta={text(a.label) || undefined}>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {a.service ? (
              <Token>
                <Mark slug={text(a.service)} className="size-3" />
                {text(a.service)}
              </Token>
            ) : null}
            {outcome.kind ? <Token>{text(outcome.kind)}</Token> : null}
            {registration.method && registration.endpoint ? (
              <Token>
                {text(registration.method)} {text(registration.endpoint)}
              </Token>
            ) : null}
          </div>
          {outcome.context ? <p className="mt-2 text-ui break-words whitespace-pre-wrap text-muted-foreground">{text(outcome.context)}</p> : null}
          {Object.keys(registration).length ? (
            <div className="mt-2">
              <Highlighted code={json(a.registration)} lang="json" />
            </div>
          ) : null}
        </InputBand>
      );
    }
    case "Audio":
    case "Video":
      return (
        <InputBand label={name === "Audio" ? "Sound" : "Video"} meta={[text(a.action), a.at != null ? `at ${text(a.at)} s` : ""].filter(Boolean).join(" · ")}>
          <span className="inline-flex items-center gap-2 text-ui text-foreground">
            {name === "Audio" ? <Icons.FileAudio className="size-4 text-muted-foreground" aria-hidden /> : <Icons.FileVideo className="size-4 text-muted-foreground" aria-hidden />}
            {text(a.name) || text(a.staged_file)}
          </span>
        </InputBand>
      );
    case "web":
      return <RestRequest args={args} curl={curl} />;
    case "grpc": {
      const headers = pairsOf(a.headers);
      return (
        <InputBand
          label="Request"
          meta={Array.isArray(a.message) ? `${a.message.length} messages` : "a message"}
          aside={<CopyText text={json(a.message)} what="message" />}
        >
          <div className="flex min-w-0 items-center gap-2 text-ui">
            <MethodTag method="rpc" />
            <ServiceToken service={text(a.service)} />
            <span className="min-w-0 flex-1 truncate font-mono text-foreground">{text(a.method)}</span>
          </div>
          {a.message !== undefined ? (
            <div className="mt-3">
              <JsonTree value={a.message as Json} />
            </div>
          ) : null}
          {headers.length ? <KeyValues rows={headers} className="mt-2" /> : null}
        </InputBand>
      );
    }
    case "graphql": {
      const query = text(a.query);
      const variables = pairsOf(a.variables);
      const headers = pairsOf(a.headers);
      return (
        <>
          <InputBand label="Operation" meta={<ServiceToken service={text(a.service)} />} aside={<CopyText text={query} what="operation" />} flush>
            <Terminal>
              <Numbered code={query} lang="graphql" />
            </Terminal>
          </InputBand>
          {variables.length || headers.length ? (
            <InputBand label="Variables" meta={headers.length ? `${headers.length} headers` : undefined}>
              <KeyValues rows={[...variables, ...headers.map(([k, v]): KeyValue => [k, v, "header"])]} />
            </InputBand>
          ) : null}
        </>
      );
    }
    case "postgres":
    case "mysql":
    case "sqlite":
    case "sqlserver":
    case "clickhouse":
    case "snowflake":
    case "bigquery": {
      const statement = text(a.statement);
      const params = statementParams(name, a.params);
      return (
        <InputBand label="Statement" meta={<ServiceToken service={text(a.service)} />} aside={<CopyText text={statement} what="SQL" />} flush>
          <Terminal>
            <Numbered code={statement} lang="sql" />
            {params.length ? <KeyValues rows={params} className="mt-2" /> : null}
          </Terminal>
        </InputBand>
      );
    }
    case "elasticsearch": {
      const query = pairsOf(a.query);
      const body = a.body === undefined || a.body === null ? undefined : (a.body as Json);
      return (
        <InputBand
          label="Request"
          meta={Array.isArray(body) ? `${body.length} lines` : body !== undefined ? "a body" : undefined}
          aside={<CopyText text={json(a.body)} what="body" />}
        >
          <div className="flex min-w-0 items-center gap-2 text-ui">
            <MethodTag method={text(a.method)} />
            <ServiceToken service={text(a.service)} />
            <span className="min-w-0 flex-1 truncate font-mono text-foreground">{text(a.path)}</span>
          </div>
          {query.length ? <KeyValues rows={query} className="mt-2" /> : null}
          {body !== undefined ? (
            <div className="mt-3">
              <JsonTree value={body} />
            </div>
          ) : null}
        </InputBand>
      );
    }
    case "redis": {
      const command = stringsOf(a.command).join(" ");
      return (
        <InputBand label="Command" meta={<ServiceToken service={text(a.service)} />} aside={<CopyText text={command} what="command" />} flush>
          <Terminal>
            <div className="flex min-w-0 gap-2 text-ui leading-6">
              <span aria-hidden className="text-faint select-none">
                &gt;
              </span>
              <span className="min-w-0 break-all text-foreground">{command}</span>
            </div>
          </Terminal>
        </InputBand>
      );
    }
    case "open":
      return (
        <InputBand label="Open">
          <PointerChips pointers={[text(a.pointer)]} />
        </InputBand>
      );
    case "mongodb": {
      const command = json(a.command);
      return (
        <InputBand
          label="Command"
          meta={
            <span className="inline-flex items-center gap-2">
              <ServiceToken service={text(a.service)} />
              {a.database ? <span>{text(a.database)}</span> : null}
            </span>
          }
          aside={<CopyText text={command} what="command" />}
          flush
        >
          <Terminal>
            <Numbered code={command} lang="json" />
          </Terminal>
        </InputBand>
      );
    }
    case "mouse":
      return (
        <InputBand label="Mouse" meta={text(a.action).replace("_", " ")}>
          <MouseReplay action={text(a.action)} id={text(a.window)} x={Number(a.x)} y={Number(a.y)} />
          <div className="flex flex-wrap gap-2">
            <Token>
              x {text(a.x)} · y {text(a.y)}
            </Token>
            {a.scroll_y != null ? <Token>scroll {text(a.scroll_y)}</Token> : null}
          </div>
        </InputBand>
      );
    case "keyboard": {
      const keys = stringsOf(a.keys);
      return (
        <InputBand label="Keyboard" meta={keys.length ? "keys" : "text"}>
          {keys.length ? <KeysReplay keys={keys} /> : <TypeReplay text={text(a.text)} />}
        </InputBand>
      );
    }
    case "new":
    case "fork": {
      const words = name === "new" ? text(a.brief) : text(a.task);
      const carried = stringsOf(a.pointers);
      return (
        <>
          <InputBand
            label={name === "new" ? "Brief" : "Task"}
            meta={name === "fork" && a.wait === false ? "runs on its own" : undefined}
            aside={<CopyText text={words} what={name === "new" ? "brief" : "task"} />}
          >
            <p className="text-read leading-6 break-words whitespace-pre-wrap text-foreground">{words}</p>
          </InputBand>
          <InputBand label="Carries" meta={carriedCount(a.pointers)}>
            {carried.length ? <PointerChips pointers={carried} /> : null}
          </InputBand>
        </>
      );
    }
    case "join":
    case "stop": {
      const chats = stringsOf(a.chats);
      const meta =
        name === "stop"
          ? "with every chat they forked"
          : [a.first === true ? "the first to end" : "every one", a.timeout != null ? `at most ${text(a.timeout)} s` : ""].filter(Boolean).join(" · ");
      return (
        <InputBand label="Chats" meta={meta}>
          <PointerChips pointers={chats} />
        </InputBand>
      );
    }
    case "tell":
      return (
        <InputBand label="Tell" meta={a.chat ? <PointerChip pointer={text(a.chat)} /> : undefined} aside={<CopyText text={text(a.text)} what="message" />}>
          <p className="text-read leading-6 break-words whitespace-pre-wrap text-foreground">{text(a.text)}</p>
        </InputBand>
      );
    case "ps":
      return <InputBand label="Chats" meta="running now" />;
    default:
      return (
        <InputBand label="Arguments" aside={<CopyText text={json(a)} what="arguments" />}>
          {Object.keys(a).length ? <Highlighted code={json(a)} lang="json" /> : <span className="text-ui text-muted-foreground">none</span>}
        </InputBand>
      );
  }
}

function text(value: unknown): string {
  if (value === undefined || value === null) return "";
  return typeof value === "string" ? value : String(value);
}

function json(value: unknown): string {
  return value === undefined ? "" : (JSON.stringify(value, null, 2) ?? "");
}

/** A statement's params, positional (`$1`, `$2`) or named, as pairs. */
function paramsOf(value: unknown): Pair[] {
  if (Array.isArray(value)) return value.map((v, i) => [`$${i + 1}`, text(v)]);
  return pairsOf(value);
}

/** A statement's params as rows: bigquery's typed records by their @name with the type beside,
 *  a list by position (`$1` in postgres, `?1` elsewhere), named values by their name. */
function statementParams(tool: string, params: unknown): KeyValue[] {
  const value = (v: unknown) => (typeof v === "string" ? v : json(v));
  if (tool === "bigquery" && Array.isArray(params)) {
    return params.map((p): KeyValue => {
      const record = argsOf(p);
      return [`@${text(record.name)}`, value(record.value), text(record.type)];
    });
  }
  if (Array.isArray(params)) return params.map((v, i): KeyValue => [tool === "postgres" ? `$${i + 1}` : `?${i + 1}`, value(v)]);
  return pairsOf(params);
}

function carriedCount(pointers: unknown): string {
  const n = Array.isArray(pointers) ? pointers.length : 0;
  return n ? `${n} result${n === 1 ? "" : "s"} — nothing else from this conversation` : "nothing from this conversation";
}

/** A band naming the input — its label, a quiet note, copy-as at the right —
 *  and under it the input itself. `flush` lets a terminal pane run edge to edge. */
export function InputBand({
  label,
  meta,
  aside,
  flush = false,
  children,
}: {
  label: ReactNode;
  meta?: ReactNode;
  aside?: ReactNode;
  flush?: boolean;
  children?: ReactNode;
}) {
  return (
    <>
      <div className="flex min-h-9 items-center gap-3 border-t border-border bg-inset/60 px-3 py-1 text-xs text-muted-foreground first:border-t-0">
        <span className="min-w-0 truncate font-medium text-foreground">{label}</span>
        {meta ? <span className="min-w-0 truncate">{meta}</span> : null}
        <span className="flex-1" />
        {aside ? <span className="flex shrink-0 items-center gap-2">{aside}</span> : null}
      </div>
      {children ? (
        <div className={cn("border-t border-border-muted", !flush && "px-3 py-3")}>{children}</div>
      ) : null}
    </>
  );
}

/** The terminal pane: the sandbox's and the database's own ground. */
export function Terminal({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("overflow-x-auto bg-inset px-3 py-3 font-mono text-xs leading-5", className)}>{children}</div>;
}

/** Code with its line numbers in a quiet gutter; lines never wrap, so the
 *  numbers stay beside their lines — the pane scrolls sideways instead. */
function Numbered({ code, lang }: { code: string; lang: string }) {
  const lines = code.replace(/\n$/, "").split("\n").length;
  return (
    <div className="flex min-w-0 gap-4">
      <span aria-hidden className="shrink-0 text-right leading-6 text-line tabular-nums select-none">
        {Array.from({ length: lines }, (_, i) => (
          <span key={i} className="block">
            {i + 1}
          </span>
        ))}
      </span>
      <Highlighted code={code} lang={lang} wrap={false} className="min-w-0 flex-1" />
    </div>
  );
}

/** A script as a shell session: each command after a faint `$`. */
function Prompted({ script }: { script: string }) {
  return (
    <div className="grid gap-1 text-ui leading-6">
      {script.split("\n").map((line, i) => (
        <div key={i} className="flex min-w-0 gap-2 whitespace-pre">
          <span aria-hidden className="text-faint select-none">{line.trim() && !line.startsWith(" ") ? "$" : " "}</span>
          <span className="text-foreground">{line}</span>
        </div>
      ))}
    </div>
  );
}

/** A field as the Search and Web pages draw one, holding the query. */
/** A timer as a line: when the clock fires it, in words with the cron line beside, and what a fire does. */
export function TimerLine({ cron, outcome, struck = false }: { cron: string; outcome: Record<string, unknown>; struck?: boolean }) {
  const kind = text(outcome.kind);
  const does = kind === "notify" ? text(outcome.message) : kind === "action" ? text(outcome.code) : kind === "agent" ? text(outcome.context) : "";
  return (
    <div className={cn("grid gap-2", struck && "text-muted-foreground line-through decoration-danger/70")}>
      <p className="flex flex-wrap items-baseline gap-x-2 text-ui">
        <span className={cn(!struck && "text-foreground", cron && cronToEnglish(cron) === cron && "font-mono text-xs")}>
          {cron ? cronToEnglish(cron) : "—"}
        </span>
        {cron && cronToEnglish(cron) !== cron ? <span className="font-mono text-xs text-faint">{cron}</span> : null}
      </p>
      <p className="flex min-w-0 flex-wrap items-center gap-2 text-ui">
        {kind ? <Token>{kind}</Token> : null}
        {does ? (
          kind === "action" ? (
            <span className="min-w-0 flex-1">
              <Highlighted code={does} lang="python" />
            </span>
          ) : (
            <span className="break-words text-muted-foreground">{does}</span>
          )
        ) : null}
      </p>
    </div>
  );
}

function Field({ icon: Glyph, children }: { icon: IconType; children: ReactNode }) {
  return (
    <div className="flex min-h-9 min-w-0 flex-wrap items-center gap-2 rounded-md border border-border bg-field px-3 py-2 text-ui shadow-field">
      <Glyph className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      {children}
    </div>
  );
}

/** An address as the bar shows it: scheme faint, host in ink, path dim. */
function AddressText({ url }: { url: string }) {
  const m = /^(https?:\/\/)([^/]+)(.*)$/.exec(url);
  if (!m) return <span className="min-w-0 truncate text-foreground">{url}</span>;
  return (
    <span className="min-w-0 truncate">
      <span className="text-faint">{m[1]}</span>
      <span className="text-foreground">{m[2]}</span>
      <span className="text-muted-foreground">{m[3]}</span>
    </span>
  );
}

/** A small mono token: a scope, a limit, a tag, a name. */
function Token({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-sm border border-border px-2 py-px font-mono text-xs text-muted-foreground">
      {children}
    </span>
  );
}

/** A reminder as a ticket: the moment large, in the reader's own time, the
 *  message beside it. */
export function Ticket({ at, message, struck = false }: { at: unknown; message: string; struck?: boolean }) {
  const seconds = typeof at === "number" ? at : Number(at);
  const when = Number.isFinite(seconds) && seconds > 0 ? localStamp(seconds) : "";
  return (
    <div className="grid min-w-0 grid-cols-[minmax(7rem,max-content)_minmax(0,1fr)] items-baseline gap-4">
      <span className={cn("text-read tabular-nums", struck ? "text-faint line-through" : "text-foreground")}>{when || "—"}</span>
      <span className={cn("text-ui leading-6", struck ? "text-faint line-through" : "text-foreground")}>{message}</span>
    </div>
  );
}

/** A memory as one note everywhere: its kind, its tags, its body in ink. */
export function Note({ kind, tags, body, struck = false }: { kind: string; tags: string[]; body: string; struck?: boolean }) {
  const Glyph = kind === "procedure" ? Icons.Procedure : Icons.Memory;
  return (
    <div className="grid gap-2">
      {kind || tags.length ? (
        <div className="flex flex-wrap items-center gap-2">
          {kind ? (
            <Token>
              <Glyph className="size-3" aria-hidden />
              {kind}
            </Token>
          ) : null}
          {tags.map((t) => (
            <Token key={t}>#{t}</Token>
          ))}
        </div>
      ) : null}
      {body ? (
        <p className={cn("text-ui leading-6 break-words whitespace-pre-wrap", struck ? "text-faint line-through" : "text-foreground")}>
          {body}
        </p>
      ) : null}
    </div>
  );
}

/** Copy one piece of the input — the query, the code, the statement. */
function CopyText({ text: value, what }: { text: string; what: string }) {
  if (!value) return null;
  const copy = () =>
    navigator.clipboard
      .writeText(value)
      .then(() => toast.success(`Copied the ${what}`))
      .catch(() => toast.error("Couldn't copy — the clipboard was refused"));
  return (
    <Button variant="ghost" size="icon-xs" onClick={copy} aria-label={`Copy the ${what}`} className="text-muted-foreground">
      <Icons.Copy />
    </Button>
  );
}

/** The query as the Search page would hold it: the terms in ink, each scope
 *  a `tag` token, k beside them. */
function SearchRequest({ args }: { args: unknown }) {
  const { query, services, limit } = searchQueryOf(args);
  return (
    <Field icon={Icons.Search}>
      <span className="min-w-0 flex-1 truncate text-foreground">{query}</span>
      {services.map((name) => (
        <Token key={name}>
          <Mark slug={name} className="size-3" />
          {name}
        </Token>
      ))}
      {limit ? <Token>limit {limit}</Token> : null}
    </Field>
  );
}

/** The operations asked for, each a service › key token; a page needs the id search showed. */
function DocLines({ service, keys }: { service: string; keys: string[] }) {
  return (
    <ul className="flex min-w-0 flex-wrap gap-2">
      {keys.map((key) => (
        <li key={key} className="min-w-0">
          <span className="inline-flex max-w-full items-center gap-2 rounded-sm border border-border px-2 py-1 font-mono text-xs text-muted-foreground">
            <Mark slug={service} className="size-3" />
            <span className="shrink-0">{service}</span>
            <span aria-hidden>›</span>
            <span className="min-w-0 truncate">{key}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

const METHOD_INK: Record<string, string> = {
  GET: "text-moss",
  HEAD: "text-moss",
  OPTIONS: "text-moss",
  POST: "text-ochre",
  PUT: "text-verdigris",
  PATCH: "text-verdigris",
  DELETE: "text-madder",
};

/** An HTTP method in its ink — the one place method colours live. */
export function MethodTag({ method }: { method: string }) {
  return (
    <span className={cn("shrink-0 font-mono text-xs font-semibold", METHOD_INK[method.toUpperCase()] ?? "text-muted-foreground")}>
      {method.toUpperCase()}
    </span>
  );
}

/** The request line: method, service, the endpoint with its placeholders
 *  filled (the values in murrey) and the query string, dimmed; then, under
 *  the hairline, the pairs behind each and the body, empty ones left out. */
function RestRequest({ args, curl }: { args: unknown; curl?: string }) {
  const r = restRequest(args);
  const [showCurl, setShowCurl] = useState(false);
  const values = Object.fromEntries(r.pathParams);
  // The template split at its placeholders, each rendered as the value it took.
  const pieces = r.endpoint.split(/(\{[^}]+\})/).filter(Boolean);
  const open = Boolean(curl && showCurl);
  const detail =
    r.pathParams.length > 0 || r.queryParams.length > 0 || r.headers.length > 0 || r.body !== undefined;
  // The curl (only when the agent runs with VASISHTA_TOOL_DEBUG) carries the
  // live credential — a debug reveal, copied on demand, never stored anywhere.
  const copyCurl = () =>
    navigator.clipboard
      .writeText(curl ?? "")
      .then(() => toast.success("curl copied"))
      .catch(() => toast.error("Couldn't copy — the clipboard was refused"));
  const counts = [
    r.pathParams.length + r.queryParams.length ? `${r.pathParams.length + r.queryParams.length} params` : "",
    r.headers.length ? `${r.headers.length} headers` : "",
    r.body !== undefined ? "a body" : "",
  ].filter(Boolean);
  return (
    <InputBand
      label="Request"
      meta={counts.join(" · ") || undefined}
      aside={
        <>
          {/* The curl reveal: only when the agent sent one. It carries the
              live credential, so it opens on a click, is never rendered until
              asked, and is not part of restored history. */}
          {curl ? (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => setShowCurl((v) => !v)}
              aria-expanded={open}
              className={cn("h-6 px-2 font-mono text-xs text-muted-foreground", open && "bg-wash text-foreground")}
            >
              curl
            </Button>
          ) : null}
          <CopyText text={r.url || `${r.method} ${r.path}`} what="URL" />
        </>
      }
    >
      <div className="flex min-w-0 items-center gap-2 text-ui">
        <span className={cn("shrink-0 font-mono font-semibold", METHOD_INK[r.method] ?? "text-muted-foreground")}>{r.method}</span>
        {r.service ? (
          <span className="inline-flex shrink-0 items-center gap-2 rounded-sm border border-border px-2 py-px font-mono text-xs text-muted-foreground">
            <Mark slug={r.service} className="size-3" />
            {r.service}
          </span>
        ) : null}
        <span className="min-w-0 flex-1 truncate font-mono text-foreground">
          {pieces.map((piece, i) => {
            const key = piece.startsWith("{") && piece.endsWith("}") ? piece.slice(1, -1) : null;
            return key !== null && key in values ? (
              <span key={i} title={key} className="border-b border-dashed border-line text-foreground">
                {values[key]}
              </span>
            ) : (
              <span key={i}>{piece}</span>
            );
          })}
          {r.query ? <span className="text-muted-foreground">?{r.query}</span> : null}
        </span>
      </div>
      {detail ? (
        <div className="mt-3">
          <RestTabs request={r} />
        </div>
      ) : null}
      {open ? (
        <div className="mt-3 flex min-w-0 flex-col gap-1 border-t border-border-muted pt-2">
          <div className="flex items-center gap-2">
            <span className="label-sm leading-6">curl</span>
            <span className="text-xs text-danger">live credential</span>
            <span className="flex-1" />
            <Button variant="ghost" size="icon-xs" onClick={copyCurl} aria-label="Copy curl" className="text-muted-foreground">
              <Icons.Copy />
            </Button>
          </div>
          <Highlighted code={curl ?? ""} lang="bash" />
        </div>
      ) : null}
    </InputBand>
  );
}

/** The request's parts the Postman way: Params (path and query, each
 *  marked where it rides), Headers and Body as tabs, each with its count;
 *  a tab with nothing in it is not drawn. */
function RestTabs({ request: r }: { request: ReturnType<typeof restRequest> }) {
  const params: KeyValue[] = [
    ...r.pathParams.map(([k, v]): KeyValue => [k, v, "path"]),
    ...r.queryParams.map(([k, v]): KeyValue => [k, v, "query"]),
  ];
  const headers: KeyValue[] = r.headers.map(([k, v]) => [k, v]);
  const body = r.body;
  const tabs = [
    params.length ? { key: "params", label: "Params", count: params.length } : null,
    headers.length ? { key: "headers", label: "Headers", count: headers.length } : null,
    body !== undefined ? { key: "body", label: "Body", count: null } : null,
  ].filter((t): t is { key: string; label: string; count: number | null } => t !== null);
  const [tab, setTab] = useState(tabs[0]?.key ?? "params");
  const value = body === undefined ? undefined : typeof body === "string" ? parseJson(body) : (body as Json);
  return (
    <div className="grid gap-2">
      <Segments
        value={tab}
        onChange={setTab}
        options={tabs.map((t) => ({ value: t.key, label: t.label, meta: t.count }))}
      />
      {tab === "params" ? <KeyValues rows={params} /> : null}
      {tab === "headers" ? <KeyValues rows={headers} /> : null}
      {tab === "body" ? (
        value !== undefined && value !== null && typeof value === "object" ? (
          <JsonTree value={value} />
        ) : (
          <Highlighted code={typeof body === "string" ? body : json(body)} lang="" />
        )
      ) : null}
    </div>
  );
}

type KeyValue = [string, string] | [string, string, string];

/** Key / value rows on hairlines — the params and headers of a request. */
export function KeyValues({ rows, className }: { rows: KeyValue[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-[minmax(6rem,max-content)_minmax(0,1fr)] font-mono text-xs", className)}>
      {rows.map(([key, value, where], i) => (
        <div key={i} className="col-span-2 grid grid-cols-subgrid border-t border-border-muted py-2 first:border-t-0">
          <dt className="pr-4 text-muted-foreground">
            {key}
            {where ? <span className="ml-2 text-xs text-faint">{where}</span> : null}
          </dt>
          <dd className="min-w-0 break-all text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A small segmented control: one of a few views, the current one washed. */
export function Segments({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string; meta?: number | null }>;
}) {
  return (
    <div className={SEGMENTED} role="tablist">
      {options.map((o) => (
        <Button
          key={o.value}
          type="button"
          role="tab"
          variant="ghost"
          size="xs"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={segment(value === o.value)}
        >
          {o.label}
          {o.meta ? <span className="font-mono text-xs text-faint tabular-nums">{o.meta}</span> : null}
        </Button>
      ))}
    </div>
  );
}


/** The step between two frames of a replay: a pointer's travel, a key's press. */
const FRAME_MS = 320;
/** The step between two typed letters: a quick typist's pace. */
const LETTER_MS = 45;
/** Enough of a typed text to watch it typed; the rest comes at once, as the desktop shows it. */
const TYPED_CHARS = 40;
/** Where the pointer starts in the sketch, as a share of the screen: its middle. */
const MIDDLE = 0.5;
/** The sketch's lines of text, as shares of the window's width. */
const LINES = [0.8, 0.6, 0.9, 0.7, 0.5, 0.85, 0.65, 0.75];

/** A replay's frame: it runs from 0 to `last` once the card comes into view, and shows `last` at once when motion is off. */
function useReplay(last: number, ms: number) {
  const box = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState(0);
  const [plays, setPlays] = useState(0);
  useEffect(() => {
    const at = box.current;
    if (!at) return;
    if (stillness()) {
      const still = requestAnimationFrame(() => setFrame(last));
      return () => cancelAnimationFrame(still);
    }
    let timer: ReturnType<typeof setInterval> | undefined;
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      seen.disconnect();
      let shown = 0;
      setFrame(0);
      timer = setInterval(() => {
        shown += 1;
        setFrame(shown);
        if (shown >= last) clearInterval(timer);
      }, ms);
    }, { threshold: 0.4 });
    seen.observe(at);
    return () => {
      seen.disconnect();
      clearInterval(timer);
    };
  }, [last, ms, plays]);
  return { box, frame, replay: () => setPlays((n) => n + 1) };
}

/** The replay's own button: it plays the act again. */
function ReplayButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="ghost" size="xs" className="self-start text-muted-foreground" onClick={onClick}>
      <Icons.Replay aria-hidden />
      Replay
    </Button>
  );
}

/** A mouse act replayed on a sketch of its window: the pointer travels to its point, then clicks, double clicks, opens a menu or scrolls. */
function MouseReplay({ action, id, x, y }: { action: string; id: string; x: number; y: number }) {
  const { box, frame, replay } = useReplay(3, FRAME_MS);
  // Its point is a share of its window while that is open; of the desktop once it is closed.
  const open = typeof window === "undefined" ? null : windowOf(id.slice(id.indexOf("#") + 1));
  const screen = typeof window === "undefined" ? { width: x / MIDDLE, height: y / MIDDLE } : { width: open?.offsetWidth || window.innerWidth, height: open?.offsetHeight || window.innerHeight };
  const [left, top] = [Math.min(Math.max(x / screen.width, 0), 1), Math.min(Math.max(y / screen.height, 0), 1)];
  const moved = frame >= 1;
  const pressed = frame >= 2 && action !== "move" && action !== "scroll";
  const at = { left: `${(moved ? left : MIDDLE) * 100}%`, top: `${(moved ? top : MIDDLE) * 100}%` };
  return (
    <div ref={box} className="flex flex-col gap-2">
      <div aria-label={`${action.replace("_", " ")} at x ${x}, y ${y}`} role="img" className="relative aspect-[16/10] max-w-md overflow-hidden rounded-md bg-inset ring-1 ring-border">
        <div className="absolute inset-[8%] overflow-hidden rounded-sm bg-card shadow-card">
          <div
            className={cn(
              "flex flex-col gap-2 p-4 transition-transform duration-(--motion-3) ease-(--motion-ease) motion-reduce:transition-none",
              action === "scroll" && frame >= 2 && "-translate-y-1/3",
            )}
          >
            {[...LINES, ...LINES].map((width, n) => (
              <span key={n} className="h-1 rounded-full bg-border" style={{ width: `${width * 100}%` }} />
            ))}
          </div>
        </div>
        <svg aria-hidden className="absolute inset-0 size-full fill-none stroke-primary">
          {pressed ? <circle cx={`${left * 100}%`} cy={`${top * 100}%`} r="8" strokeWidth="2" className="spent" /> : null}
          {pressed && action === "double_click" && frame >= 3 ? <circle cx={`${left * 100}%`} cy={`${top * 100}%`} r="14" strokeWidth="2" className="spent" /> : null}
        </svg>
        {action === "right_click" && frame >= 3 ? (
          <div aria-hidden className="absolute flex w-20 flex-col gap-1 rounded-sm bg-popover p-1 shadow-raised" style={{ left: `calc(${at.left} + 8px)`, top: `calc(${at.top} + 8px)` }}>
            {LINES.slice(0, 3).map((width, n) => (
              <span key={n} className="h-1 rounded-full bg-border" style={{ width: `${width * 100}%` }} />
            ))}
          </div>
        ) : null}
        <div aria-hidden className="absolute transition-[left,top] duration-(--motion-3) ease-(--motion-ease) motion-reduce:transition-none" style={at}>
          <svg viewBox="0 0 24 24" className="size-4 fill-foreground stroke-background" strokeWidth="1.5" strokeLinejoin="round">
            <path d="M1 1l15 11.5-7 .8L5.500 20z" />
          </svg>
          <img src="/rishi.svg" alt="" className="absolute top-3 left-3 size-5 max-w-none rounded-full shadow-raised" />
        </div>
      </div>
      <ReplayButton onClick={replay} />
    </div>
  );
}

/** Keys replayed as keycaps: pressed one after another, held together, then let go. */
function KeysReplay({ keys }: { keys: string[] }) {
  const { box, frame, replay } = useReplay(keys.length + 1, FRAME_MS);
  return (
    <div ref={box} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {keys.map((key, n) => (
          <Kbd
            key={key}
            className={cn(
              "h-8 min-w-8 px-2 text-ui shadow-card ring-1 ring-border transition-transform duration-(--motion-1) motion-reduce:transition-none",
              frame > n && frame <= keys.length ? "translate-y-0.5 shadow-none" : "bg-card text-foreground",
            )}
          >
            {CAP[key] ?? key}
          </Kbd>
        ))}
      </div>
      <ReplayButton onClick={replay} />
    </div>
  );
}

/** A text replayed as typed, letter by letter, with a caret while it types. */
function TypeReplay({ text: typed }: { text: string }) {
  const shown = Math.min(typed.length, TYPED_CHARS);
  const { box, frame, replay } = useReplay(shown + 1, LETTER_MS);
  const done = frame > shown;
  return (
    <div ref={box} className="flex flex-col gap-2">
      <p className="min-h-8 rounded-md bg-card px-3 py-1 font-mono text-ui break-all whitespace-pre-wrap text-foreground ring-1 ring-input">
        <span className="sr-only">{typed}</span>
        <span aria-hidden>
          {done ? typed : typed.slice(0, frame)}
          {done ? null : <span className="ml-px inline-block h-4 w-px bg-foreground align-middle" />}
        </span>
      </p>
      <ReplayButton onClick={replay} />
    </div>
  );
}

/** The service a call names, as a small token with its brand mark. */
function ServiceToken({ service }: { service: string }) {
  if (!service) return null;
  return (
    <Token>
      <Mark slug={service} className="size-3" />
      {service}
    </Token>
  );
}

/** Pointers as the model wrote them, `chat#…` or `result#…`, one chip each. */
function PointerChips({ pointers }: { pointers: string[] }) {
  return (
    <div className="flex min-w-0 flex-wrap gap-2">
      {pointers.map((p) => (
        <PointerChip key={p} pointer={p} />
      ))}
    </div>
  );
}

/** A shell script out of tool arguments — the `script` field, else "". */
export function bashScriptOf(args: unknown): string {
  const a = args !== null && typeof args === "object" ? (args as Record<string, unknown>) : {};
  return typeof a.script === "string" ? a.script : "";
}

/** Spawn's carried pointers: each one with the line the model wrote for why
 *  it travels. */
function Carries({ pointers }: { pointers: unknown }) {
  const list = Array.isArray(pointers) ? pointers : [];
  if (list.length === 0) return null;
  return (
    <ul className="flex min-w-0 flex-col gap-2">
      {list.map((p, i) => {
        const o = p && typeof p === "object" ? (p as { hash?: unknown; description?: unknown }) : {};
        const hash = text(o.hash).replace(/^#+/, "");
        return (
          <li key={i} className="flex min-w-0 items-baseline gap-2 text-ui">
            {hash ? <PointerChip pointer={hash} /> : null}
            <span className="min-w-0 text-muted-foreground">{text(o.description)}</span>
          </li>
        );
      })}
    </ul>
  );
}
