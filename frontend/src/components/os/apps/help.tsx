"use client";

// The Manual, the desktop's own: every tool the agent has and what it is told,
// in the agent's own words (docs/export.py writes them from the code, lib/help.ts
// reads them), in a shape made for reading on the desktop, as a system's manual:
//   Index    one search, the parts as tiles under their sections (Kernel, World…),
//            then every tool A to Z.
//   Topic    a part: its glyph, its line, its pages as rows.
//   Article  one reading column, the part it belongs to above the title, On
//            this page beside it when the window is wide, Next in the part below.
//   Search   titles, lines, headings and text, grouped by part, as you type.
// Down the left, as every app keeps its places: Index, then the parts under their
// sections, the one in view (or holding the open page) lit.
// Where you are is the window's address (?topic, ?page), so the title
// bar's Back and Forward walk your reading; the search stays in the app, so a
// keystroke never reloads the window. Everything is drawn in the user's
// appearance: their mode, look, colour and typeface.
import { createElement, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Help, HelpBook, HelpNode, HelpPage } from "@/lib/help";
import { Icons, type IconType } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/app/empty-state";
import { Prose } from "@/components/vasishta/markdown";

type Folder = Extract<HelpNode, { kind: "folder" }>;

/** A topic's glyph, by its folder's name; the register's meanings, never a new one. */
const GLYPHS: Record<string, IconType> = {
  instructions: Icons.Agent,
  window: Icons.Fold,
  process: Icons.Chats,
  memory: Icons.Memory,
  services: Icons.Services,
  calling: Icons.Rest,
  events: Icons.Subscriptions,
  web: Icons.Web,
  sandbox: Icons.Sandbox,
  screen: Icons.Window,
};
/** A topic's glyph as an element (the register's component, chosen by name). */
const glyph = (name: string, className: string) =>
  createElement(GLYPHS[name] ?? Icons.Docs, { className });

/** Every page under a node, in reading order. */
function pagesOf(nodes: HelpNode[]): { slug: string; title: string }[] {
  return nodes.flatMap((n) =>
    n.kind === "page"
      ? [n]
      : n.kind === "folder"
        ? [
            ...(n.slug ? [{ slug: n.slug, title: n.title }] : []),
            ...pagesOf(n.children),
          ]
        : [],
  );
}

/** A book's topics (its folders) and the pages before the first of them (Start here). */
function shapeOf(book: HelpBook) {
  const topics = book.nav.filter((n): n is Folder => n.kind === "folder");
  const start = book.nav.filter(
    (n): n is Extract<HelpNode, { kind: "page" }> => n.kind === "page",
  );
  return { topics, start };
}

/** The `## ` headings of a page, for On this page and the search. */
const headingsOf = (body: string) =>
  [...body.matchAll(/^##\s+(.+)$/gm)].map((m) => m[1]!.trim());

/** The topic a page sits in, if any. */
function topicOf(book: HelpBook, slug: string): Folder | undefined {
  return shapeOf(book).topics.find(
    (t) => t.slug === slug || pagesOf(t.children).some((p) => p.slug === slug),
  );
}

export function HelpApp({ help }: { help: Help | null }) {
  const router = useRouter();
  const path = usePathname() ?? "/manual";
  const search = useSearchParams();
  const [query, setQuery] = useState("");

  if (!help?.books.length) {
    return (
      <div className="grid h-full place-items-center p-6">
        <EmptyState
          icon={Icons.Help}
          title="The manual isn’t here"
          description="It ships beside the app in docs/manual. This build doesn’t have it."
        />
      </div>
    );
  }

  const go = (params: Record<string, string>) => {
    setQuery("");
    const next = new URLSearchParams(params).toString();
    router.push(next ? `${path}?${next}` : path);
  };
  const book = help.books[0]!;
  /** A page by its address; the manual's own index is the Index. */
  const open = (slug: string) => go(slug === book.slug ? {} : { page: slug });
  const pageSlug = search?.get("page") ?? "";
  const page = help.pages[pageSlug];
  const topic = search?.get("topic")
    ? shapeOf(book).topics.find(
        (t) =>
          t.slug === search.get("topic") ||
          `${book.slug}/${t.name}` === search.get("topic"),
      )
    : undefined;
  const home = !page && !topic;
  /** The topic in view: the one open, or the one the open page belongs to. */
  const here = topic ?? (page ? topicOf(book, page.slug) : undefined);
  const topicKey = (b: HelpBook, t: Folder) => t.slug ?? `${b.slug}/${t.name}`;

  return (
    <div className="flex h-full min-h-0">
      {/* The parts down the left, as every app keeps its places: Index, then each section's parts. */}
      <nav aria-label="Manual" className="flex w-56 shrink-0 flex-col gap-4 overflow-y-auto bg-card p-2 shadow-[1px_0_0_0_var(--border)] max-md:hidden">
        <Button
          variant="ghost"
          aria-current={home ? "page" : undefined}
          onClick={() => go({})}
          className={cn("h-8 justify-start gap-2 px-2 font-normal", home ? "bg-wash text-foreground" : "text-muted-foreground")}
        >
          <Icons.Help />
          <span className="truncate">Index</span>
        </Button>
        {sectionsOf(book).map((s) => (
          <section key={s.title} aria-label={s.title} className="flex flex-col gap-1">
            <h2 className="label-sm px-2">{s.title}</h2>
            {s.topics.map((t) => {
              const on = here === t;
              return (
                <Button
                  key={topicKey(book, t)}
                  variant="ghost"
                  aria-current={on ? "page" : undefined}
                  onClick={() => go({ topic: topicKey(book, t) })}
                  className={cn("h-8 justify-start gap-2 px-2 font-normal", on ? "bg-wash text-foreground" : "text-muted-foreground")}
                >
                  {glyph(t.name, "size-4 shrink-0")}
                  <span className="truncate">{t.title}</span>
                </Button>
              );
            })}
          </section>
        ))}
      </nav>
    <div className="flex min-w-0 flex-1 flex-col @container">
      {home ? null : (
        <Bar book={book} query={query} onQuery={setQuery} onHome={() => go({})} />
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* The Index keeps its own search in place, the results under it; elsewhere they take the page. */}
        {!home && query.trim() ? (
          <Results help={help} book={book} query={query} open={open} />
        ) : page ? (
          <Article
            book={book}
            page={page}
            open={open}
            openTopic={(t) => go({ topic: t })}
            pages={help.pages}
          />
        ) : topic ? (
          <Topic topic={topic} pages={help.pages} open={open} />
        ) : (
          <Home
            help={help}
            book={book}
            query={query}
            onQuery={setQuery}
            open={open}
            openTopic={(t) => go({ topic: t })}
          />
        )}
      </div>
    </div>
    </div>
  );
}

/** The search field: large on Home, compact in the bar. */
function Search({
  value,
  onChange,
  large = false,
}: {
  value: string;
  onChange: (q: string) => void;
  large?: boolean;
}) {
  return (
    <span
      className={cn(
        "relative block",
        large ? "w-full max-w-xl" : "w-64 max-w-full",
      )}
    >
      <Icons.Search
        className={cn(
          "pointer-events-none absolute top-1/2 -translate-y-1/2 text-faint",
          large ? "left-4 size-5" : "left-2.5 size-3.5",
        )}
        aria-hidden
      />
      <Input
        type="search"
        aria-label="Search the manual"
        placeholder={large ? "Search for a tool or a word" : "Search the manual"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn("[&::-webkit-search-cancel-button]:appearance-none", large ? "h-12 rounded-full pl-12 text-read" : "h-8 pl-8")}
      />
    </span>
  );
}

/** Off the Index: a way back to it, named for the manual, and the search. */
function Bar({
  book,
  query,
  onQuery,
  onHome,
}: {
  book: HelpBook;
  query: string;
  onQuery: (q: string) => void;
  onHome: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2 px-4 py-2 shadow-[inset_0_-1px_0_0_var(--border)]">
      <Button
        variant="ghost"
        size="sm"
        onClick={onHome}
        className="gap-2 px-2 font-medium"
      >
        <Icons.Help />
        {book.title}
      </Button>
      <span className="flex-1" />
      <Search value={query} onChange={onQuery} />
    </div>
  );
}

/** The book's parts under the section labels its meta.json gives them, in order. */
function sectionsOf(book: HelpBook): { title: string; topics: Folder[] }[] {
  const out: { title: string; topics: Folder[] }[] = [];
  for (const n of book.nav) {
    if (n.kind === "section") out.push({ title: n.title, topics: [] });
    else if (n.kind === "folder") out.at(-1)?.topics.push(n);
  }
  return out.filter((s) => s.topics.length);
}

/** The Index: the search, the parts as tiles under their sections, then the manual's own index page. */
function Home({
  help,
  book,
  query,
  onQuery,
  open,
  openTopic,
}: {
  help: Help;
  book: HelpBook;
  query: string;
  onQuery: (q: string) => void;
  open: (slug: string) => void;
  openTopic: (topic: string) => void;
}) {
  const index = help.pages[book.slug];
  return (
    <div className="rise mx-auto flex max-w-4xl flex-col gap-10 px-8 py-10 max-md:px-5">
      <header className="flex flex-col items-center gap-4 text-center">
        <span className="grid size-12 place-items-center rounded-2xl bg-secondary text-foreground">
          <Icons.Help className="size-6" />
        </span>
        <h1 className="type-h1">{book.title}</h1>
        {index?.description ? (
          <p className="max-w-lg text-read text-muted-foreground">{index.description}</p>
        ) : null}
        <Search value={query} onChange={onQuery} large />
      </header>

      {query.trim() ? (
        <Results help={help} book={book} query={query} open={open} bare />
      ) : (
        sectionsOf(book).map((s) => (
          <section key={s.title} className="flex flex-col gap-3">
            <h2 className="label-sm">{s.title}</h2>
            <div className="grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-3">
              {s.topics.map((t) => {
                const inside = pagesOf(t.children);
                return (
                  <Button
                    key={t.name}
                    variant="outline"
                    onClick={() => openTopic(t.slug ?? `${book.slug}/${t.name}`)}
                    className="h-auto items-start justify-start gap-3 rounded-xl bg-card px-4 py-4 text-left font-normal whitespace-normal shadow-card"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-foreground">
                      {glyph(t.name, "size-4.5")}
                    </span>
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="text-ui font-medium text-foreground">{t.title}</span>
                      <span className="line-clamp-2 text-ui text-muted-foreground">
                        {inside.map((p) => p.title).join(" · ")}
                      </span>
                    </span>
                  </Button>
                );
              })}
            </div>
          </section>
        ))
      )}

      {query.trim() || !index?.body ? null : (
        <Body page={index} book={book} pages={help.pages} open={open} />
      )}
    </div>
  );
}

/** A page's Markdown; a link to another page of the manual (its file, as on GitHub) opens it here. */
function Body({
  page,
  book,
  pages,
  open,
}: {
  page: HelpPage;
  book: HelpBook;
  pages: Record<string, HelpPage>;
  open: (slug: string) => void;
}) {
  // A folder's index.md is its folder's address, so its links start inside the folder.
  const folder = page.slug === book.slug || shapeOf(book).topics.some((t) => t.slug === page.slug);
  const from = folder ? `${page.slug}/` : page.slug.slice(0, page.slug.lastIndexOf("/") + 1);
  return (
    <div
      onClickCapture={(event) => {
        const href = (event.target as HTMLElement).closest("a")?.getAttribute("href") ?? "";
        if (!href.endsWith(".md")) return;
        const to = new URL(href, `http://manual/${from}`).pathname
          .slice(1)
          .replace(/\.md$/, "")
          .replace(/\/?index$/, "");
        if (!pages[to]) return;
        // Stopped here, so the window's own link catcher never opens the file as a page of its own.
        event.preventDefault();
        event.stopPropagation();
        open(to);
      }}
    >
      <Prose source={page.body} size="reading" />
    </div>
  );
}

function Topic({
  topic,
  pages,
  open,
}: {
  topic: Folder;
  pages: Record<string, HelpPage>;
  open: (slug: string) => void;
}) {
  const inside = pagesOf(topic.children);
  return (
    <div className="rise mx-auto flex max-w-2xl flex-col gap-6 px-8 py-8 max-md:px-5">
      <header className="flex items-start gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-secondary text-foreground">
          {glyph(topic.name, "size-6")}
        </span>
        <span className="flex flex-col gap-1">
          <h1 className="type-h1">{topic.title}</h1>
          {topic.description ? (
            <p className="text-read text-muted-foreground">
              {topic.description}
            </p>
          ) : null}
        </span>
      </header>
      <ul className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-card">
        {[
          ...(topic.slug ? [{ slug: topic.slug, title: topic.title }] : []),
          ...inside,
        ].map((p, i) => (
          <li key={p.slug} className={cn(i > 0 && "border-t border-border")}>
            <Button
              variant="ghost"
              onClick={() => open(p.slug)}
              className="h-auto w-full justify-between gap-4 rounded-none px-4 py-3 text-left font-normal whitespace-normal"
            >
              <span className="flex min-w-0 flex-col gap-1">
                <span className="text-ui font-medium text-foreground">
                  {p.slug === topic.slug
                    ? `About ${topic.title.toLowerCase()}`
                    : p.title}
                </span>
                {pages[p.slug]?.description ? (
                  <span className="text-ui text-muted-foreground">
                    {pages[p.slug]!.description}
                  </span>
                ) : null}
              </span>
              <Icons.ChevronRight
                className="size-4 shrink-0 text-faint"
                aria-hidden
              />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Article({
  book,
  page,
  pages,
  open,
  openTopic,
}: {
  book: HelpBook;
  page: HelpPage;
  pages: Record<string, HelpPage>;
  open: (slug: string) => void;
  openTopic: (topic: string) => void;
}) {
  const body = useRef<HTMLDivElement>(null);
  const topic = topicOf(book, page.slug);
  const order = topic
    ? [
        ...(topic.slug ? [{ slug: topic.slug, title: topic.title }] : []),
        ...pagesOf(topic.children),
      ]
    : shapeOf(book).start;
  const at = order.findIndex((p) => p.slug === page.slug);
  const next = at >= 0 ? order[at + 1] : undefined;
  const headings = headingsOf(page.body);
  const jump = (heading: string) =>
    [...(body.current?.querySelectorAll("h2") ?? [])]
      .find((h) => h.textContent?.trim() === heading)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div
      key={page.slug}
      className="rise mx-auto flex max-w-5xl gap-10 px-8 py-8 max-md:px-5"
    >
      <div className="flex max-w-[68ch] min-w-0 flex-1 flex-col gap-6">
        <header className="flex flex-col gap-2">
          {topic ? (
            <Button
              variant="ghost"
              size="xs"
              onClick={() =>
                openTopic(topic.slug ?? `${book.slug}/${topic.name}`)
              }
              className="-ml-2 w-fit gap-2 text-muted-foreground"
            >
              <Icons.ArrowLeft className="size-3.5" />
              {topic.title}
            </Button>
          ) : null}
          <h1 className="type-h1">{page.title}</h1>
          {page.description ? (
            <p className="text-read text-muted-foreground">
              {page.description}
            </p>
          ) : null}
        </header>
        <div ref={body}>
          {page.body ? (
            <Body page={page} book={book} pages={pages} open={open} />
          ) : (
            <p className="text-ui text-muted-foreground">
              This page is still being written.
            </p>
          )}
        </div>
        {next ? (
          <Button
            variant="outline"
            onClick={() => open(next.slug)}
            className="mt-4 h-auto justify-between gap-4 rounded-xl bg-card px-4 py-3 text-left font-normal whitespace-normal shadow-card"
          >
            <span className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">
                {topic ? `Next in ${topic.title}` : "Next"}
              </span>
              <span className="text-ui font-medium text-foreground">
                {next.title}
              </span>
            </span>
            <Icons.ArrowRight className="size-4 shrink-0 text-muted-foreground" />
          </Button>
        ) : null}
      </div>
      {headings.length > 1 ? (
        <nav
          aria-label="On this page"
          className="sticky top-8 hidden w-48 shrink-0 flex-col gap-1 self-start @4xl:flex"
        >
          <p className="pb-1 text-xs text-muted-foreground">On this page</p>
          {headings.map((h) => (
            <Button
              key={h}
              variant="ghost"
              size="xs"
              onClick={() => jump(h)}
              className="h-7 justify-start px-2 font-normal text-muted-foreground"
            >
              <span className="truncate">{h}</span>
            </Button>
          ))}
        </nav>
      ) : null}
    </div>
  );
}

function Results({
  help,
  book,
  query,
  open,
  bare = false,
}: {
  help: Help;
  book: HelpBook;
  query: string;
  open: (slug: string) => void;
  /** Inside Home, under its own header. */ bare?: boolean;
}) {
  const words = query.trim().toLowerCase();
  const groups = useMemo(() => {
    const hit = (p: HelpPage) =>
      `${p.title}\n${p.description}\n${p.body}`.toLowerCase().includes(words);
    const out: { title: string; rows: HelpPage[] }[] = [];
    for (const b of [book, ...help.books.filter((x) => x.slug !== book.slug)]) {
      const { topics, start } = shapeOf(b);
      const startRows = start
        .map((p) => help.pages[p.slug])
        .filter((p): p is HelpPage => !!p && hit(p));
      if (startRows.length)
        out.push({
          title: b.slug === help.books[0]!.slug ? "Index" : b.title,
          rows: startRows,
        });
      for (const t of topics) {
        const rows = [
          ...(t.slug ? [t.slug] : []),
          ...pagesOf(t.children).map((p) => p.slug),
        ]
          .map((s) => help.pages[s])
          .filter((p): p is HelpPage => !!p && hit(p));
        if (rows.length)
          out.push({
            title: b.slug === book.slug ? t.title : `${b.title} · ${t.title}`,
            rows,
          });
      }
    }
    return out;
  }, [help, book, words]);
  return (
    <div
      className={cn(
        "mx-auto flex w-full max-w-2xl flex-col gap-6",
        !bare && "px-8 py-8 max-md:px-5",
      )}
    >
      <p className="text-ui text-muted-foreground" role="status">
        {groups.length
          ? `${groups.reduce((n, g) => n + g.rows.length, 0)} results for “${query.trim()}”`
          : `Nothing matches “${query.trim()}”.`}
      </p>
      {groups.map((g) => (
        <section key={g.title} className="flex flex-col gap-2">
          <h2 className="label-sm">{g.title}</h2>
          <ul className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-card">
            {g.rows.map((p, i) => {
              const heading = headingsOf(p.body).find((h) =>
                h.toLowerCase().includes(words),
              );
              return (
                <li
                  key={p.slug}
                  className={cn(i > 0 && "border-t border-border")}
                >
                  <Button
                    variant="ghost"
                    onClick={() => open(p.slug)}
                    className="h-auto w-full justify-between gap-4 rounded-none px-4 py-3 text-left font-normal whitespace-normal"
                  >
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="text-ui font-medium text-foreground">
                        {p.title}
                      </span>
                      <span className="text-ui text-muted-foreground">
                        {heading ? `In “${heading}”` : p.description}
                      </span>
                    </span>
                    <Icons.ChevronRight
                      className="size-4 shrink-0 text-faint"
                      aria-hidden
                    />
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
