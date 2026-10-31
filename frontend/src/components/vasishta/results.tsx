// The ranked column: one row per hit, in the order the agent's own searcher
// returns them, laid out like a search engine's results page: on the page,
// not in a card, in one readable column. Each row is site / title / snippet;
// the whole row opens the document's page. `ResultItem` is that row, shared with
// the live web's results. A corpus hit's right-click menu opens the document
// (here or in a new window), copies its id or link, narrows the search to its
// service, or starts a new chat about it.
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { Hit } from "@/lib/agent";
import { Mark } from "@/lib/marks";
import { docHref, hitTitle, searchHref } from "@/lib/search-url";
import { LinkMenu } from "@/components/app/link-menu";

/** Terms this short go unemboldened: one- and two-letter matches ("a", "id")
 *  fall in nearly every sentence, and marking them turns the snippet to noise. */
const MIN_BOLD = 3;

function escape(term: string): string {
  return term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Embolden the query's terms — whole word, so a query for `message` lights
 *  up `messages` entire rather than leaving a bare `s`. */
export function emphasize(snippet: string, terms: string[]) {
  const wanted = terms.filter((t) => t.length >= MIN_BOLD).map(escape);
  if (wanted.length === 0) return snippet;
  const pattern = new RegExp(`\\b(?:${wanted.join("|")})\\w*`, "gi");
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const match of snippet.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (at > last) out.push(snippet.slice(last, at));
    out.push(
      <b key={at} className="font-semibold text-foreground">
        {match[0]}
      </b>,
    );
    last = at + match[0].length;
  }
  out.push(snippet.slice(last));
  return out;
}

/** The brand a site line stands for: a service's slug as it is, a web host's
 *  registered name (docs.stripe.com → stripe, en.wikipedia.org → wikipedia). */
function brandOf(site: string): string {
  const labels = site.replace(/^www\./, "").split(".");
  return labels.length > 1 ? labels[labels.length - 2]! : site;
}

/** One hit, the same row for the corpus and the live web, laid out the way a
 *  search engine's results are, so it reads at a glance: the site (its mark on
 *  a round tile, its name, then where in it the page lives), the title as the
 *  link in the link ink, and the snippet under it, clamped to two lines with
 *  the query's terms lit. The whole row is the link; it washes on hover. */
export function ResultItem({
  site,
  path,
  title,
  href,
  external = false,
  snippet,
  used,
}: {
  site: string;
  path?: string;
  title: React.ReactNode;
  href: string;
  /** A real page off the app — opens in a new tab. */
  external?: boolean;
  snippet?: React.ReactNode;
  /** How often the agent's cited calls on this document held up, from the click log. */
  used?: number;
}) {
  const cls =
    "text-foreground after:absolute after:inset-0 after:rounded-lg after:content-[''] group-hover/result:underline focus-visible:outline-none";
  const name = site.replace(/^www\./, "");
  return (
    <li className="group/result relative rounded-lg px-4 py-3.5 transition-colors hover:bg-wash has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/60">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
          <Mark slug={brandOf(site)} className="size-3.5" />
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-ui text-foreground">{name}</span>
          {path ? <span className="block truncate text-xs text-muted-foreground">{`${name} › ${path.replace(/^\//, "").split("/").join(" › ")}`}</span> : null}
        </span>
        {used ? (
          <span
            className="relative z-10 shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground"
            title="Times the agent cited this doc, the citation held up and the service accepted the call"
          >
            Used by the agent {used}×
          </span>
        ) : null}
      </div>
      <h3 className="mt-2 text-lg leading-snug font-normal">
        {external ? (
          <a href={href} target="_blank" rel="noreferrer" className={cls}>
            {title}
          </a>
        ) : (
          <Link href={href} className={cls}>
            {title}
          </Link>
        )}
      </h3>
      {snippet ? <p className="mt-1 line-clamp-2 text-ui leading-6 text-muted-foreground">{snippet}</p> : null}
    </li>
  );
}

function Result({ hit, q, page, used }: { hit: Hit; q: string; page: number; used?: number }) {
  const terms = q.split(/\s+/).filter(Boolean);
  const href = docHref({ id: hit.id, q, page });
  return (
    <LinkMenu
      label={hitTitle(hit)}
      items={[
        { label: "Open document", open: href, primary: true },
        { label: "Open in new window", open: href, fresh: true },
        "rule",
        { label: "Copy document id", copy: hit.id },
        { label: "Copy link", link: docHref({ id: hit.id }) },
        "rule",
        { label: "Search this service only", open: searchHref({ q, services: [hit.service] }) },
        { label: "Ask in a new chat", ask: `About “${hitTitle(hit)}” in ${hit.service} (doc ${hit.id}): ` },
      ]}
    >
      <ResultItem site={hit.service} path={hit.key} title={emphasize(hitTitle(hit), terms)} href={href} used={used} />
    </LinkMenu>
  );
}

/** The results column, shared by Search and Web: on the page, not in a card,
 *  the way a search engine lays results out: the count above, the results in
 *  one readable column, the pager under them. The rows' own padding sits
 *  outside the column's edge, so their text lines up with the page title. */
export function ResultList({
  meta,
  footer,
  children,
}: {
  meta?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-label="Results" className="max-w-2xl">
      {meta ? <p className="mb-2 text-ui text-muted-foreground">{meta}</p> : null}
      <ol className="-mx-4 grid grid-cols-[minmax(0,1fr)] gap-1">{children}</ol>
      {footer ? <div className="mt-6 text-xs text-muted-foreground">{footer}</div> : null}
    </section>
  );
}

export function Results({
  hits,
  q,
  page,
  meta,
  footer,
  used = {},
}: {
  hits: Hit[];
  q: string;
  page: number;
  /** The head band's count line. */
  meta?: React.ReactNode;
  /** The foot band: the count and the pager. */
  footer?: React.ReactNode;
  /** By hit id: how often a cited call on it held up. */
  used?: Record<string, number>;
}) {
  return (
    <ResultList meta={meta} footer={footer}>
      {hits.map((hit) => (
        <Result key={hit.id} hit={hit} q={q} page={page} used={used[hit.id]} />
      ))}
    </ResultList>
  );
}

/** The cold page's suggestions, under the centred box: a few queries as
 *  rounded chips, so they read as things to try, never as results. */
export function Openers({ queries, href }: { queries: string[]; href: (q: string) => string }) {
  return (
    <nav aria-label="Suggested searches" className="flex flex-wrap items-center justify-center gap-2">
      <span className="text-ui text-muted-foreground">Try</span>
      {queries.map((q) => (
        <Button key={q} asChild variant="outline" size="sm" className="rounded-full">
          <Link href={href(q)}>{q}</Link>
        </Button>
      ))}
    </nav>
  );
}
