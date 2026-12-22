"use client";

// Chats: the desktop's main app, a window of chat tabs as a browser holds pages.
// Down the left, the chat history (chat-history.tsx), which hides and shows from
// the strip's first button and remembers that choice. Across the top the tabs,
// each the chat's name with a dot while it works (ink) or waits on you
// (saffron), and its close; then New chat. Under them every open chat
// stays mounted, the one in front shown, so a chat in a tab behind keeps
// running and its dot keeps telling. A chat is the console itself
// (console.tsx EmbeddedChat), without the stage preview beside a new one.
//
// The window's address carries commands, not the tabs: the desktop sends
// `?chat=<id>` to open or bring forward a chat, `?new=1` (with `&draft=`) for a
// new one, and a fresh `n` each time so the same command can come twice;
// `?restore=1` reopens the tabs this browser had open last, with `&front=<id>` that chat in front. Several Chats
// windows can be open at once, each with its own tabs; a tab's menu moves
// its chat into a new window, or onto the desktop under the windows, as the
// strip's last button does for the chat in front. One new chat at a time per window: the server
// names it with its first message, and until then New brings it forward.
import { useContext, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { ChatRow } from "@/lib/agent";
import type { ModelChoices } from "@/components/chat/console";
import { EmbeddedChat } from "@/components/chat/console";
import { Icons } from "@/lib/icons";
import { NEW, useTranscriptName } from "@/lib/transcript";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Menu, copyItem } from "@/components/app/menu";
import { ChatHistory } from "./chat-history";
import { chatHref } from "../links";
import { DesktopChat, WindowName, WindowShows, linkTo, useOpenHref } from "../open";

/** `at`: a message or result to jump to once the chat is read (the agent's open). */
type Tab = { key: number; chat: string | null; draft: string; send: boolean; at?: string };
type Status = { working: boolean; waiting: boolean };

const KEY = "vasishta:chat-tabs";
const SIDE = "vasishta:chats-history";

/** Whether the history shows: as this browser left it, open the first time. */
function sideSaved(): boolean {
  try {
    return localStorage.getItem(SIDE) !== "0";
  } catch {
    return true;
  }
}
let made = 0;
const tabOf = (chat: string | null, draft = "", send = false): Tab => ({ key: ++made, chat, draft, send });

function saved(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((c): c is string => typeof c === "string") : [];
  } catch {
    return [];
  }
}

/** A chat's name: its transcript's, or the list's before that is read. */
function useChatName(chat: string | null, chats: ChatRow[]): string {
  const said = useTranscriptName(chat ?? NEW);
  return said || chats.find((c) => c.id === chat)?.name || "New chat";
}

export function ChatsApp({ models, prompt, chats }: { models: ModelChoices | null; prompt: string | null; chats: ChatRow[] }) {
  const search = useSearchParams();
  const go = useOpenHref();
  const putOnDesktop = useContext(DesktopChat);
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [at, setAt] = useState<number | null>(null);
  const [status, setStatus] = useState<Record<number, Status>>({});
  const strip = useRef<HTMLDivElement>(null);
  const [side, setSide] = useState(true);
  // Read on the client: the server has no say in what this browser chose.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setSide(sideSaved()), []);
  const toggleSide = () =>
    setSide((on) => {
      try {
        localStorage.setItem(SIDE, on ? "0" : "1");
      } catch {
        /* storage blocked: the choice lasts the window */
      }
      return !on;
    });
  const command = search?.toString() ?? "";
  const now = useRef(tabs);
  useEffect(() => {
    now.current = tabs;
  });

  /** Opens a chat in a tab, or brings its tab forward; null is the one new chat. */
  const open = (chat: string | null, draft = "", send = false, at?: string) => {
    const all = now.current;
    const there = all.find((t) => t.chat === chat);
    if (there && at) setTabs((was) => was.map((t) => (t.key === there.key ? { ...t, at } : t)));
    if (there && !(chat === null && draft)) return setAt(there.key);
    // A draft for the new chat starts it again with the draft in its box (or sent, when asked).
    const tab = { ...tabOf(chat, draft, send), at };
    const next = there ? all.map((t) => (t === there ? tab : t)) : [...all, tab];
    now.current = next;
    setTabs(next);
    setAt(tab.key);
  };

  // The desktop's command, each time a new one arrives in the window's address: the address is
  // outside React's state, so the tabs follow it here.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const chat = search?.get("chat");
    if (chat) return open(chat, "", false, search?.get("at") ?? undefined);
    if (search?.get("new")) return open(null, search.get("draft") ?? "", search.get("send") === "1");
    if (search?.get("restore")) {
      const front = search.get("front");
      const last = saved();
      const back = front && !last.includes(front) ? [...last, front] : last;
      if (back.length) {
        const restored = back.map((c) => tabOf(c));
        now.current = restored;
        setTabs(restored);
        setAt((restored.find((t) => t.chat === front) ?? restored[0]!).key);
        return;
      }
    }
    open(null);
    // A command is read once, when it arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // The tabs this browser has open, for the next visit.
  useEffect(() => {
    // Before the first tab opens there is nothing to keep, and writing would wipe what is to be restored.
    if (!tabs.length) return;
    const named = tabs.flatMap((t) => (t.chat ? [t.chat] : []));
    try {
      localStorage.setItem(KEY, JSON.stringify(named));
    } catch {
      /* storage blocked: the tabs live as long as the window */
    }
  }, [tabs]);

  const close = (key: number) => {
    const all = now.current;
    const i = all.findIndex((t) => t.key === key);
    const rest = all.filter((t) => t.key !== key);
    // The last tab closed leaves a new chat, as a browser's last tab leaves its start page.
    const next = rest.length ? rest : [tabOf(null)];
    now.current = next;
    setTabs(next);
    if (!rest.length) setAt(next[0]!.key);
    else if (key === at) setAt((rest[i] ?? rest[i - 1] ?? rest[0]!).key);
  };
  /** Moves a chat onto the desktop: its tab here, when it has one, closes. */
  const moveToDesktop = (chat: string) => {
    putOnDesktop?.(chat);
    const tab = tabs.find((t) => t.chat === chat);
    if (tab) close(tab.key);
  };
  const name = (key: number, chat: string) => setTabs((all) => all.map((t) => (t.key === key ? { ...t, chat, draft: "", send: false } : t)));
  const report = (key: number, next: Status) =>
    setStatus((all) => (all[key]?.working === next.working && all[key]?.waiting === next.waiting ? all : { ...all, [key]: next }));
  const front = tabs.find((t) => t.key === at) ?? tabs[0];
  const tell = useContext(WindowName);
  const frontName = useChatName(front?.chat ?? null, chats);
  useEffect(() => tell?.(frontName), [tell, frontName]);
  // The chat in front, as the window shows it to the agent (atty/windows.ts).
  const showTo = useContext(WindowShows);
  const shown = front?.chat ?? null;
  useEffect(() => showTo?.(shown ? `chat#${shown}` : null), [showTo, shown]);

  /** Arrow keys walk the tabs, as a tab list's do. */
  const onKeys = (event: React.KeyboardEvent) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const i = tabs.findIndex((t) => t.key === front?.key);
    const next = tabs[(i + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    if (!next) return;
    event.preventDefault();
    setAt(next.key);
    strip.current?.querySelector<HTMLElement>(`[data-tab="${next.key}"]`)?.focus();
  };

  return (
    <div className="relative flex h-full min-h-0">
      {side ? (
        <ChatHistory
          first={chats}
          front={front?.chat ?? null}
          fresh={tabs.map((t) => t.chat ?? "").join(",")}
          onOpen={(id) => open(id)}
          onNewWindow={(id) => go(chatHref(id), true)}
          onDesktop={putOnDesktop ? moveToDesktop : undefined}
        />
      ) : null}
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 bg-inset px-2 shadow-bar">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={side ? "Hide chat history" : "Show chat history"}
          aria-expanded={side}
          title={side ? "Hide chat history" : "Show chat history"}
          onClick={toggleSide}
          className="shrink-0 text-muted-foreground"
        >
          <Icons.Sidebar />
        </Button>
        <div ref={strip} role="group" aria-label="Open chats" onKeyDown={onKeys} className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none]">
          {tabs.map((t) => (
            <TabButton
              key={t.key}
              tab={t}
              chats={chats}
              on={t.key === front?.key}
              status={status[t.key]}
              onPick={() => setAt(t.key)}
              onClose={() => close(t.key)}
              onNewWindow={() => {
                if (t.chat) go(chatHref(t.chat), true);
                close(t.key);
              }}
              onDesktop={putOnDesktop ? moveToDesktop : undefined}
            />
          ))}
          <Button variant="ghost" size="icon-sm" aria-label="New chat" title="New chat · Ctrl Shift O" onClick={() => open(null)} className="shrink-0 text-muted-foreground">
            <Icons.NewChat />
          </Button>
        </div>
        {/* On a phone the tabs need the room; a tab's menu holds it there. */}
        {shown && putOnDesktop ? (
          <Button variant="ghost" size="sm" onClick={() => moveToDesktop(shown)} className="shrink-0 text-muted-foreground max-md:hidden">
            Open on desktop
          </Button>
        ) : null}
      </div>
      <div className="relative min-h-0 flex-1">
        {tabs.map((t) => (
          <TabPanel key={t.key} tab={t} on={t.key === front?.key} models={models} prompt={prompt} onChat={(chat) => name(t.key, chat)} onStatus={(s) => report(t.key, s)} />
        ))}
      </div>
    </div>
    </div>
  );
}

/** One tab: the chat's name (or the list's, before its transcript is read), its dot, its close. */
function TabButton({
  tab,
  chats,
  on,
  status,
  onPick,
  onClose,
  onNewWindow,
  onDesktop,
}: {
  tab: Tab;
  chats: ChatRow[];
  on: boolean;
  status?: Status;
  onPick: () => void;
  onClose: () => void;
  onNewWindow: () => void;
  /** Moves its chat onto the desktop; none on a plain page. */
  onDesktop?: (chat: string) => void;
}) {
  const title = useChatName(tab.chat, chats);
  const { chat } = tab;
  return (
    <Menu
      label={title}
      items={[
        ...(chat ? [{ label: "Open in new window", onSelect: onNewWindow }] : []),
        ...(chat && onDesktop ? [{ label: "Open on desktop", onSelect: () => onDesktop(chat) }] : []),
        ...(chat ? [copyItem("Copy link", linkTo(chatHref(chat))), "rule" as const] : []),
        { label: "Close tab", onSelect: onClose },
      ]}
    >
      <div
        data-chat-tab={on ? "on" : undefined}
        className={cn(
          "group/tab flex h-8 max-w-56 min-w-32 shrink-0 items-center gap-2 rounded-md pr-1 pl-3 transition-colors duration-(--motion-1) motion-reduce:transition-none",
          on ? "bg-background text-foreground shadow-card" : "text-muted-foreground hover:bg-wash hover:text-foreground",
        )}
        onAuxClick={(event) => event.button === 1 && onClose()}
      >
        <Button
          variant="ghost"
          data-tab={tab.key}
          aria-current={on ? "page" : undefined}
          tabIndex={on ? 0 : -1}
          onClick={onPick}
          className="h-full min-w-0 flex-1 justify-start gap-2 p-0 font-normal hover:bg-transparent"
        >
          {status?.waiting ? (
            <span className="size-2 shrink-0 rounded-full bg-accent" aria-label="Waiting for you" role="img" />
          ) : status?.working ? (
            <span className="run-breathe size-2 shrink-0 rounded-full bg-foreground" aria-label="Working" role="img" />
          ) : null}
          <span className="truncate text-ui">{title}</span>
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`Close ${title}`}
          onClick={onClose}
          className={cn("shrink-0 text-muted-foreground", !on && "opacity-0 group-hover/tab:opacity-100 focus-visible:opacity-100")}
        >
          <Icons.Close />
        </Button>
      </div>
    </Menu>
  );
}

/** One chat, mounted for as long as its tab is open: shown when in front, kept running behind. */
function TabPanel({
  tab,
  on,
  models,
  prompt,
  onChat,
  onStatus,
}: {
  tab: Tab;
  on: boolean;
  models: ModelChoices | null;
  prompt: string | null;
  onChat: (chat: string) => void;
  onStatus: (s: Status) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const tell = useRef(onStatus);
  useEffect(() => {
    tell.current = onStatus;
  });
  // The tab's dot: the console marks a turn in flight with data-turn="running" and what waits on you with .gate-arrive.
  useEffect(() => {
    const at = box.current;
    if (!at) return;
    const look = () => tell.current({ working: !!at.querySelector('[data-turn="running"]'), waiting: !!at.querySelector(".gate-arrive") });
    look();
    const watch = new MutationObserver(look);
    watch.observe(at, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "data-turn"] });
    return () => watch.disconnect();
  }, []);
  // The chat is kept once it is named: a new chat's later name must not remount its console.
  const [first] = useState(tab.chat);
  return (
    <div ref={box} hidden={!on} className={cn("absolute inset-0 flex-col [&_.h-dvh]:h-full", on ? "flex" : "hidden")}>
      <EmbeddedChat chat={first} models={models} prompt={prompt} initialDraft={tab.draft} send={tab.send} at={tab.at} onChat={onChat} />
    </div>
  );
}
