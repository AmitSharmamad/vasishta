"use client";

// Pointers in the transcript. Every tool result the kernel stamps opens with
// its pointer on its first line; every world call cites the search results that justify it as
// `refs`, and a kernel syscall (fold, read, spawn) names the pointers it acts
// on. Here a hash is an anchor: the bubble that minted it carries the
// chip, a ref or syscall-pointer chip on a later call links back to it, and a click scrolls
// there, opens the result and flashes it once. A chip is plain text: `[#hash]`
// for a result's own stamp, `[*hash]` for a reference to one (the hash is the
// same — the prefix only marks origin vs citation). While the pointer rests on
// one that links something — a citation, or the own chip of a row some call
// cites — the row at the far end of that link wears a ring, so the pair reads
// as a pair without reading the hex. The set of known
// hashes is derived from the entries, so a ref the kernel refused (unknown here
// too) renders dimmed and struck through rather than as a dead link.
import Link from "next/link";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Menu, copyItem, type MenuItem } from "@/components/app/menu";
import { useOpenHref } from "@/components/os/open";
import { docHref } from "@/lib/search-url";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import type { MemoryRow, Rendered } from "@/lib/agent";
import type { Link as Judged } from "@/lib/agent-stream";
import {
  hashOfId,
  foldsOf,
  hashOf,
  hiddenBy,
  pointerOf,
  refsOf,
  targetsOf,
  type Entry,
  type Fold,
} from "@/lib/chat-stream";
import { cn } from "@/lib/utils";

/** What a pointer names, as the card under a citation shows it: a label for
 *  the kind of thing, and its words cut short. */
export type Named = { label: string; text: string };

/** The transcript's own things by hash: the user's words, the answers, each
 *  result under its tool and reason, and every memory the gate showed. */
function namedIn(entries: Entry[]): Map<string, Named> {
  const found = new Map<string, Named>();
  for (const e of entries) {
    if (e.kind === "user" && e.pointer)
      found.set(e.pointer, { label: "Your message", text: e.text });
    if (e.kind === "answer" && e.pointer)
      found.set(e.pointer, { label: "Answer", text: e.text });
    if (e.kind === "memories")
      for (const m of e.memories)
        found.set(m.id, {
          label: m.kind === "fact" ? "Memory · fact" : "Memory · procedure",
          text: m.body,
        });
    if (e.kind !== "tool" || e.result === undefined) continue;
    const { hash, body } = pointerOf(e.result);
    const reason =
      typeof (e.args as { reason?: unknown } | null)?.reason === "string"
        ? String((e.args as { reason: string }).reason)
        : "";
    if (hash)
      found.set(hash, {
        label: `${e.name === "fetch" ? "Documentation" : "Result"} · ${e.name}${reason ? ` — ${reason}` : ""}`,
        text: body,
      });
  }
  return found;
}

type Target = { hash: string; n: number } | null;

/** The chip under the pointer: its hash, and whether it is a row's own chip
 *  (then the citing rows are the far end) or a citation (then the cited row is). */
type Lit = { hash: string; own: boolean } | null;

const PointerContext = createContext<{
  known: Set<string>;
  cited: Set<string>;
  /** What each hash names, for the card under a citation. */
  named: Map<string, Named>;
  /** The results this chat carried from another, each with the chat they live in. */
  carried: Map<string, string>;
  /** The results the model folded away, each with the fold that hides it. */
  hidden: Map<string, Fold>;
  /** What a dry-run install already found, by service: its facts as one line. */
  checks: Map<string, string>;
  lit: Lit;
  target: Target;
  jump: (hash: string) => void;
  light: (lit: Lit) => void;
}>({
  known: new Set(),
  cited: new Set(),
  named: new Map(),
  carried: new Map(),
  hidden: new Map(),
  checks: new Map(),
  lit: null,
  target: null,
  jump: () => {},
  light: () => {},
});

export function PointerProvider({
  entries,
  at,
  children,
}: {
  entries: Entry[];
  /** A hash to jump to once it is in the transcript, as a chip's click jumps. */
  at?: string;
  children: ReactNode;
}) {
  const [target, setTarget] = useState<Target>(null);
  const [lit, setLit] = useState<Lit>(null);
  const { known, cited, named, carried, hidden, checks } = useMemo(() => {
    const known = new Set<string>();
    const named = namedIn(entries);
    const checks = new Map<string, string>();
    const cited = new Set<string>();
    const carried = new Map<string, string>();
    const order: string[] = [];
    for (const e of entries) {
      if (e.kind === "opening")
        for (const row of e.pointers) carried.set(row.pointer, e.chat);
      if (e.kind !== "tool") continue;
      // A later reference to a result — a world call's `refs`, or a kernel
      // syscall's pointers (fold/read/spawn) — makes that result cited, so its
      // own chip lights and the pair rings.
      for (const r of refsOf(e.args)) cited.add(hashOf(r));
      for (const t of targetsOf(e.name, e.args)) cited.add(hashOf(t));
      if (e.result === undefined) continue;
      if (e.name === "install" && (e.args as { dry_run?: unknown } | undefined)?.dry_run === true) {
        for (const [name, facts] of checkedOf(pointerOf(e.result).body)) checks.set(name, facts);
      }
      if (e.name === "update" && (e.args as { dry_run?: unknown } | undefined)?.dry_run === true) {
        for (const [name, facts] of changedOf(pointerOf(e.result).body)) checks.set(name, facts);
      }
      const hash = pointerOf(e.result).hash;
      if (hash) {
        known.add(hash);
        order.push(hash);
      }
    }
    return {
      known,
      cited,
      named,
      carried,
      checks,
      hidden: hiddenBy(order, foldsOf(entries)),
    };
  }, [entries]);
  // The agent's open of a message or result: one jump, once it is in the transcript.
  const jumpedTo = useRef<string | null>(null);
  useEffect(() => {
    if (!at || jumpedTo.current === at || !known.has(at)) return;
    jumpedTo.current = at;
    setTarget((t) => ({ hash: at, n: (t?.n ?? 0) + 1 }));
  }, [at, known]);
  const value = useMemo(
    () => ({
      known,
      cited,
      named,
      carried,
      hidden,
      checks,
      lit,
      target,
      jump: (hash: string) => setTarget((t) => ({ hash, n: (t?.n ?? 0) + 1 })),
      light: setLit,
    }),
    [known, cited, named, carried, hidden, checks, lit, target],
  );
  return (
    <PointerContext.Provider value={value}>{children}</PointerContext.Provider>
  );
}

/** A dry run's rows that checked out, each as "28 operations · key auth". */
function checkedOf(body: string): [string, string][] {
  let rows: unknown;
  try {
    rows = JSON.parse(body);
  } catch {
    return [];
  }
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((r) => {
    const row = r && typeof r === "object" ? (r as Record<string, unknown>) : null;
    const done = row?.installed && typeof row.installed === "object" ? (row.installed as Record<string, unknown>) : null;
    if (!row || typeof row.name !== "string" || !done) return [];
    const facts = [
      typeof done.operations === "number" ? `${done.operations} operations` : "",
      typeof done.auth === "string" ? `${done.auth} auth` : "",
    ].filter(Boolean);
    return facts.length ? [[row.name, facts.join(" · ")] as [string, string]] : [];
  });
}

/** An update's dry run rows that checked out, each as "3 added · 4 changed · 1 dropped". */
function changedOf(body: string): [string, string][] {
  let rows: unknown;
  try {
    rows = JSON.parse(body);
  } catch {
    return [];
  }
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((r) => {
    const row = r && typeof r === "object" ? (r as Record<string, unknown>) : null;
    const done = row?.updated && typeof row.updated === "object" ? (row.updated as Record<string, unknown>) : null;
    if (!row || typeof row.name !== "string" || !done) return [];
    return [[row.name, `${Number(done.added ?? 0)} added · ${Number(done.changed ?? 0)} changed · ${Number(done.dropped ?? 0)} dropped`] as [string, string]];
  });
}

export function usePointers() {
  return useContext(PointerContext);
}

/** Whether the row that minted `hash` and cites `refs` is the far end of the
 *  chip under the pointer: the cited row while a citation is hovered, a
 *  citing row while a cited row's own chip is. The hovered row itself is not. */
export function useLitRow(hash: string | null, refs: string[]): boolean {
  const { lit } = usePointers();
  if (lit === null) return false;
  return lit.own ? refs.map(hashOf).includes(lit.hash) : hash === lit.hash;
}

/** The DOM id of the bubble that minted `hash`. */
export function anchorId(hash: string): string {
  return `p-${hash}`;
}

/** A pointer the model wrote inside its words: the row's chip when that row is
 *  in this transcript (a click jumps there), a link for a chat, and otherwise
 *  the words as they are, so an example or a stale name adds nothing. */
export function InlinePointer({ pointer }: { pointer: string }) {
  const { known, carried } = usePointers();
  const hash = hashOf(pointer);
  if (pointer.startsWith("chat#")) {
    return (
      <Link
        href={`/chat/${encodeURIComponent(hash)}`}
        title="Open this chat"
        className="font-mono text-xs text-muted-foreground underline decoration-border underline-offset-2 hover:text-foreground"
      >
        {pointer}
      </Link>
    );
  }
  if (!known.has(hash) && !carried.has(hash)) return <>{pointer}</>;
  return <PointerChip pointer={pointer} />;
}

/** One pointer as plain mono text, `kind#hash`, exactly as the model reads and
 *  writes it: a bubble's own (`own`, a click copies it) or a reference to one.
 *  A ref is a link when its bubble is in this transcript, dimmed and struck
 *  through otherwise. Resting on a linking chip lights the far end of its link. */
export function PointerChip({
  pointer,
  own = false,
  className,
}: {
  pointer: string;
  own?: boolean;
  className?: string;
}) {
  const { known, cited, carried, lit, jump, light } = usePointers();
  const open = useOpenHref();
  const hash = hashOf(pointer);
  const label =
    pointer.includes("#") && !pointer.startsWith("#") ? pointer : `#${hash}`;
  const from = !own && !known.has(hash) ? carried.get(hash) : undefined;
  // A document the chip names has its own page, by the id search shows.
  const doc = pointer.startsWith("document#") && hash ? docHref({ id: hash }) : null;
  const opens: MenuItem[] = doc
    ? [
        { label: "Open document", onSelect: () => open(doc) },
        { label: "Open in new window", onSelect: () => open(doc, true) },
      ]
    : [];
  const copies: MenuItem[] = [
    copyItem("Copy pointer", label),
    ...(doc ? [copyItem("Copy document id", hash)] : []),
  ];
  if (from !== undefined) {
    // A result carried from another chat: the chip reads back there, on that result.
    const there = `/chat/${encodeURIComponent(from)}#${anchorId(hash)}`;
    return (
      <Menu
        label="Pointer"
        items={[
          { label: "Open", primary: true, onSelect: () => open(there) },
          { label: "Open in new window", onSelect: () => open(there, true) },
          ...opens,
          "rule",
          ...copies,
        ]}
      >
        <Link
          href={there}
          title="Open in the chat it came from"
          className={cn(
            "inline-flex h-5 items-center px-1 font-mono text-xs leading-4 tabular-nums text-muted-foreground hover:text-foreground",
            className,
          )}
        >
          {label}
        </Link>
      </Menu>
    );
  }
  const linked = !own && known.has(hash);
  const anchor = own && cited.has(hash);
  const links = linked || anchor;
  const copy = () =>
    navigator.clipboard
      .writeText(label)
      .then(() => toast.success("Pointer copied"))
      .catch(() => toast.error("Couldn't copy — the clipboard was refused"));
  const rest = links ? () => light({ hash, own }) : undefined;
  const leave = links ? () => light(null) : undefined;
  // A right click: the bold item is the click's own (copy an own chip, go to
  // the step a citation names), then the document it names, then the copies.
  const menu: MenuItem[] = own
    ? [Object.assign(copyItem("Copy pointer", label), { primary: true }), ...opens, "rule", ...copies.slice(1)]
    : [
        ...(linked ? [{ label: "Show the step that found it", primary: true, onSelect: () => jump(hash) }] : []),
        ...opens,
        "rule",
        ...copies,
      ];
  return (
    <Menu label="Pointer" items={menu}>
      <Button
        variant="ghost"
        size="xs"
        onClick={(event) => {
          event.stopPropagation();
          if (own) copy();
          else if (linked) jump(hash);
        }}
        onMouseEnter={rest}
        onMouseLeave={leave}
        onFocus={rest}
        onBlur={leave}
        disabled={!own && !linked}
        title={
          own
            ? anchor
              ? "Cited by a later call — click to copy"
              : "Copy this pointer"
            : linked
              ? "Go to the cited result"
              : "Not in this transcript"
        }
        className={cn(
          "h-5 shrink-0 px-1 font-mono text-xs leading-4 font-normal tabular-nums text-muted-foreground hover:bg-transparent disabled:opacity-100",
          (own || linked) && "hover:text-foreground",
          links && lit?.hash === hash && "text-foreground",
          !own && !linked && "text-muted-foreground/50 line-through",
          className,
        )}
      >
        {label}
      </Button>
    </Menu>
  );
}

/** The user's memories, fetched once per page for the cards: a cited memory
 *  the gate never showed in this chat is read from the store, not the window. */
let memoriesOnce: Promise<MemoryRow[]> | null = null;

/** The agent through the `/api/agent` rewrite, with the browser's cookie: the
 *  server-only client in lib/agent cannot be imported here. */
async function fromAgent<T>(path: string): Promise<T> {
  const res = await fetch(`/api/agent${path}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`the agent replied HTTP ${res.status}`);
  return (await res.json()) as T;
}

function useStoreNamed(
  pointer: string,
  known: Named | undefined,
): Named | undefined {
  const [found, setFound] = useState<Named | undefined>(known);
  useEffect(() => {
    if (known) return;
    const hash = hashOf(pointer);
    const kind = pointer.slice(0, pointer.indexOf("#"));
    let on = true;
    if (kind === "memory") {
      memoriesOnce ??= fromAgent<MemoryRow[]>("/memories").catch(() => {
        memoriesOnce = null;
        return [];
      });
      void memoriesOnce.then((rows) => {
        const row = rows.find((m) => hashOfId(m.id) === hash);
        if (on && row)
          setFound({
            label: row.kind === "fact" ? "Memory · fact" : "Memory · procedure",
            text: row.body,
          });
      });
    } else if (kind === "document" && hash) {
      void fromAgent<Rendered>(`/documents/${encodeURIComponent(hash)}`)
        .then((row) => {
          if (on)
            setFound({
              label: `Documentation · ${row.service} · ${row.key}`,
              text: row.content,
            });
        })
        .catch(() => {});
    }
    return () => {
      on = false;
    };
  }, [pointer, known]);
  return known ?? found;
}

/** The question a link answered, as the card says it. */
const QUESTION: Record<string, string> = {
  ask: "asks for this call",
  instructs: "instructs this call",
  needed: "needed for this call",
  result: "gives this call a fact or a value",
  obeys: "tells the agent to make this call",
  answer: "states the step this call carries out",
};

/** A citation with the cited thing under it, the way an encyclopedia shows a
 *  reference inline: rest on the chip and a card opens with the kind of thing,
 *  its words cut short, and the judge's answer per question; the click still
 *  jumps. A pointer that names nothing here shows the chip alone. */
export function Citation({
  pointer,
  links = [],
  children,
}: {
  pointer: string;
  links?: Judged[];
  children: ReactNode;
}) {
  const { named } = usePointers();
  const hash = hashOf(pointer);
  const thing = useStoreNamed(pointer, named.get(hash));
  const asked = links.filter((l) => hashOf(l.pointer) === hash);
  if (!thing && asked.length === 0) return <>{children}</>;
  return (
    <HoverCard openDelay={250} closeDelay={100}>
      <HoverCardTrigger asChild>{children}</HoverCardTrigger>
      <HoverCardContent className="w-80 max-w-[calc(100vw-2rem)] space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="label-sm">{thing?.label ?? "Cited"}</span>
          <span className="font-mono text-xs text-muted-foreground">
            {pointer}
          </span>
        </div>
        {thing ? (
          <p className="line-clamp-6 text-sm leading-5 break-words whitespace-pre-wrap text-foreground">
            {thing.text.trim() || "(empty)"}
          </p>
        ) : null}
        {asked.length > 0 ? (
          <ul className="space-y-1 border-t border-border pt-2 text-xs">
            {asked.map((l) => (
              <li
                key={l.question}
                className="flex items-baseline justify-between gap-2"
              >
                <span className="text-muted-foreground">
                  {QUESTION[l.question] ?? l.question}
                </span>
                <span
                  className={cn(
                    "tabular-nums",
                    l.answer === "holds"
                      ? "text-foreground"
                      : l.answer === "fails"
                        ? "text-danger"
                        : "text-faint",
                  )}
                >
                  {l.answer}
                  {l.strength !== null ? ` ${l.strength.toFixed(2)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </HoverCardContent>
    </HoverCard>
  );
}
