"use client";

// Terminal: a shell in the sandbox, as `docker exec -it` gives one. The window
// opens a WebSocket to the agent's server (/terminal), which keeps one `sh` on a
// terminal for as long as the window is open: keys go in as bytes, what the
// shell prints comes back as bytes and is drawn by xterm.js, and the window's
// size in characters follows the window. Closing the window ends the shell;
// the shell ending says so on the screen. A right click copies the selection
// (or all the output), pastes, selects all or clears the screen. Under Arch it
// first prints the fetch block (arch.tsx), as a riced shell greets you.
import { useEffect, useRef } from "react";
import type { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { Menu, copyItem, type MenuItem } from "@/components/app/menu";
import { usePrefs } from "@/lib/prefs";
import { fetchBlock, readFacts } from "../arch";

type Item = Extract<MenuItem, { onSelect: () => void }>;

/** A colour token of the page, as xterm takes it. */
const token = (at: Element, name: string) => getComputedStyle(at).getPropertyValue(name).trim();

/** Every line the terminal holds, its trailing blanks dropped. */
function everything(term: Terminal): string {
  const buffer = term.buffer.active;
  const lines: string[] = [];
  for (let i = 0; i < buffer.length; i++) lines.push(buffer.getLine(i)?.translateToString(true) ?? "");
  return lines.join("\n").trimEnd();
}

export function TerminalApp() {
  const screen = useRef<HTMLDivElement>(null);
  const term = useRef<Terminal | null>(null);
  const { theme } = usePrefs();
  const arch = theme.palette !== "jarvis" && theme.look === "arch";

  useEffect(() => {
    const at = screen.current;
    if (!at) return;
    let gone = false;
    let close = () => {};
    // xterm reaches for the window as it loads, so it loads here, in the browser.
    void Promise.all([import("@xterm/xterm"), import("@xterm/addon-fit"), arch ? readFacts() : null]).then(([{ Terminal }, { FitAddon }, facts]) => {
      if (gone) return;
      const style = getComputedStyle(at);
      const shown = new Terminal({
        cursorBlink: true,
        fontFamily: token(at, "--font-mono"),
        fontSize: parseFloat(style.fontSize),
        theme: {
          background: token(at, "--inset"),
          foreground: token(at, "--foreground"),
          cursor: token(at, "--foreground"),
          selectionBackground: token(at, "--input"),
        },
      });
      const fit = new FitAddon();
      shown.loadAddon(fit);
      shown.open(at);
      fit.fit();
      term.current = shown;
      if (facts) shown.write(fetchBlock(facts, shown.cols));

      const scheme = location.protocol === "https:" ? "wss" : "ws";
      const socket = new WebSocket(`${scheme}://${location.host}/api/agent/terminal?rows=${shown.rows}&cols=${shown.cols}`);
      socket.binaryType = "arraybuffer";
      const bytes = new TextEncoder();
      socket.onmessage = (event) => shown.write(new Uint8Array(event.data as ArrayBuffer));
      socket.onclose = () => shown.write("\r\n\x1b[2m[the shell ended; reload the window for a new one]\x1b[0m\r\n");
      const typed = shown.onData((keys) => socket.readyState === WebSocket.OPEN && socket.send(bytes.encode(keys)));
      const binary = shown.onBinary((keys) => socket.readyState === WebSocket.OPEN && socket.send(Uint8Array.from(keys, (c) => c.charCodeAt(0))));
      const sized = shown.onResize(({ rows, cols }) => socket.readyState === WebSocket.OPEN && socket.send(JSON.stringify({ rows, cols })));
      const follow = new ResizeObserver(() => fit.fit());
      follow.observe(at);
      shown.focus();

      close = () => {
        follow.disconnect();
        typed.dispose();
        binary.dispose();
        sized.dispose();
        socket.onclose = null;
        socket.close();
        shown.dispose();
        term.current = null;
      };
    });
    return () => {
      gone = true;
      close();
    };
  }, [arch]);

  const menu: MenuItem[] = [
    {
      label: "Copy",
      primary: true,
      onSelect: () => {
        const shown = term.current;
        if (shown) (copyItem("Copy", shown.getSelection() || everything(shown), "output") as Item).onSelect();
      },
    },
    {
      label: "Paste",
      onSelect: () =>
        void navigator.clipboard
          .readText()
          .then((text) => {
            term.current?.paste(text);
            term.current?.focus();
          })
          .catch(() => {}),
    },
    { label: "Select all", onSelect: () => term.current?.selectAll() },
    "rule",
    { label: "Clear", onSelect: () => term.current?.clear() },
  ];

  return (
    <Menu items={menu} label="Terminal">
      <div className="h-full bg-inset px-4 py-3 text-ui">
        <div ref={screen} role="log" aria-label="Terminal" className="h-full" />
      </div>
    </Menu>
  );
}
