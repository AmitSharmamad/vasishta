"use client";

// The corpus search as its own page shows it: the query in a search field,
// the tags it was scoped to inside it; the searcher's notes as the lines a
// search engine writes above results ("Showing results for …"); then the
// hits — site line, title, snippet with the query's words in ink. GetDocs
// reads the documents the hits named, one tab each.
import Link from "next/link";
import { Icons } from "@/lib/icons";
import { Prose } from "@/components/vasishta/markdown";
import { emphasize } from "@/components/vasishta/results";
import { resultMarkdown } from "@/lib/chat-stream";
import { docHref } from "@/lib/search-url";
import { cn } from "@/lib/utils";
import { Band, Chip, Empty, Facts, Failure, Frame, Outcome, Tabs, duration, plural, useTab, words } from "./kit";
import {
  phaseOf,
  type Call,
  type GetDocsArgs,
  type GetDocsResult,
  type SearchArgs,
  type SearchNote,
  type SearchResult,
} from "./types";

/** The query as it sat in the field: the words, the scope, how many asked for. */
export function QueryField({ query, tags, k, icon: Icon = Icons.Search }: { query: string; tags?: string[]; k?: number | null; icon?: typeof Icons.Search }) {
  return (
    <div className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-field px-2.5 shadow-field">
      <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-ui text-foreground">{query}</span>
      {tags?.map((t) => (
        <Chip key={t} tone="accent" className="shrink-0">
          {t}
        </Chip>
      ))}
      {k ? <span className="shrink-0 text-xs text-faint tabular-nums">top {k}</span> : null}
    </div>
  );
}

function Note({ note }: { note: SearchNote }) {
  const lead = { "read as": "Read as", corrected: "Showing results for", scoped: "Scoped to" }[note.kind];
  return (
    <p className="text-ui text-muted-foreground">
      {lead} <span className="text-foreground">{note.text}</span>
    </p>
  );
}

function tagsOf(tag: SearchArgs["tag"]): string[] {
  return tag ? (Array.isArray(tag) ? tag : [tag]) : [];
}

export function SearchResults({
  call,
  opened = [],
}: {
  call: Call<SearchArgs, SearchResult>;
  /** Hit ids a later GetDocs read — marked so the trail reads. */
  opened?: string[];
}) {
  const phase = phaseOf(call);
  const { args, result, error } = call;
  const terms = args.query.split(/\s+/).filter(Boolean);
  const hits = result?.hits ?? [];
  return (
    <Frame
      phase={phase}
      head={<QueryField query={args.query} tags={tagsOf(args.tag)} k={args.k} />}
      aside={call.ms !== undefined ? duration(call.ms) : null}
    >
      {phase === "failed" ? (
        <Band title={<Outcome phase="failed" label={words(error!.refusal ?? error!.code)} />}>
          <Failure error={error!} />
        </Band>
      ) : result ? (
        <>
          {result.notes.length ? (
            <div className="grid gap-0.5 border-t border-border px-3.5 py-2">
              {result.notes.map((n) => (
                <Note key={n.kind + n.text} note={n} />
              ))}
            </div>
          ) : null}
          {hits.length === 0 ? (
            <Band>
              <Empty>No document matched. A broader phrasing, or fewer tags, may find it.</Empty>
            </Band>
          ) : (
            <ol className="divide-y divide-border-muted border-t border-border">
              {hits.map((h) => {
                const read = opened.includes(h.id);
                return (
                  <li key={h.id} className={cn("group/hit relative px-3.5 py-3 hover:bg-wash", h.low && "opacity-70")}>
                    <p className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                      <span className="min-w-0 truncate font-mono">{h.id}</span>
                      <span className="flex-1" />
                      {h.low ? <span className="shrink-0 text-warning">Low confidence</span> : null}
                      {read ? (
                        <span className="flex shrink-0 items-center gap-1 text-foreground">
                          <Icons.Docs className="size-3" aria-hidden /> Read
                        </span>
                      ) : null}
                    </p>
                    <Link
                      href={docHref({ id: h.id, q: args.query })}
                      className="mt-0.5 block text-sm leading-6 font-medium text-foreground after:absolute after:inset-0 after:content-[''] group-hover/hit:underline"
                    >
                      {h.title}
                    </Link>
                    {h.snippet ? <p className="mt-0.5 text-ui leading-5 text-muted-foreground">{emphasize(h.snippet, terms)}</p> : null}
                  </li>
                );
              })}
            </ol>
          )}
          {result.facets.length ? (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-border px-3.5 py-2.5">
              <span className="mr-1 text-xs text-muted-foreground">Narrow by</span>
              {result.facets.map((f) => (
                <Chip key={f}>{f}</Chip>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </Frame>
  );
}

/** A doc's id, as a tab names it. */
function tabName(id: string): string {
  return id;
}

export function DocReader({ call }: { call: Call<GetDocsArgs, GetDocsResult> }) {
  const phase = phaseOf(call);
  const { args, result, error } = call;
  const docs = result?.docs ?? [];
  const tabs = docs.map((d) => ({ value: d.id, label: tabName(d.id) }));
  const [tab, setTab] = useTab(tabs);
  const doc = docs.find((d) => d.id === tab);
  return (
    <Frame
      phase={phase}
      head={
        <>
          <Icons.Docs className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 truncate text-foreground">
            {args.ids.length === 1 ? tabName(args.ids[0]!) : `${plural(args.ids.length, "document")}`}
          </span>
        </>
      }
      aside={
        <>
          {result?.missing.length ? <span className="text-danger">{result.missing.length} not found</span> : null}
          {call.ms !== undefined ? duration(call.ms) : null}
        </>
      }
    >
      {phase === "failed" ? (
        <Band title={<Outcome phase="failed" label={words(error!.refusal ?? error!.code)} />}>
          <Failure error={error!} />
        </Band>
      ) : result ? (
        <>
          {docs.length > 1 ? <Band title={<Tabs tabs={tabs} value={tab} onChange={setTab} />} /> : null}
          {doc ? (
            <div className="border-t border-border px-3.5 py-3">
              <p className="mb-2 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                <Link href={docHref({ id: doc.id })} className="min-w-0 truncate font-mono hover:text-foreground hover:underline">
                  {doc.id}
                </Link>
              </p>
              <div className="min-w-0 [&_p]:text-muted-foreground [&>div>*:first-child]:mt-0">
                <Prose source={resultMarkdown(doc.markdown)} />
              </div>
            </div>
          ) : null}
          {result.missing.length ? (
            <Band>
              <Facts>
                <span>No document under</span>
                {result.missing.map((id) => (
                  <Chip key={id} tone="danger">
                    {id}
                  </Chip>
                ))}
              </Facts>
            </Band>
          ) : null}
        </>
      ) : null}
    </Frame>
  );
}
