"use client";

// The one rail down the left of the web face — every surface the
// leaf holds. Its width is owned by <Shell/>: collapsed it is an icon strip
// (w-16) whose rows speak through tooltips, expanded it carries its labels
// (w-60); the burger at its head toggles the two. The active leaf sits on the
// neutral wash with a 2px accent bar down its left edge.
//
// Every icon stands on one axis, 32px from the rail's left edge — the middle
// of the collapsed strip — in both widths, so collapsing only hides the labels
// and nothing shifts sideways. Each part's padding below is set to put it there.
//
// New chat, webhooks, clock, memories, journey, then Recents, a header over the
// chats, always listed while the rail is wide. At its foot the bell, then who is signed in: that row
// opens the profile menu (who, and the way out); Settings sits above the bell
// and stays put: on a settings page (General, services, tools, search, web) it
// is the active row, and those pages' own nav sits beside the page.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { hasDot, seen, subscribe } from "@/lib/hand-off";
import { Icons, type IconType } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { openNewChat } from "@/lib/new-chat";
import type { ChatList, ChatRow } from "@/lib/agent";
import { Working } from "@/components/motion";
import { NotificationsBell } from "./notifications-drawer";
import { Spotlight } from "@/components/os/spotlight";
import { Kbd } from "@/components/ui/kbd";
import { Menu, copyItem, type MenuItem } from "@/components/app/menu";
import { linkTo, useOpenHref } from "@/components/os/open";

type NavLink = {
  href: string;
  label: string;
  Icon: IconType;
  match?: string;
  hidden?: boolean;
  /** In the profile menu at the rail's foot, not on the rail. */
  menu?: boolean;
};

// The rail holds what the agent does and keeps for you; the Setup pages, what
// you configure it with and look things up in, sit in the profile menu.
// `hidden` keeps a leaf off the rail; its route and ⌘K entry stay.
// Ordered by how often the operator reaches for each: the daily loop first
// (the front door, the corpus, the human gate), then the catalog and what
// feeds it, then the runtime and the agent's own state, then configure/prove.
export const LINKS: NavLink[] = [
  { href: "/chat/new", label: "New chat", Icon: Icons.NewChat },
  { href: "/webhooks", label: "Webhooks", Icon: Icons.Webhook },
  // Clock is the frontend's word for the timers (GET /timers, the schedule tool).
  { href: "/clock", label: "Clock", Icon: Icons.Timer },
  { href: "/memories", label: "Memories", Icon: Icons.Memory },
  { href: "/journey", label: "Timeline", Icon: Icons.Journey },
  { href: "/services", label: "Services", Icon: Icons.Services, menu: true },
  { href: "/tools", label: "Tools", Icon: Icons.Tools, menu: true },
  { href: "/search", label: "Search", Icon: Icons.Search, menu: true },
  // Notifications stays off the rail: the bell opens it.
  { href: "/admin/notifications", label: "Notifications", Icon: Icons.Notifications, hidden: true },
  { href: "/appearance", label: "Appearance", Icon: Icons.Appearance, menu: true },
  { href: "/admin/settings", label: "Settings", Icon: Icons.Settings, menu: true },
];

const RAIL = LINKS.filter((l) => !l.hidden && !l.menu);
const MENU = LINKS.filter((l) => l.menu);

/** The settings rail: General (the console's own settings) first, then the Setup pages. */
export { isAt };
export const SETTINGS: NavLink[] = [
  ...MENU.filter((l) => l.href === "/admin/settings").map((l) => ({ ...l, label: "General", Icon: Icons.Preferences })),
  ...MENU.filter((l) => l.href === "/appearance"),
  ...MENU.filter((l) => l.href !== "/admin/settings" && l.href !== "/appearance"),
];
const SETTINGS_HOME = "/admin/settings";

const isAt = (path: string, { href, match }: NavLink) => {
  const base = match ?? href;
  return path === href || path === base || path.startsWith(`${base}/`);
};

export function PrimaryNav({
  open,
  onToggle,
  className,
}: {
  open: boolean;
  onToggle: () => void;
  /** The shell's phone-drawer classes — the width and the slide. */
  className?: string;
}) {
  const path = usePathname();
  const router = useRouter();
  const toggleLabel = open ? "Collapse navigation" : "Expand navigation";
  // On a settings page the rail stays as it is; Settings at its foot is the
  // active row, and the settings pages' own nav sits beside the page (Shell).
  const setup = SETTINGS.some((link) => isAt(path, link));
  // Recents is no page: wide, it is a quiet header with the chats always listed
  // under it. Collapsed, where no chats fit, it is an icon that widens the rail.
  const recents = open ? (
    // Wide, the date groups (Today, Yesterday…) label the chats, so the
    // "Recents" name is for screen readers only.
    <h2 id="recents" className="sr-only">
      Recent chats
    </h2>
  ) : (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          onClick={onToggle}
          aria-label="Show recent chats"
          className="h-9 w-full justify-start px-3 text-muted-foreground hover:bg-wash hover:text-foreground"
        >
          <span className="flex w-5 shrink-0 justify-center">
            <Icons.History className="size-4.5" aria-hidden />
          </span>
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">Recent chats</TooltipContent>
    </Tooltip>
  );
  return (
    <nav
      aria-label="Primary"
      className={cn(
        "group/rail fixed inset-y-0 left-0 z-30 flex flex-col border-r border-border-muted bg-inset pt-[env(safe-area-inset-top)] transition-[width,translate] duration-200",
        open ? "w-60" : "w-16",
        className,
      )}
    >
      {/* Wide: the brand where the labels start, the collapse button at the
          right edge, shown on the rail's hover or focus. Collapsed: the
          button alone on the icons' axis, always shown (it is the way back). */}
      <div className={cn("flex h-16 shrink-0 items-center", open ? "gap-1 pr-2 pl-2" : "px-3")}>
        {open ? (
          <Link href="/" aria-label="Vasishta home" className="min-w-0 flex-1 rounded-md px-3">
            <span className="block truncate font-display text-nav font-semibold text-foreground">Vasishta</span>
          </Link>
        ) : null}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-lg"
              onClick={onToggle}
              aria-label={toggleLabel}
              aria-expanded={open}
              className={cn(
                "shrink-0 text-muted-foreground",
                open &&
                  "transition-opacity pointer-fine:opacity-0 pointer-fine:group-hover/rail:opacity-100 pointer-fine:group-focus-within/rail:opacity-100",
              )}
            >
              <Icons.Sidebar className="size-4.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right">{toggleLabel}</TooltipContent>
        </Tooltip>
      </div>

          <ul className="flex shrink-0 flex-col gap-1 px-2">
            {RAIL.map((link) => (
              <li key={link.href}>
                <RailLink
                  {...link}
                  open={open}
                  active={isAt(path, link)}
                  // /chat/new mints a session on the server: never prefetch it,
                  // or a hover mints an orphan and the click can replay its render.
                  // Clicking it always opens a fresh chat, even from /chat/new
                  // itself, where a client-side Link would otherwise be a no-op.
                  // Plain clicks go through the new-chat helper (no reload, so
                  // media plays on); modifier clicks keep their new-tab behavior.
                  onPick={link.href === "/chat/new" ? () => openNewChat(router) : undefined}
                />
              </li>
            )).flatMap((item, i) =>
              // Search sits right under New chat, the two things you start from.
              // Notifications next: a daily destination with an unread count.
              i === 0
                ? [
                    item,
                    <li key="search"><SearchRow open={open} /></li>,
                    <li key="notifications"><NotificationsBell wide={open} /></li>,
                  ]
                : [item],
            )}
          </ul>

          {/* The same slot in both widths, a gap below the links. */}
          <div className="mt-4 shrink-0 px-2">{recents}</div>
          {open ? <Chats path={path} /> : null}

      {/* The foot: Settings (set and forget, the one way in), then who is
          signed in and the way out. Notifications sit up with the pages. */}
      <div className="mt-auto flex shrink-0 flex-col gap-1 px-2 py-3">
        <SettingsLink open={open} active={setup} />
        <Profile open={open} />
      </div>
    </nav>
  );
}

/** One rail row: the icon on the rail's axis, the label when the rail is
 *  wide, a tooltip when it is not. */
function RailLink({
  href,
  label,
  Icon,
  open,
  active,
  onPick,
}: {
  href: string;
  label: string;
  Icon: IconType;
  open: boolean;
  active: boolean;
  /** A plain click's own way there (New chat: a fresh chat without a reload;
   *  Back: the last app page); modifier clicks keep the link's new-tab behavior. */
  onPick?: () => void;
}) {
  const row = (
    <Link
      href={href}
      prefetch={onPick ? false : undefined}
      onClick={
        onPick
          ? (e) => {
              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              onPick();
            }
          : undefined
      }
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-9 items-center gap-2 rounded-md px-3 text-nav-small transition-colors",
        active ? "bg-wash font-medium text-foreground" : "text-muted-foreground hover:bg-wash hover:text-foreground",
      )}
    >
      <span data-nav={href} className="relative flex w-5 shrink-0 justify-center">
        <Icon className="size-4.5" aria-hidden />
        {/* Something the agent just put here, not yet seen. */}
        <NewDot href={href} active={active} />
      </span>
      <span className={open ? "truncate" : "sr-only"}>{label}</span>
    </Link>
  );
  if (open) return row;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{row}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

/** How many chats one read brings; the server caps a page at 100. */
const PAGE = 20;

/** The placeholder rows while the first page is read: titles of a few lengths. */
const SHIMMER = ["w-36", "w-28", "w-40", "w-24"];

/** `first`, then whatever of `rest` it does not already hold, by id. */
function merged(first: ChatRow[], rest: ChatRow[]): ChatRow[] {
  const held = new Set(first.map((row) => row.id));
  return [...first, ...rest.filter((row) => !held.has(row.id))];
}

/** One page of chats, latest activity first (GET /api/agent/chats — the list
 *  Recents shows); null when the server could not be read. */
async function page(offset: number): Promise<ChatList | null> {
  const res = await fetch(`/api/agent/chats?offset=${offset}&limit=${PAGE}`);
  return res.ok ? res.json() : null;
}

/** The chats under Recents, newest first, scrolling on their own between the
 *  links and the foot. A page at a time: the next is read when the end of the
 *  list scrolls into view. On every navigation the newest page is read again
 *  and joins on top, so a chat appears after its first turn without the pages
 *  already read being dropped. Drawn only when the rail is open; titles start
 *  on the icons' left edge. */
function Chats({ path }: { path: string }) {
  const open = useOpenHref();
  const [rows, setRows] = useState<ChatRow[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [reading, setReading] = useState(false);
  // The first read failed with nothing held; `attempt` reads again.
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    page(0)
      .then((read) => {
        if (!alive) return;
        if (!read) {
          setFailed(true);
          return;
        }
        setFailed(false);
        setTotal(read.total);
        setRows((held) => merged(read.chats, held));
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [path, attempt]);

  const more = useCallback(() => {
    if (reading || total === null || rows.length >= total) return;
    setReading(true);
    page(rows.length)
      .then((read) => {
        if (!read) return;
        setTotal(read.total);
        setRows((held) => merged(held, read.chats));
      })
      .catch(() => {})
      .finally(() => setReading(false));
  }, [reading, total, rows.length]);

  useEffect(() => {
    const root = list.current;
    const target = end.current;
    if (!root || !target) return;
    const watch = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) more();
    }, { root, rootMargin: "120px" });
    watch.observe(target);
    return () => watch.disconnect();
  }, [more]);

  // Nothing held yet: the first page still on its way, or it never came, or there are none.
  if (!rows.length) {
    return (
      <div className="flex flex-col gap-1 px-2" aria-busy={!failed && total === null}>
        {failed ? (
          <p className="flex h-9 items-center gap-2 px-3 text-nav-small text-muted-foreground">
            Couldn&rsquo;t load chats
            <Button variant="link" size="sm" className="h-auto p-0 text-nav-small" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          </p>
        ) : total === null ? (
          SHIMMER.map((width) => (
            <span key={width} className="flex h-9 items-center px-3" aria-hidden>
              <span className={cn("placeholder-breathe h-3 rounded-sm bg-wash", width)} />
            </span>
          ))
        ) : (
          <p className="flex h-9 items-center px-3 text-nav-small text-muted-foreground">No chats yet</p>
        )}
      </div>
    );
  }
  const left = total !== null && rows.length < total;
  return (
    <div ref={list} className="scroll-quiet flex min-h-0 flex-1 flex-col overflow-y-auto px-2">
      {byDay(rows).map((group) => (
        <section key={group.label} aria-labelledby={`recents-${group.key}`} className="mt-3 first:mt-0">
          <h3 id={`recents-${group.key}`} className="flex h-8 items-center px-3 text-ui font-medium text-faint">
            {group.label}
          </h3>
          <ul className="flex flex-col gap-1">
            {group.rows.map((row) => {
              const href = `/chat/${encodeURIComponent(row.id)}`;
              const active = path === href;
              const name = row.name || "Chat";
              return (
                <li key={row.id}>
                  <Menu items={chatItems(row.id, open)} label={name}>
                    <Link
                      href={href}
                      title={name}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-9 items-center rounded-md px-3 text-nav-small transition-colors",
                        active ? "bg-wash font-medium text-foreground" : "text-muted-foreground hover:bg-wash hover:text-foreground",
                      )}
                    >
                      <span className="truncate">{name}</span>
                    </Link>
                  </Menu>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {left ? (
        <div ref={end} className="flex h-9 shrink-0 items-center px-3">
          {reading ? <Working label="Loading chats" /> : null}
        </div>
      ) : null}
    </div>
  );
}

/** A chat's right-click menu, wherever a chat is listed (the rail, the chat's
 *  switcher): open it here or in a new window, read its run back, copy its
 *  link. Built only once the chats are read in the browser. */
export function chatItems(id: string, open: (href: string, fresh?: boolean) => void): MenuItem[] {
  const href = `/chat/${encodeURIComponent(id)}`;
  return [
    { label: "Open", primary: true, onSelect: () => open(href) },
    { label: "Open in new window", onSelect: () => open(href, true) },
    { label: "Review run", onSelect: () => open(`${href}/review`) },
    "rule",
    copyItem("Copy link", linkTo(href)),
  ];
}

const DAY = 24 * 60 * 60 * 1000;

/** The chats in the quiet date groups a chat app uses (Today, Yesterday, the
 *  last week, the last month, then by month), newest first, each chat by its
 *  latest activity. */
export function byDay(rows: ChatRow[]): { key: string; label: string; rows: ChatRow[] }[] {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const groups = new Map<string, { key: string; label: string; rows: ChatRow[] }>();
  for (const row of rows) {
    const at = Date.parse(row.at);
    // Calendar days back from today, by the chat's local date.
    const d = new Date(at);
    const days = Number.isNaN(at) ? Infinity : Math.round((today - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / DAY);
    let key: string;
    let label: string;
    if (days <= 0) [key, label] = ["today", "Today"];
    else if (days === 1) [key, label] = ["yesterday", "Yesterday"];
    else if (days <= 7) [key, label] = ["week", "Previous 7 days"];
    else if (days <= 30) [key, label] = ["month", "Previous 30 days"];
    else if (Number.isFinite(at)) {
      key = `${d.getFullYear()}-${d.getMonth()}`;
      label = d.toLocaleDateString(undefined, { month: "long", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
    } else [key, label] = ["older", "Older"];
    const group = groups.get(key) ?? { key, label, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** The hand-off's dot: a chip landed here and the page hasn't been visited.
 *  Visiting clears it (the page itself asks `seen` for what to mark new). */
function NewDot({ href, active }: { href: string; active: boolean }) {
  const dot = useSyncExternalStore(subscribe, () => hasDot(href), () => false);
  useEffect(() => {
    if (active && dot) seen(href);
  }, [active, dot, href]);
  if (!dot || active) return null;
  return (
    <span
      className="settle absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-foreground shadow-[0_0_0_2px_var(--color-inset)]"
      aria-label="New"
    />
  );
}

/** Where the agent put something, among the menu's pages, as one string so
 *  the snapshot compares by value. */
const dotted = () =>
  MENU.filter((l) => hasDot(l.href))
    .map((l) => l.href)
    .join(" ");

/** Who this browser is signed in as (GET /api/agent/me → the agent's /me),
 *  as a row at the rail's foot that opens the profile menu: who, then the
 *  way out. Log out ends the token on the agent's server, which clears its
 *  cookie, so the front page with its sign-in is the next thing the browser sees. */
function Profile({ open }: { open: boolean }) {
  const router = useRouter();
  const [who, setWho] = useState<{ name: string } | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/agent/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => alive && body && setWho({ name: String(body.name) }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const signOut = async () => {
    await fetch("/api/agent/logout", { method: "POST" }).catch(() => {});
    router.replace("/");
    router.refresh();
  };
  // Until /me answers, the row shows a placeholder name, never a dash or
  // "not signed in".
  const name = who?.name || "Username";
  const avatar = (
    <span
      aria-hidden
      className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-wash text-ui font-medium text-foreground"
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
  return (
    // Non-modal: the rail and the page stay readable to a screen reader while it is open.
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          aria-label={open ? undefined : `Account, ${name}`}
          // One height in both widths, so the foot never moves when the rail folds.
          className="h-11 w-full justify-start gap-2 px-2 py-0 text-left has-[>svg]:px-2"
        >
          {avatar}
          {open ? (
            <>
              <span className="min-w-0 flex-1 truncate text-nav-small font-medium text-foreground">{name}</span>
              <Icons.ChevronUp className="size-4.5 shrink-0 text-muted-foreground" aria-hidden />
            </>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={open ? "top" : "right"}
        align="start"
        // Expanded, exactly the row's width, so it never spills past the rail's edge.
        className={open ? "w-(--radix-dropdown-menu-trigger-width)" : "w-56"}
      >
        <DropdownMenuItem asChild className="gap-2 text-nav-small">
          <Link href="/about">
            <Icons.Rings className="size-4.5" aria-hidden />
            About Vasishta
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={signOut} className="gap-2 text-nav-small">
          <Icons.SignOut className="size-4.5" aria-hidden />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const mac = () => /Mac|iPhone|iPad/.test(navigator.platform);
const never = () => () => {};

/** Search: opens the spotlight (components/os/spotlight.tsx: ask, the apps,
 *  the chats, what the services can do), the same as Ctrl K / ⌘K, with the
 *  shortcut on the right. On the desktop its own spotlight hears ⌘K first. */
function SearchRow({ open }: { open: boolean }) {
  const router = useRouter();
  const onMac = useSyncExternalStore(never, mac, () => false);
  const keys = onMac ? "⌘K" : "Ctrl K";
  const [spotlight, setSpotlight] = useState(false);
  const [chats, setChats] = useState<ChatRow[]>([]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      setSpotlight((shown) => !shown);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The chats it finds by name: the newest page, read each time it opens.
  useEffect(() => {
    if (!spotlight) return;
    let alive = true;
    page(0)
      .then((read) => alive && read && setChats(read.chats))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [spotlight]);

  const go = (href: string) => (href === "/chat/new" ? openNewChat(router) : router.push(href));

  const row = (
    <Button
      variant="ghost"
      onClick={() => setSpotlight(true)}
      aria-label={open ? undefined : "Search"}
      aria-keyshortcuts={onMac ? "Meta+K" : "Control+K"}
      className="h-9 w-full justify-start gap-2 px-3 text-nav-small font-normal text-muted-foreground hover:bg-wash hover:text-foreground"
    >
      <span className="flex w-5 shrink-0 justify-center">
        <Icons.Search className="size-4.5" aria-hidden />
      </span>
      {open ? (
        <>
          <span className="flex-1 truncate text-left">Search</span>
          <Kbd className="text-xs">{keys}</Kbd>
        </>
      ) : null}
    </Button>
  );
  return (
    <>
      {open ? (
        row
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>{row}</TooltipTrigger>
          <TooltipContent side="right">Search · {keys}</TooltipContent>
        </Tooltip>
      )}
      {/* On the body, so the rail's stacking never puts it under the stage. */}
      {spotlight
        ? createPortal(
            <div className="fixed inset-0 z-50">
              <Spotlight
                chats={chats}
                apps={LINKS.filter((link) => !link.hidden && link.href !== "/chat/new")}
                onOpen={go}
                onClose={() => setSpotlight(false)}
              />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

/** Settings at the rail's foot. A hand-off to a settings page lands here
 *  (`data-nav="menu"`) and keeps its dot until that page is visited. */
function SettingsLink({ open, active }: { open: boolean; active: boolean }) {
  const path = usePathname();
  const dots = useSyncExternalStore(subscribe, dotted, () => "");
  useEffect(() => {
    for (const link of MENU) if (hasDot(link.href) && isAt(path, link)) seen(link.href);
  }, [path, dots]);
  const row = (
    <Link
      href={SETTINGS_HOME}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-9 items-center gap-2 rounded-md px-3 text-nav-small transition-colors",
        active ? "bg-wash font-medium text-foreground" : "text-muted-foreground hover:bg-wash hover:text-foreground",
      )}
    >
      <span data-nav="menu" className="relative flex w-5 shrink-0 justify-center">
        <Icons.Settings className="size-4.5" aria-hidden />
        {dots && !active ? <Dot className="absolute -top-0.5 -right-0.5" /> : null}
      </span>
      <span className={open ? "truncate" : "sr-only"}>Settings</span>
    </Link>
  );
  if (open) return row;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{row}</TooltipTrigger>
      <TooltipContent side="right">Settings</TooltipContent>
    </Tooltip>
  );
}

/** A hand-off's dot on the Settings row. */
function Dot({ className }: { className?: string }) {
  return (
    <span
      className={cn("settle size-1.5 shrink-0 rounded-full bg-foreground shadow-[0_0_0_2px_var(--color-inset)]", className)}
      aria-label="New"
    />
  );
}
