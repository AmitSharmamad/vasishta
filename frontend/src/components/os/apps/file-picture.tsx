"use client";

// A file as a picture of what is in it: a photo itself, a video's first frame, a document's,
// a deck's or a sheet's first page, a text's first lines. A file with none of these, or one
// that cannot be read, shows its icon. Nothing is read until the picture comes into view.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Attachment } from "@/lib/chat-stream";
import { fileUrl } from "@/lib/files";
import { drawFirstPage, smallFile, type PageView } from "@/lib/first-page";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";

/** How much of a text a picture holds. */
const LINES = 16;

/** The picture's place in its box, from the top down, over the icon. */
const OVER = "absolute inset-x-0 top-0";

export function FilePicture({
  file,
  view,
  icon,
  badge,
  className,
}: {
  file: Attachment;
  view: string | null;
  /** What shows until the picture is ready, and when there is none. */
  icon: ReactNode;
  /** The small mark of its app, in the corner of a page or a text. */
  badge?: ReactNode;
  className?: string;
}) {
  return (
    <span aria-hidden className={cn("relative grid aspect-[4/3] w-full shrink-0 place-items-center overflow-hidden rounded-lg bg-inset ring-1 ring-border", className)}>
      {icon}
      <Inside file={file} view={view} badge={badge} />
    </span>
  );
}

function Inside({ file, view, badge }: { file: Attachment; view: string | null; badge: ReactNode }) {
  const url = fileUrl(file);
  if (view === "Image") return <Photo url={url} />;
  if (view === "Video") return <Frame url={url} />;
  if (view === "TextFile" || isCsv(file.name)) return <FirstLines url={url} badge={badge} />;
  if (view === "Docx" || view === "Pptx" || view === "Spreadsheet") return <FirstPage url={url} view={view} badge={badge} />;
  return null;
}

/** A sheet kept as plain text, which reads as text. */
const isCsv = (name: string) => /\.(csv|tsv|tab)$/i.test(name);

function Photo({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  // eslint-disable-next-line @next/next/no-img-element -- a kept file through the files proxy, not a build asset
  return <img src={url} alt="" loading="lazy" onError={() => setFailed(true)} className="absolute inset-0 size-full object-cover" />;
}

function Frame({ url }: { url: string }) {
  return (
    <>
      <video src={`${url}#t=0.5`} preload="metadata" muted playsInline className="absolute inset-0 size-full object-cover" />
      <span className="absolute grid size-8 place-items-center rounded-full bg-background/80 text-foreground [&_svg]:size-3.5">
        <Icons.Play />
      </span>
    </>
  );
}

function FirstPage({ url, view, badge }: { url: string; view: PageView; badge: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const seen = useSeen(canvas);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    if (!seen) return;
    const control = new AbortController();
    drawFirstPage(view, url, canvas.current!, control.signal).then(
      () => setDrawn(true),
      () => {},
    );
    return () => control.abort();
  }, [seen, url, view]);
  return (
    <>
      <canvas ref={canvas} className={cn(OVER, "h-auto! w-full! bg-white", !drawn && "opacity-0")} />
      {drawn ? badge : null}
    </>
  );
}

function FirstLines({ url, badge }: { url: string; badge: ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  const seen = useSeen(box);
  const [lines, setLines] = useState("");
  useEffect(() => {
    if (!seen) return;
    const control = new AbortController();
    smallFile(url, control.signal)
      .then((res) => res.text())
      .then(
        (text) => setLines(text.split("\n", LINES).join("\n")),
        () => {},
      );
    return () => control.abort();
  }, [seen, url]);
  return (
    <>
      <span ref={box} className={cn(OVER, "h-full p-2 text-left font-mono text-[0.375rem] leading-[1.6] whitespace-pre text-muted-foreground", lines && "bg-background")}>
        {lines}
      </span>
      {lines ? badge : null}
    </>
  );
}

/** True from the first time the element is on screen. */
function useSeen(at: RefObject<Element | null>): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setSeen(true);
      watch.disconnect();
    });
    watch.observe(at.current!);
    return () => watch.disconnect();
  }, [at]);
  return seen;
}
