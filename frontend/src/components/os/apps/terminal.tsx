"use client";

// Terminal: the agent's bash tool, typed by hand, drawn as a terminal is: one
// screen that scrolls, the output and then the prompt right under it, a block
// cursor where you type. Every line is one call of the bash tool (rest.ts
// `tool`), run as the agent runs it, and its answer is printed as it came
// back: what it printed, what it complained of, and how it exited. Up and Down
// walk the history, Ctrl L clears the screen, Ctrl C drops the line. A click
// anywhere on the screen puts the cursor back on the prompt. A right click
// copies the output (a selection keeps the browser's own menu), pastes into
// the line, selects the output or clears the screen; the line keeps the
// browser's menu.
import { useEffect, useRef, useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { Menu, copyItem, type MenuItem } from "@/components/app/menu";
import { tool } from "./rest";

type Line = { kind: "in" | "out" | "error" | "dim"; text: string };

/** The bash tool's answer: what the script printed, how it exited, and any file it left under $OUT. */
type Ran = { exit_code: number; stdout: string; stderr: string; cut: boolean; files?: { path: string; name?: string | null }[] };

/** The reason every typed line carries, as the agent's calls carry theirs. */
const REASON = "A command the user typed in the Terminal";

const WELCOME: Line[] = [
  { kind: "dim", text: "Each line runs as one call of the agent's bash tool." },
  { kind: "dim", text: "" },
];

/** A stream's text as lines, its trailing newline dropped. */
const linesOf = (text: string, kind: Line["kind"]): Line[] => (text ? text.replace(/\n$/, "").split("\n").map((t) => ({ kind, text: t })) : []);

export function TerminalApp() {
  const [who, setWho] = useState("you");
  const [lines, setLines] = useState<Line[]>(WELCOME);
  const [line, setLine] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [back, setBack] = useState(-1);
  const [busy, setBusy] = useState(0);
  const screen = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const prompt = `${who}@vasishta $`;
  const output = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/agent/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((me: { name?: string } | null) => {
        if (alive && me?.name) setWho(me.name);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const at = screen.current;
    if (at) at.scrollTop = at.scrollHeight;
  }, [lines, busy]);

  const say = (out: Line[]) => setLines((all) => [...all, ...out]);

  const run = (typed: string) => {
    say([{ kind: "in", text: `${prompt} ${typed}` }]);
    const script = typed.trim();
    if (!script) return;
    setHistory((h) => [script, ...h.filter((w) => w !== script)]);
    setBack(-1);
    setBusy((n) => n + 1);
    tool("bash", { reason: REASON, script })
      .then((called) => {
        if (!called.ok) return say([{ kind: "error", text: called.message }]);
        const ran = called.out as Ran;
        say([
          ...linesOf(ran.stdout, "out"),
          ...linesOf(ran.stderr, "error"),
          ...(ran.cut ? [{ kind: "dim" as const, text: "(output cut short)" }] : []),
          ...(ran.files ?? []).map((f) => ({ kind: "dim" as const, text: `wrote ${f.name ?? f.path} → ${f.path}` })),
          ...(ran.exit_code !== 0 ? [{ kind: "dim" as const, text: `exit ${ran.exit_code}` }] : []),
        ]);
      })
      .finally(() => setBusy((n) => n - 1));
  };

  const onKey = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      run(line);
      setLine("");
    } else if (event.ctrlKey && event.key.toLowerCase() === "l") {
      event.preventDefault();
      setLines([]);
    } else if (event.ctrlKey && event.key.toLowerCase() === "c") {
      event.preventDefault();
      say([{ kind: "in", text: `${prompt} ${line}^C` }]);
      setLine("");
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const at = Math.max(-1, Math.min(history.length - 1, back + (event.key === "ArrowUp" ? 1 : -1)));
      setBack(at);
      setLine(at < 0 ? "" : history[at]!);
    }
  };

  // Copy takes the whole output; a selection keeps the browser's own Copy.
  const copyAll = copyItem("Copy", lines.map((l) => l.text).join("\n"), "output") as Exclude<MenuItem, "rule">;
  const menu: MenuItem[] = [
    { ...copyAll, primary: true },
    {
      label: "Paste",
      onSelect: () =>
        void navigator.clipboard
          .readText()
          .then((text) => {
            setLine((now) => now + text.replaceAll("\n", " "));
            field.current?.focus();
          })
          .catch(() => {}),
    },
    {
      label: "Select all",
      onSelect: () => {
        if (output.current) window.getSelection()?.selectAllChildren(output.current);
      },
    },
    "rule",
    { label: "Clear", keys: "Ctrl L", onSelect: () => setLines([]) },
  ];

  return (
    <Menu items={menu} label="Terminal">
      <div
        ref={screen}
        role="log"
        aria-label="Terminal"
        onMouseUp={() => {
          if (!window.getSelection()?.toString()) field.current?.focus();
        }}
        className="h-full overflow-y-auto bg-inset px-4 py-3 font-mono text-ui leading-relaxed whitespace-pre-wrap select-text"
      >
        <div ref={output}>
          {lines.map((l, i) => (
            <div key={i} className={l.kind === "error" ? "text-danger" : l.kind === "dim" ? "text-faint" : l.kind === "out" ? "text-muted-foreground" : "text-foreground"}>
              {l.kind === "in" ? <Prompted text={l.text} prompt={prompt} /> : l.text || " "}
            </div>
          ))}
        </div>
        {busy ? <div className="text-faint">…</div> : null}
        <div className="relative flex">
          <span className="shrink-0 text-success">{prompt}</span>
          <span className="relative ml-[1ch] min-w-0 flex-1">
            {/* What is typed, drawn with a block cursor after it; the field under it takes the keys. */}
            <span aria-hidden className="pointer-events-none break-all text-foreground">
              {line}
              <span className="inline-block h-[1.15em] w-[1ch] translate-y-[0.2em] bg-foreground/80" />
            </span>
            <Textarea
              ref={field}
              aria-label="Command"
              autoFocus
              rows={1}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              value={line}
              onChange={(e) => setLine(e.target.value.replace(/\n/g, ""))}
              onKeyDown={onKey}
              className="absolute inset-0 min-h-0 resize-none overflow-hidden rounded-none border-0 bg-transparent p-0 font-mono text-transparent caret-transparent shadow-none focus-visible:ring-0 md:text-ui"
            />
          </span>
        </div>
      </div>
    </Menu>
  );
}

/** A typed line, its prompt in the prompt's colour. */
function Prompted({ text, prompt }: { text: string; prompt: string }) {
  if (!text.startsWith(prompt)) return <>{text}</>;
  return (
    <>
      <span className="text-success">{prompt}</span>
      {text.slice(prompt.length)}
    </>
  );
}
