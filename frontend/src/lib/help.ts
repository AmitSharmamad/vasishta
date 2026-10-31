// Help, as the desktop's Help app reads it: the docs' own source (docs/content/docs,
// the same MDX files the docs site builds from), read on the server and handed
// to the app whole, so the app draws every page in the app's own type and the
// user's appearance and can never drift from the site. `server-only`: it reads
// the disk. The order and the sections are the site's (each folder's
// meta.json); the few site components become what the app can draw: a Card is
// a link, a diagram is left to the site.
import "server-only";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

/** One page: where it is (its docs address without /docs/), its title, its line and its Markdown. */
export type HelpPage = { slug: string; title: string; description: string; body: string };

/** One entry down a book's sidebar: a section label, a page, or a folder of pages (opening on its own index). */
export type HelpNode =
  | { kind: "section"; title: string }
  | { kind: "page"; slug: string; title: string }
  | { kind: "folder"; slug: string | null; name: string; title: string; description: string; children: HelpNode[] };

/** One book: the user guide or the developer guide. */
export type HelpBook = { slug: string; title: string; description: string; nav: HelpNode[] };

export type Help = { books: HelpBook[]; pages: Record<string, HelpPage> };

/** Where the docs' source lives: beside the frontend in this repository, unless the deploy says otherwise. */
const ROOT = process.env.VASISHTA_DOCS_DIR ?? path.join(process.cwd(), "..", "docs", "content", "docs");

/** The books, by the names a system's Help gives them. */
const BOOK_TITLES: Record<string, string> = { user: "User guide", developer: "Developer guide" };

type Meta = { title?: string; description?: string; pages?: string[] };

async function exists(file: string): Promise<boolean> {
  return stat(file).then(
    () => true,
    () => false,
  );
}

async function meta(dir: string): Promise<Meta> {
  try {
    return JSON.parse(await readFile(path.join(dir, "meta.json"), "utf8")) as Meta;
  } catch {
    return {};
  }
}

/** `title: x` and `description: "y"` from a page's frontmatter, and the Markdown after it. */
function parse(source: string): { title: string; description: string; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  const fields: Record<string, string> = {};
  if (match) {
    for (const line of match[1]!.split(/\r?\n/)) {
      const at = line.indexOf(":");
      if (at < 0) continue;
      fields[line.slice(0, at).trim()] = line
        .slice(at + 1)
        .trim()
        .replace(/^["']|["']$/g, "");
    }
  }
  return { title: fields.title ?? "", description: fields.description ?? "", body: match ? source.slice(match[0].length) : source };
}

/** The site's components as Markdown the app draws: a Card is a link in a list; imports, comments and diagrams go. */
function drawable(body: string): string {
  return body
    .split(/\r?\n/)
    .map((line) => {
      const card = /^\s*<Card\s+([^>]*?)\/?>\s*$/.exec(line);
      if (card) {
        const title = /title="([^"]*)"/.exec(card[1]!)?.[1] ?? "";
        const href = /href="([^"]*)"/.exec(card[1]!)?.[1] ?? "";
        const note = /description="([^"]*)"/.exec(card[1]!)?.[1];
        return `- [${title}](${href})${note ? `: ${note}` : ""}`;
      }
      if (/^\s*(import|export)\s/.test(line)) return null;
      if (/^\s*<\/?[A-Z][\w.]*[^>]*>\s*$/.test(line)) return null;
      return line.replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
    })
    .filter((line): line is string => line !== null)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function readPage(file: string, slug: string, pages: Record<string, HelpPage>): Promise<HelpPage> {
  const { title, description, body } = parse(await readFile(file, "utf8"));
  const page = { slug, title: title || path.basename(slug), description, body: drawable(body) };
  pages[slug] = page;
  return page;
}

/** A folder's entries in the site's order: its meta.json's pages ("---Label---" a section,
 *  "..." the rest), or its files and folders by name, the index first. */
async function walk(dir: string, base: string, pages: Record<string, HelpPage>): Promise<HelpNode[]> {
  const listed = (await meta(dir)).pages;
  const names = (await readdir(dir, { withFileTypes: true }))
    .filter((d) => d.isDirectory() || d.name.endsWith(".mdx"))
    .map((d) => d.name.replace(/\.mdx$/, ""))
    .sort((a, b) => (a === "index" ? -1 : b === "index" ? 1 : a.localeCompare(b)));
  const order = listed ? listed.flatMap((n) => (n === "..." ? names.filter((x) => !listed.includes(x)) : [n])) : names;
  const nodes: HelpNode[] = [];
  for (const name of order) {
    const section = /^---(.*)---$/.exec(name);
    if (section) {
      nodes.push({ kind: "section", title: section[1]! });
      continue;
    }
    const sub = path.join(dir, name);
    if ((await stat(sub).catch(() => null))?.isDirectory()) {
      const slug = `${base}/${name}`;
      const own = await meta(sub);
      const index = (await exists(path.join(sub, "index.mdx"))) ? await readPage(path.join(sub, "index.mdx"), slug, pages) : null;
      const children = (await walk(sub, slug, pages)).filter((n) => !(n.kind === "page" && n.slug === slug));
      nodes.push({ kind: "folder", slug: index ? slug : null, name, title: own.title ?? index?.title ?? name, description: own.description ?? index?.description ?? "", children });
      continue;
    }
    const file = `${sub}.mdx`;
    if (!(await exists(file))) continue;
    const slug = name === "index" ? base : `${base}/${name}`;
    const page = await readPage(file, slug, pages);
    nodes.push({ kind: "page", slug, title: page.title });
  }
  return nodes;
}

/** Read once a minute at most: a window reads Help again on every page it opens. */
let kept: { at: number; help: Help | null } | null = null;
const KEEP_MS = 60_000;

/** Every book and page, or null when the docs' source isn't beside this app. */
export async function readHelp(): Promise<Help | null> {
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.help;
  const help = await read();
  kept = { at: Date.now(), help };
  return help;
}

async function read(): Promise<Help | null> {
  if (!(await exists(ROOT))) return null;
  const pages: Record<string, HelpPage> = {};
  const order = (await meta(ROOT)).pages ?? ["user", "developer"];
  const books: HelpBook[] = [];
  for (const name of order) {
    const dir = path.join(ROOT, name);
    if (!(await exists(dir))) continue;
    const own = await meta(dir);
    books.push({ slug: name, title: BOOK_TITLES[name] ?? own.title ?? name, description: own.description ?? "", nav: await walk(dir, name, pages) });
  }
  return { books, pages };
}
