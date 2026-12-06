"use client";

// Notepad: the notes the agent wrote, read-only, as a notes app lays them out.
// A note is a markdown or plain-text file the sandbox keeps (GET /files); the
// agent writes them, nobody edits them here. Down the left the notes, newest
// first, each titled by its first line and with the next words under it (read
// once the window opens: the sandbox names a file by its content, so the text
// is the only title there is), with a filter. On the right the chosen note,
// drawn by the text view a file opens in (markdown formatted, its source a tab
// away), with Download.
import { useEffect, useState } from "react";
import type { FileRow } from "@/lib/agent";
import { fileUrl } from "@/lib/files";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Menu, copyItem } from "@/components/app/menu";
import { TextView } from "@/components/os/apps/text-editor/text-view";

/** How many notes are read for their titles; older ones list by file name. */
const READ_CAP = 120;

const isNote = (f: FileRow) => /\.(md|markdown|txt)$/i.test(f.path) || f.content_type.includes("markdown");
const fileOf = (f: FileRow) => f.path.slice(f.path.lastIndexOf("/") + 1);
const urlOf = (f: FileRow) => fileUrl({ staged_file: f.path, name: fileOf(f), content_type: f.content_type, bytes: f.bytes });

const titleOf = (text: string) => text.split("\n").find((l) => l.trim())?.replace(/^#+\s*/, "").trim() ?? "";
const snippetOf = (text: string) =>
  text
    .split("\n")
    .filter((l) => l.trim())
    .slice(1)
    .join(" ")
    .replace(/[#*_`>[\]]/g, "")
    .trim();

export function NotepadApp({ files }: { files: FileRow[] }) {
  const notes = files.filter(isNote);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(notes[0]?.path ?? null);
  const [q, setQ] = useState("");
  const paths = notes.map((n) => n.path).join("\n");

  useEffect(() => {
    let alive = true;
    const toRead = files.filter(isNote).slice(0, READ_CAP);
    void Promise.all(
      toRead.map((f) =>
        fetch(urlOf(f))
          .then((res) => (res.ok ? res.text() : ""))
          .then((text) => [f.path, text] as const)
          .catch(() => [f.path, ""] as const),
      ),
    ).then((read) => alive && setTexts(Object.fromEntries(read)));
    return () => {
      alive = false;
    };
    // The notes change only when the window reads the sandbox again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paths]);

  const words = q.trim().toLowerCase();
  const listed = notes.filter((n) => !words || (texts[n.path] ?? fileOf(n)).toLowerCase().includes(words));
  const note = notes.find((n) => n.path === open) ?? null;

  if (!notes.length) {
    return (
      <div className="grid h-full place-items-center p-6">
        <div className="flex max-w-sm flex-col items-center gap-3 text-center">
          <span className="grid size-12 place-items-center rounded-xl bg-secondary text-muted-foreground [&_svg]:size-6">
            <Icons.Notepad />
          </span>
          <p className="text-read font-medium">No notes yet</p>
          <p className="text-ui text-muted-foreground">The agent writes notes here. Ask it in a chat, for example “make a note of what we decided”.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0">
      <aside aria-label="Notes" className="flex w-64 shrink-0 flex-col bg-card shadow-[1px_0_0_0_var(--border)] max-md:w-52">
        <div className="p-3 pb-2">
          <span className="relative block">
            <Icons.Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
            <Input aria-label="Filter notes" placeholder="Filter" value={q} onChange={(e) => setQ(e.target.value)} className="h-8 pl-8" />
          </span>
        </div>
        <ul className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pb-2">
          {listed.map((n) => {
            const text = texts[n.path];
            const title = (text && titleOf(text)) || fileOf(n);
            return (
              <li key={n.path}>
                <Menu
                  label={title}
                  items={[
                    { label: "Open", primary: true, onSelect: () => setOpen(n.path) },
                    ...(text ? [copyItem("Copy text", text)] : []),
                    copyItem("Copy path", n.path),
                  ]}
                >
                  <Button
                    variant="ghost"
                    aria-current={n.path === open ? "true" : undefined}
                    onClick={() => setOpen(n.path)}
                    className={cn("h-auto w-full flex-col items-stretch gap-1 px-3 py-2 text-left font-normal", n.path === open && "bg-wash")}
                  >
                    <span className="truncate text-ui font-medium">{title}</span>
                    <span className="truncate text-xs text-muted-foreground">{text === undefined ? "…" : snippetOf(text) || "No more text"}</span>
                  </Button>
                </Menu>
              </li>
            );
          })}
          {!listed.length ? <li className="px-3 py-2 text-ui text-muted-foreground">No note matches.</li> : null}
        </ul>
      </aside>
      <section aria-label="Note" className="flex min-w-0 flex-1 flex-col">
        {note ? (
          <>
            <div className="flex h-12 shrink-0 items-center gap-2 px-4 shadow-[inset_0_-1px_0_0_var(--border)]">
              <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">Written by the agent. Read only.</p>
              <Button variant="ghost" size="sm" asChild className="text-muted-foreground">
                <a href={urlOf(note)} download={fileOf(note)}>
                  <Icons.Download />
                  Download
                </a>
              </Button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col">
              <TextView key={note.path} url={urlOf(note)} file={{ staged_file: note.path, name: fileOf(note), content_type: note.content_type, bytes: note.bytes }} />
            </div>
          </>
        ) : (
          <p className="grid flex-1 place-items-center text-ui text-muted-foreground">Choose a note.</p>
        )}
      </section>
    </div>
  );
}
