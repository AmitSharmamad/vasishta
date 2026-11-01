"use client";

// A file drawn as the answer's own content, where the agent put it: an image as
// itself, a spreadsheet as its first rows in the answer's table, a text as a
// short peek that opens in place. No frame and no toolbar — the file reads as
// part of what the agent said; render/files.tsx lays the one open icon over it
// and its name under it. The full viewers (pdf-view, sheet-view, text-view)
// stay the stage's and the app windows'.
import { useEffect, useState } from "react";
import { Prose } from "@/components/vasishta/markdown";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { Failed, Loading } from "./viewer-status";

/** Rows a spreadsheet shows inline, under its header row. */
const SHEET_ROWS = 8;
/** Text read for a peek: enough to fill it and its Show more. */
const PEEK_CAP = 200_000;

/** The file's bytes as text or a buffer, once per url; null while they come, false when they could not. */
function useFetched<T>(url: string, read: (res: Response) => Promise<T>): T | null | false {
  const [got, setGot] = useState<T | null | false>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return read(res);
      })
      .then((body) => !cancelled && setGot(body))
      .catch(() => !cancelled && setGot(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one read per url
  }, [url]);
  return got;
}

export function InlineImage({ url, alt, onOpen }: { url: string; alt: string; onOpen: () => void }) {
  return (
    <Button type="button" variant="ghost" onClick={onOpen} aria-label={`Open ${alt}`} className="block h-auto max-w-full overflow-hidden rounded-lg p-0 hover:bg-transparent">
      {/* eslint-disable-next-line @next/next/no-img-element -- a kept file through the files proxy, not a build asset */}
      <img src={url} alt={alt} className="block max-h-96 max-w-full" />
    </Button>
  );
}

export function InlineSheet({ url }: { url: string }) {
  const rows = useFetched(url, async (res) => {
    const XLSX = await import("xlsx");
    const book = XLSX.read(await res.arrayBuffer());
    const sheet = book.Sheets[book.SheetNames[0]!];
    return sheet ? XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false, blankrows: false }) : [];
  });
  if (rows === false) return <Failed label="Could not read this sheet — open it instead." />;
  if (rows === null) return <Loading label="Loading sheet…" />;
  const [head = [], ...body] = rows;
  const more = body.length - SHEET_ROWS;
  return (
    <div className="flex flex-col gap-1">
      <Table>
        <TableHeader>
          <TableRow>
            {head.map((cell, i) => (
              <TableHead key={i} className="label-sm">
                {cell}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {body.slice(0, SHEET_ROWS).map((row, r) => (
            <TableRow key={r}>
              {head.map((_, i) => (
                <TableCell key={i} className="tabular-nums">
                  {row[i] ?? ""}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {more > 0 ? <p className="text-xs text-faint">{more === 1 ? "1 more row" : `${more} more rows`}</p> : null}
    </div>
  );
}

export function InlineText({ url, name }: { url: string; name: string }) {
  const text = useFetched(url, (res) => res.text());
  const [all, setAll] = useState(false);
  if (text === false) return <Failed label="Could not load this file — open it instead." />;
  if (text === null) return <Loading label="Loading text…" />;
  const markdown = name.toLowerCase().endsWith(".md") || name.toLowerCase().endsWith(".markdown");
  const body = text.slice(0, PEEK_CAP);
  return (
    <div className="flex flex-col gap-1">
      <div className={cn("relative pr-10 pl-3.5 shadow-[inset_2px_0_0_0_var(--border)]", !all && "max-h-32 overflow-hidden")}>
        {markdown ? (
          <Prose source={body} size="answer" />
        ) : (
          <pre className="font-mono text-xs leading-5 whitespace-pre-wrap text-muted-foreground">{body}</pre>
        )}
        {all ? null : <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-linear-to-b from-transparent to-background" />}
      </div>
      <Button type="button" variant="link" size="sm" onClick={() => setAll((on) => !on)} aria-expanded={all} className="h-auto self-start p-0 text-xs text-muted-foreground hover:text-foreground">
        {all ? "Show less" : "Show more"}
      </Button>
    </div>
  );
}
