"use client";

// The pieces every tool card shares: highlighted code in a language
// (through the markdown pipeline's own highlighter, so the token inks are
// the app's), a JSON tree the user can fold, the first table hiding in a
// JSON value, and a clamp that holds a long block to a readable height with
// one "Show all" instead of a scroll box inside the scrolling transcript.
import { useState, type ReactNode } from "react";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Menu, copyItem } from "@/components/app/menu";
import { Prose } from "@/components/vasishta/markdown";
import { cn } from "@/lib/utils";

/** Code in a language, highlighted, unboxed — the card around it is the edge.
 *  The fence is longer than any backtick run inside, so code that itself
 *  holds a fence never breaks out of it. */
export function Highlighted({
  code,
  lang,
  className,
  wrap = true,
}: {
  code: string;
  lang: string;
  className?: string;
  /** Wrap long lines (default), or keep each on one line — beside line numbers. */
  wrap?: boolean;
}) {
  const longest = Math.max(2, ...Array.from(code.matchAll(/`+/g), (m) => m[0].length));
  const fence = "`".repeat(longest + 1);
  // A right click copies the code; a selection keeps the browser's own menu.
  return (
    <Menu label="Code" items={[Object.assign(copyItem("Copy", code, "code"), { primary: true })]}>
      <div
        className={cn(
          "min-w-0 [&_pre]:my-0 [&_pre]:rounded-none [&_pre]:border-0 [&_pre]:bg-transparent [&_pre]:p-0 [&_pre_code]:text-ui [&_pre_code]:leading-6",
          wrap ? "[&_pre]:break-words [&_pre]:whitespace-pre-wrap" : "[&_pre]:overflow-visible [&_pre]:whitespace-pre",
          className,
        )}
      >
        <Prose source={`${fence}${lang}\n${code}\n${fence}`} />
      </div>
    </Menu>
  );
}

/** Holds a block to about two dozen lines, fades its foot, and offers the
 *  rest on a click. Short content renders as it is. */
export function Clamp({ children, long }: { children: ReactNode; long: boolean }) {
  const [all, setAll] = useState(false);
  if (!long) return <>{children}</>;
  return (
    <div className="relative">
      <div className={cn(!all && "max-h-96 overflow-hidden")}>{children}</div>
      {!all ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-card to-transparent" />
      ) : null}
      <div className={cn("flex justify-center", all ? "pt-2" : "absolute inset-x-0 bottom-1")}>
        <Button variant="link" size="xs" onClick={() => setAll((v) => !v)} aria-expanded={all} className="h-auto p-0 text-xs text-muted-foreground hover:text-foreground">
          {all ? "Show less" : "Show all"}
        </Button>
      </div>
    </div>
  );
}

// --- JSON --------------------------------------------------------------------

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** The text as JSON, or undefined when it isn't. */
export function parseJson(text: string): Json | undefined {
  const t = text.trim();
  if (!t || !"{[\"".includes(t[0]!) && !/^(-?\d|true|false|null)/.test(t)) return undefined;
  try {
    return JSON.parse(t) as Json;
  } catch {
    return undefined;
  }
}

const isObject = (v: Json): v is { [key: string]: Json } =>
  v !== null && typeof v === "object" && !Array.isArray(v);

/** A primitive in its ink: strings moss, numbers ochre, true/false/null murrey. */
function Leaf({ value }: { value: Json }) {
  if (value === null) return <span className="text-murrey">null</span>;
  if (typeof value === "boolean") return <span className="text-murrey">{String(value)}</span>;
  if (typeof value === "number") return <span className="text-ochre">{value}</span>;
  return <span className="break-all text-moss">&quot;{String(value)}&quot;</span>;
}

/** A size note for a folded node: `{3}` / `[12]`. */
function count(value: Json): string {
  return Array.isArray(value) ? `[${value.length}]` : `{${Object.keys(value as object).length}}`;
}

/** Items past this many under one node are summarised, not drawn. */
const NODE_LIMIT = 50;

function Node({ name, value, depth, open: initial }: { name?: string; value: Json; depth: number; open: boolean }) {
  const [open, setOpen] = useState(initial);
  const branch = value !== null && typeof value === "object";
  const key = name !== undefined ? <span className="text-verdigris">{name}</span> : null;
  if (!branch) {
    return (
      <div className="pl-4">
        {key}
        {key ? <span className="text-faint">: </span> : null}
        <Leaf value={value} />
      </div>
    );
  }
  const entries: Array<[string | undefined, Json]> = Array.isArray(value)
    ? value.map((v) => [undefined, v])
    : Object.entries(value);
  const empty = entries.length === 0;
  const [l, r] = Array.isArray(value) ? ["[", "]"] : ["{", "}"];
  return (
    <div className={cn(depth > 0 && "pl-4")}>
      <Button
        type="button"
        variant="ghost"
        onClick={() => setOpen((o) => !o)}
        disabled={empty}
        className="-ml-4 h-6 gap-0 rounded-sm px-0 font-mono text-ui font-normal hover:bg-transparent disabled:opacity-100"
        aria-expanded={empty ? undefined : open}
      >
        <Icons.Disclose
          className={cn("size-3.5 shrink-0 text-faint transition-transform", open && "rotate-180", empty && "invisible")}
          aria-hidden
        />
        {key}
        {key ? <span className="text-faint">: </span> : null}
        <span className="text-faint">{empty ? `${l}${r}` : open ? l : `${l} … ${r}`}</span>
        {!empty && !open ? <span className="ml-2 text-xs text-faint">{count(value)}</span> : null}
      </Button>
      {open && !empty ? (
        <>
          {entries.slice(0, NODE_LIMIT).map(([k, v], i) => (
            <Node key={k ?? i} name={k ?? String(i)} value={v} depth={depth + 1} open={depth < 1} />
          ))}
          {entries.length > NODE_LIMIT ? (
            <div className="pl-4 text-faint">… {entries.length - NODE_LIMIT} more</div>
          ) : null}
          <div className="text-faint">{r}</div>
        </>
      ) : null}
    </div>
  );
}

/** A JSON value as a tree: the first two levels open, deeper ones folded. */
export function JsonTree({ value }: { value: Json }) {
  return (
    <div className="pl-4 font-mono text-ui leading-6 text-foreground">
      <Node value={value} depth={0} open />
    </div>
  );
}

/** The table a JSON value holds, if any: the value itself when it is a list
 *  of records, else the first list of records one level down (`items`,
 *  `data`, `results` — whatever the API called it), named. */
export function tableOf(value: Json): { name: string | null; rows: { [key: string]: Json }[] } | null {
  const records = (v: Json) => Array.isArray(v) && v.length > 0 && v.every(isObject);
  if (records(value)) return { name: null, rows: value as { [key: string]: Json }[] };
  if (isObject(value)) {
    for (const [k, v] of Object.entries(value)) {
      if (records(v)) return { name: k, rows: v as { [key: string]: Json }[] };
    }
  }
  return null;
}

/** One cell's face: a primitive as it reads, anything nested as a short
 *  faint JSON line. */
export function cellFace(value: Json | undefined): ReactNode {
  if (value === undefined) return null;
  if (value === null) return <span className="text-faint">null</span>;
  if (typeof value === "object") {
    const s = JSON.stringify(value);
    return <span className="text-faint">{s.length > 60 ? `${s.slice(0, 60)}…` : s}</span>;
  }
  if (typeof value === "boolean") return <span className="text-murrey">{String(value)}</span>;
  return String(value);
}
