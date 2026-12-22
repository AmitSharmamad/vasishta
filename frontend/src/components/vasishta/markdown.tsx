"use client";

// Markdown, set in the app's own scale. Block elements are mapped so the
// leaf's type applies; `pre code` is reset by descendant utility on the
// wrapper, because react-markdown gives inline and fenced code the same
// component. Tables compose the Table primitive so a rendered table matches
// every other table in the app. Headings top out at 17px so they never
// outrank a page title; `size="reading"` (a contract page) sets the body a
// step larger than the chat transcript. Inside a chat, a link to a kept file
// resolves to the agent's file route.
import type { Element, Root, RootContent } from "hast";
import { memo, useCallback } from "react";
import Markdown, { defaultUrlTransform, type Components } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { pointersIn } from "@/lib/chat-stream";
import { cn } from "@/lib/utils";
import { LinkChip } from "@/components/chat/link-chip";
import { InlinePointer } from "@/components/chat/pointers";

/** Elements whose text is never a pointer to draw: code as written, a link's own words. */
const VERBATIM = ["code", "pre", "a"];

/** Every `kind#hash` in a text node becomes its own span, marked for the renderer below. */
function marked(node: Root | Element): void {
  const next: RootContent[] = [];
  for (const child of node.children) {
    if (child.type === "element") {
      if (!VERBATIM.includes(child.tagName)) marked(child);
      next.push(child);
    } else if (child.type !== "text") {
      next.push(child);
    } else {
      for (const part of pointersIn(child.value)) {
        if (typeof part === "string") next.push({ type: "text", value: part });
        else {
          const text: RootContent = { type: "text", value: part.pointer };
          next.push({ type: "element", tagName: "span", properties: { dataPointer: part.pointer }, children: [text] });
        }
      }
    }
  }
  node.children = next;
}

function rehypePointers() {
  return marked;
}

// The agent links a file by the path the sandbox opens it at, /files/<name>
// (some models still prefix `sandbox:` or `file://`); that becomes the file
// route, which gates containment itself. Anything else is left alone.
function keptHref(url: string): string | null {
  const path = url.replace(/^(sandbox|file):(\/\/)?/, "");
  if (!/^\/files\/[^/]+$/.test(path)) return null;
  return `/api/agent/files/${encodeURIComponent(path.slice("/files/".length))}`;
}

/** Every single newline outside fenced code becomes a hard break, the way a
 *  chat message is typed: one Enter is one new line, as the author saw it. */
function hardBreaks(source: string): string {
  let fenced = false;
  return source
    .split("\n")
    .map((line, i, lines) => {
      if (/^\s*(```|~~~)/.test(line)) {
        fenced = !fenced;
        return line;
      }
      const next = lines[i + 1];
      const breakable = !fenced && line.trim() !== "" && next !== undefined && next.trim() !== "";
      return breakable && !/^\s*(```|~~~)/.test(next) ? `${line}  ` : line;
    })
    .join("\n");
}

// Made once, here: built inline, every render would hand React a new type for
// each element, and a streaming answer would remount (and replay its rise)
// every block on every token.
function Link({ href, children }: { href?: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      {...((href?.startsWith("/api/agent/files/") || /^https?:/.test(href ?? "")) && { target: "_blank", rel: "noreferrer" })}
      className="text-foreground underline decoration-border underline-offset-2 hover:decoration-foreground"
    >
      {children}
    </a>
  );
}

const REMARK = [remarkGfm];
const REHYPE = [rehypeHighlight, rehypePointers];

const BASE: Components = {
  h1: ({ children }) => (
    <h1 className="type-h2 mt-6 mb-2 first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="type-h3 mt-6 mb-2 first:mt-0">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="type-h4 mt-4 mb-2 first:mt-0">
      {children}
    </h3>
  ),
  p: ({ children }) => <p className="my-3 text-foreground">{children}</p>,
  span: ({ node, children, ...rest }) => {
    void node;
    const pointer = (rest as Record<string, unknown>)["data-pointer"];
    return typeof pointer === "string" ? <InlinePointer pointer={pointer} /> : <span {...rest}>{children}</span>;
  },
  a: ({ children, href }) => <Link href={href}>{children}</Link>,
  ul: ({ children }) => (
    <ul className="my-2 list-disc space-y-1 pl-5 text-foreground marker:text-muted-foreground">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="my-2 list-decimal space-y-1 pl-5 text-foreground marker:text-muted-foreground">
      {children}
    </ol>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-3 border-l-2 border-border pl-3 text-muted-foreground">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-5 border-border" />,
  code: ({ children }) => (
    <code className="rounded-sm bg-secondary px-1 py-1 font-mono text-ui text-foreground">
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className="my-3 overflow-x-auto rounded-lg border border-border bg-secondary p-3 font-mono text-ui leading-5">
      {children}
    </pre>
  ),
  table: ({ children }) => <Table className="my-3">{children}</Table>,
  thead: ({ children }) => <TableHeader>{children}</TableHeader>,
  tbody: ({ children }) => <TableBody>{children}</TableBody>,
  tr: ({ children }) => <TableRow>{children}</TableRow>,
  th: ({ children }) => <TableHead>{children}</TableHead>,
  td: ({ children }) => (
    <TableCell className="align-top whitespace-normal">{children}</TableCell>
  ),
};

/** The same, a bare link (its text is its address) drawn as a chip. */
const CHIPPED: Components = {
  ...BASE,
  a: ({ children, href }) =>
    href && /^https?:\/\//.test(href) && children === href ? <LinkChip href={href} /> : <Link href={href}>{children}</Link>,
};

function ProseView({
  source,
  size = "chat",
  live = false,
  sessionId,
  breaks = false,
  chips = false,
}: {
  source: string;
  /** `chat` (default) reads at 13px; `reading` at 16px with a taller line;
   *  `answer` is reading size in the prose face (--font-prose) — the agent's
   *  answers — with code and
   *  ids kept in mono. */
  size?: "reading" | "chat" | "answer";
  /** While the text is still arriving, a block cursor trails its end inline. */
  live?: boolean;
  /** The chat session whose staged files the text may link. */
  sessionId?: string;
  /** Keep every typed line break (a person's message), not markdown's
   *  soft-wrap joining of single newlines. */
  breaks?: boolean;
  /** A bare link (its text is its address) as a chip, the way the composer
   *  showed it while it was typed. */
  chips?: boolean;
}) {
  const body =
    size === "answer"
      ? "font-prose text-prose [&_code]:font-mono [&_pre]:font-mono [&_table]:font-mono"
      : size === "reading"
        ? "text-read leading-7"
        : "text-sm leading-6";
  const urlTransform = useCallback(
    (url: string) => (sessionId && keptHref(url)) || defaultUrlTransform(url),
    [sessionId],
  );
  return (
    <div
      className={cn(
        body,
        live && "prose-streaming",
        // break-words (overflow-wrap is inherited) so a long url / id / inline
        // code in the prose breaks instead of pushing the column wide on a
        // phone; a fenced `pre` keeps white-space:pre and scrolls itself.
        "break-words text-foreground [&_pre_code]:rounded-none [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-ui [&_pre_code]:text-foreground",
      )}
    >
      <Markdown
        remarkPlugins={REMARK}
        rehypePlugins={REHYPE}
        urlTransform={urlTransform}
        components={chips ? CHIPPED : BASE}
      >
        {breaks ? hardBreaks(source) : source}
      </Markdown>
    </div>
  );
}

/** Memoized: its props are plain values, so a settled message is not parsed
 *  again each time a streaming one grows a token. */
export const Prose = memo(ProseView);
