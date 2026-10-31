"use client";

// Help, the desktop's own: not the docs site in a window but an app made for
// reading on the desktop, as a system's Help and Tips are. Its words are the
// docs' own (lib/help.ts reads their source), its shape is the app's:
//   Home     "How can we help?", one search, Start here (the first pages, in
//            order), the topics as tiles, and the Developer guide at the foot.
//   Topic    its glyph, its line, its articles as rows.
//   Article  one reading column, the topic it belongs to above the title, On
//            this page beside it when the window is wide, Next in the topic below.
//   Search   titles, lines, headings and text, grouped by topic, as you type.
// Where you are is the window's address (?guide, ?topic, ?page), so the title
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
  chat: Icons.Chat,
  services: Icons.Services,
  approvals: Icons.NeedsYou,
  events: Icons.Subscriptions,
  memories: Icons.Memory,
  files: Icons.Folder,
  introduction: Icons.Docs,
  presentation: Icons.Window,
  world: Icons.Upstream,
  kernel: Icons.Kernel,
  hardware: Icons.ContextWindow,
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
  const path = usePathname() ?? "/help";
  const search = useSearchParams();
  const [query, setQuery] = useState("");

  if (!help?.books.length) {
    return (
      <div className="grid h-full place-items-center p-6">
        <EmptyState
          icon={Icons.Help}
          title="Help isn’t here"
          description="The guides ship beside the app in docs/content. This build doesn’t have them."
        />
      </div>
    );
  }

  const go = (params: Record<string, string>) => {
    setQuery("");
    const next = new URLSearchParams(params).toString();
    router.push(next ? `${path}?${next}` : path);
  };
  const pageSlug = search?.get("page") ?? "";
  const page = help.pages[pageSlug];
  const bookOf = (slug: string) =>
    help.books.find((b) => slug === b.slug || slug.startsWith(`${b.slug}/`));
  const book =
    (page && bookOf(page.slug)) ??
    help.books.find((b) => b.slug === search?.get("guide")) ??
    bookOf(search?.get("topic") ?? "") ??
    help.books[0]!;
  const topic = search?.get("topic")
    ? shapeOf(book).topics.find(
        (t) =>
          t.slug === search.get("topic") ||
          `${book.slug}/${t.name}` === search.get("topic"),
      )
    : undefined;
  const home = !page && !topic;

  return (
    <div className="flex h-full min-h-0 flex-col @container">
      {home ? null : (
        <Bar
          book={book}
          query={query}
          onQuery={setQuery}
          onHome={() =>
            go(book.slug === help.books[0]!.slug ? {} : { guide: book.slug })
          }
        />
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* Home keeps its own search in place, the results under it; elsewhere they take the page. */}
        {!home && query.trim() ? (
          <Results
            help={help}
            book={book}
            query={query}
            open={(slug) => go({ page: slug })}
          />
        ) : page ? (
          <Article
            book={book}
            page={page}
            open={(slug) => go({ page: slug })}
            openTopic={(t) => go({ topic: t })}
            pages={help.pages}
          />
        ) : topic ? (
          <Topic
            topic={topic}
            pages={help.pages}
            open={(slug) => go({ page: slug })}
          />
        ) : (
          <Home
            help={help}
            book={book}
            query={query}
            onQuery={setQuery}
            open={(slug) => go({ page: slug })}
            openTopic={(t) => go({ topic: t })}
            openGuide={(g) => go(g === help.books[0]!.slug ? {} : { guide: g })}
          />
        )}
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
        aria-label="Search help"
        placeholder={large ? "Search for a task or a word" : "Search help"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn("[&::-webkit-search-cancel-button]:appearance-none", large ? "h-12 rounded-full pl-12 text-read" : "h-8 pl-8")}
      />
    </span>
  );
}

/** Off Home: a way back to it, named for the guide, and the search. */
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

function Home({
  help,
  book,
  query,
  onQuery,
  open,
  openTopic,
  openGuide,
}: {
  help: Help;
  book: HelpBook;
  query: string;
  onQuery: (q: string) => void;
  open: (slug: string) => void;
  openTopic: (topic: string) => void;
  openGuide: (guide: string) => void;
}) {
  const { topics, start } = shapeOf(book);
  const other = help.books.find((b) => b.slug !== book.slug);
  return (
    <div className="rise mx-auto flex max-w-4xl flex-col gap-10 px-8 py-10 max-md:px-5">
      <header className="flex flex-col items-center gap-4 text-center">
        <span className="grid size-12 place-items-center rounded-2xl bg-secondary text-foreground">
          <Icons.Help className="size-6" />
        </span>
        <h1 className="text-2xl text-foreground">
          {book.slug === help.books[0]!.slug ? "How can we help?" : book.title}
        </h1>
        {book.description ? (
          <p className="max-w-lg text-read text-muted-foreground">
            {book.description}
          </p>
        ) : null}
        <Search value={query} onChange={onQuery} large />
      </header>

      {query.trim() ? (
        <Results help={help} book={book} query={query} open={open} bare />
      ) : null}

      {query.trim() ? null : start.length ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-xs text-muted-foreground">Start here</h2>
          <div className="grid gap-3 @2xl:grid-cols-3">
            {start.map((p, i) => (
              <Button
                key={p.slug}
                variant="outline"
                onClick={() => open(p.slug)}
                className="h-auto flex-col items-start gap-1.5 rounded-xl bg-card px-4 py-4 text-left font-normal whitespace-normal shadow-card"
              >
                <span className="text-xs text-muted-foreground">
                  Step {i + 1}
                </span>
                <span className="text-ui font-medium text-foreground">
                  {p.title}
                </span>
                <span className="line-clamp-2 text-ui text-muted-foreground">
                  {help.pages[p.slug]?.description}
                </span>
              </Button>
            ))}
          </div>
        </section>
      ) : null}

      {query.trim() ? null : (
        <section className="flex flex-col gap-3">
          <h2 className="text-xs text-muted-foreground">
            {start.length ? "Topics" : "Chapters"}
          </h2>
          <div className="grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-3">
            {topics.map((t) => {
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
                    <span className="text-ui font-medium text-foreground">
                      {t.title}
                    </span>
                    <span className="line-clamp-2 text-ui text-muted-foreground">
                      {t.description || inside.map((p) => p.title).join(" · ")}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {inside.length}{" "}
                      {inside.length === 1 ? "article" : "articles"}
                    </span>
                  </span>
                </Button>
              );
            })}
          </div>
        </section>
      )}

      {other && !query.trim() ? (
        <footer className="flex flex-wrap items-center justify-center gap-1 pt-2 text-ui text-muted-foreground">
          {book.slug === help.books[0]!.slug
            ? "Building on Vasishta?"
            : "Using Vasishta?"}
          <Button
            variant="link"
            size="sm"
            onClick={() => openGuide(other.slug)}
            className="h-auto gap-1 px-1 text-foreground"
          >
            Read the {other.title}
            <Icons.ArrowRight className="size-3.5" />
          </Button>
        </footer>
      ) : null}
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
          <h1 className="text-2xl text-foreground">{topic.title}</h1>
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
              <span className="flex min-w-0 flex-col gap-0.5">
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
              className="-ml-2 w-fit gap-1.5 text-muted-foreground"
            >
              <Icons.ArrowLeft className="size-3.5" />
              {topic.title}
            </Button>
          ) : null}
          <h1 className="text-2xl text-foreground">{page.title}</h1>
          {page.description ? (
            <p className="text-read text-muted-foreground">
              {page.description}
            </p>
          ) : null}
        </header>
        {/* A link to another page of the guides opens it here; anything else leaves as a link does. */}
        <div
          ref={body}
          onClickCapture={(event) => {
            const href =
              (event.target as HTMLElement)
                .closest("a")
                ?.getAttribute("href") ?? "";
            if (!href.startsWith("/docs/")) return;
            const to = href
              .slice("/docs/".length)
              .replace(/[#?].*$/, "")
              .replace(/\/$/, "");
            if (!pages[to]) return;
            event.preventDefault();
            open(to);
          }}
        >
          {page.body ? (
            <Prose source={page.body} size="reading" />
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
            <span className="flex flex-col gap-0.5">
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
          title: b.slug === help.books[0]!.slug ? "Start here" : b.title,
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
          <h2 className="text-xs text-muted-foreground">{g.title}</h2>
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
                    <span className="flex min-w-0 flex-col gap-0.5">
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
