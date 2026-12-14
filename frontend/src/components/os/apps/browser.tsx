"use client";

// Browser: web pages in a desktop window, with tabs. In the desktop app each tab
// is Electron's <webview>, the Chromium it ships, so a site draws, signs in and
// plays as in any browser; around it the window is ours: the tabs, back,
// forward, reload and the address. A plain browser has no <webview> and most
// sites refuse a frame, so there the address opens in a tab of that browser.
// A page the agent wrote opens in a tab of its own, in a sandboxed frame with no
// sign-in (gallery/html-view.tsx), in both.
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Working } from "@/components/motion";
import { HtmlView } from "./gallery/html-view";
import { fileUrl } from "@/lib/files";

/** Where words that are not an address are looked up. */
const SEARCH = "https://duckduckgo.com/?q=";

/** What of Electron's <webview> the window uses. */
type Webview = HTMLElement & {
  src: string;
  canGoBack(): boolean;
  canGoForward(): boolean;
  goBack(): void;
  goForward(): void;
  reload(): void;
  stop(): void;
  getURL(): string;
};

/** A tab: a web address, or a page the agent wrote, fetched from `file`. */
type Tab = { id: number; url: string; title: string; loading: boolean; back: boolean; forward: boolean; file: string | null };

/** The address a typed line means: a URL as it is, a bare host with https, anything else a search. */
function addressOf(line: string): string {
  const text = line.trim();
  if (/^(https?|file):\/\//i.test(text) || text.startsWith("about:")) return text;
  if (!text.includes(" ") && (text.includes(".") || text.startsWith("localhost"))) return `https://${text}`;
  return SEARCH + encodeURIComponent(text);
}

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/** Only Electron defines <webview>; on the server nobody knows yet. */
const hasWebview = () => customElements.get("webview") !== undefined;
const still = () => () => {};

const blank = (id: number): Tab => ({ id, url: "", title: "New tab", loading: false, back: false, forward: false, file: null });

type Page = { path: string; name: string };

const pageTab = (id: number, page: Page): Tab => ({
  ...blank(id),
  url: page.name,
  title: page.name,
  file: fileUrl({ staged_file: page.path, name: page.name, content_type: "", bytes: 0 }),
});

export function BrowserApp({ file }: { file: Page | null }) {
  const [tabs, setTabs] = useState<Tab[]>(() => [file ? pageTab(1, file) : blank(1)]);
  const [active, setActive] = useState(1);
  const made = useRef(1);
  // The page last handed to the window: another one opens in a new tab beside the rest.
  const shown = useRef(file?.path ?? null);
  // What is being typed in the address, for one tab; otherwise the address shows the tab's page.
  const [typing, setTyping] = useState<{ id: number; text: string } | null>(null);
  const inside = useSyncExternalStore(still, hasWebview, () => null);
  // While the pointer is held outside a page (a window dragged or resized), the pages let it pass over them.
  const [held, setHeld] = useState(false);
  const views = useRef(new Map<number, Webview>());
  const address = useRef<HTMLInputElement>(null);

  const tab = tabs.find((t) => t.id === active) ?? tabs[0]!;
  const typed = typing?.id === tab.id ? typing.text : tab.url;
  const viewOf = () => views.current.get(tab.id);

  useEffect(() => {
    const down = () => setHeld(true);
    const up = () => setHeld(false);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
    };
  }, []);

  useEffect(() => {
    if (!file || file.path === shown.current) return;
    shown.current = file.path;
    const fresh = pageTab(++made.current, file);
    setTabs((all) => [...all, fresh]);
    setActive(fresh.id);
  }, [file]);

  const change = (id: number, part: Partial<Tab>) => setTabs((all) => all.map((t) => (t.id === id ? { ...t, ...part } : t)));

  /** Puts a tab's <webview> in its place and follows what it does. */
  const mount = (id: number, place: HTMLDivElement | null) => {
    if (!place || views.current.has(id)) return;
    const view = document.createElement("webview") as Webview;
    view.className = "size-full";
    const moved = () =>
      change(id, { url: view.getURL(), back: view.canGoBack(), forward: view.canGoForward() });
    view.addEventListener("did-navigate", moved);
    view.addEventListener("did-navigate-in-page", moved);
    view.addEventListener("did-start-loading", () => change(id, { loading: true }));
    view.addEventListener("did-stop-loading", () => {
      change(id, { loading: false });
      moved();
    });
    view.addEventListener("page-title-updated", (event) => change(id, { title: (event as Event & { title: string }).title }));
    view.src = tabs.find((t) => t.id === id)?.url ?? "";
    place.appendChild(view);
    views.current.set(id, view);
  };

  const go = (event: FormEvent) => {
    event.preventDefault();
    if (!typed.trim()) return;
    const url = addressOf(typed);
    if (!inside) {
      window.open(url, "_blank", "noopener");
      return;
    }
    const view = viewOf();
    if (view) view.src = url;
    change(tab.id, { url, title: hostOf(url), file: null });
    setTyping(null);
    address.current?.blur();
  };

  const open = () => {
    const fresh = blank(++made.current);
    setTabs((all) => [...all, fresh]);
    setActive(fresh.id);
  };

  const close = (id: number) => {
    views.current.get(id)?.remove();
    views.current.delete(id);
    const left = tabs.filter((t) => t.id !== id);
    if (!left.length) {
      const fresh = blank(++made.current);
      setTabs([fresh]);
      setActive(fresh.id);
      return;
    }
    setTabs(left);
    if (id === active) setActive(left[Math.max(0, tabs.findIndex((t) => t.id === id) - 1)]!.id);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div aria-label="Tabs" className="flex h-12 shrink-0 items-center gap-1 overflow-x-auto bg-inset px-2">
        {tabs.map((t) => {
          const on = t.id === active;
          const title = t.title || hostOf(t.url);
          return (
            <div
              key={t.id}
              className={cn(
                "group/tab flex h-8 max-w-56 min-w-32 shrink-0 items-center gap-2 rounded-md pr-1 pl-3 transition-colors duration-(--motion-1) motion-reduce:transition-none",
                on ? "bg-background text-foreground shadow-card" : "text-muted-foreground hover:bg-wash hover:text-foreground",
              )}
              onAuxClick={(event) => event.button === 1 && close(t.id)}
            >
              <Button
                variant="ghost"
                aria-current={on ? "page" : undefined}
                onClick={() => setActive(t.id)}
                className="h-full min-w-0 flex-1 justify-start gap-2 p-0 font-normal hover:bg-transparent"
              >
                {t.loading ? <Working label="Loading" /> : <Icons.Web className="size-3.5 shrink-0 text-faint" aria-hidden />}
                <span className="truncate text-ui">{title}</span>
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`Close ${title}`}
                onClick={() => close(t.id)}
                className={cn("shrink-0 text-muted-foreground", !on && "opacity-0 group-hover/tab:opacity-100 focus-visible:opacity-100")}
              >
                <Icons.Close />
              </Button>
            </div>
          );
        })}
        <Button variant="ghost" size="icon-sm" aria-label="New tab" onClick={open} className="shrink-0 text-muted-foreground">
          <Icons.Add />
        </Button>
      </div>

      <form onSubmit={go} className="flex h-12 shrink-0 items-center gap-1 px-2 shadow-[inset_0_-1px_0_0_var(--border)]">
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Back" disabled={!tab.back} onClick={() => viewOf()?.goBack()}>
          <Icons.ArrowLeft />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Forward" disabled={!tab.forward} onClick={() => viewOf()?.goForward()}>
          <Icons.ArrowRight />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={tab.loading ? "Stop" : "Reload"}
          disabled={!tab.url || !inside}
          onClick={() => (tab.loading ? viewOf()?.stop() : viewOf()?.reload())}
        >
          {tab.loading ? <Icons.Close /> : <Icons.Retry />}
        </Button>
        <span className="relative mx-1 min-w-0 flex-1">
          <Icons.Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
          <Input
            key={tab.id}
            ref={address}
            autoFocus={!tab.url}
            aria-label="Address"
            placeholder="Search or type an address"
            value={typed}
            onChange={(e) => setTyping({ id: tab.id, text: e.target.value })}
            onFocus={(e) => e.target.select()}
            spellCheck={false}
            autoComplete="off"
            className="h-8 pl-8"
          />
        </span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Open in your browser" disabled={!tab.url || tab.file !== null} onClick={() => window.open(tab.url, "_blank", "noopener")}>
          <Icons.External />
        </Button>
      </form>

      <div className="relative min-h-0 flex-1 bg-background">
        {tabs.map((t) =>
          t.file ? (
            <div key={t.id} className={cn("absolute inset-0 flex flex-col", t.id !== active && "invisible", held && "pointer-events-none")}>
              <HtmlView url={t.file} title={t.title} />
            </div>
          ) : null,
        )}
        {inside
          ? tabs.map((t) =>
              t.url && !t.file ? (
                <div
                  key={t.id}
                  ref={(place) => mount(t.id, place)}
                  className={cn("absolute inset-0", t.id !== active && "invisible", held && "pointer-events-none")}
                />
              ) : null,
            )
          : null}
        {!tab.file && (!tab.url || inside === false) ? (
          <div className="absolute inset-0 grid place-items-center p-6">
            <div className="flex max-w-sm flex-col items-center gap-3 text-center">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary [&_svg]:size-6">
                <Icons.Web />
              </span>
              <p className="text-read font-medium">{inside === false ? "Pages open in a tab of your browser" : "Type an address"}</p>
              <p className="text-ui text-muted-foreground">
                {inside === false
                  ? "Most sites refuse to be shown inside another page. In the Vasishta desktop app they open right here."
                  : "An address goes to that site; any other words are searched."}
              </p>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
