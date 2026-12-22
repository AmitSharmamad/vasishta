"use client";

// The desktop's spotlight: one box floating over everything, answered as you
// type. First, ask the agent (a new chat with the words in its box); then
// the apps and chats whose names match; then the applications whose names
// match, each opening its folder in Applications, and what the services can do,
// ranked as the agent's search ranks it (app/os/actions find), and the full search in
// its window. ↑ ↓ walk the list, Enter opens, Esc or a click outside closes;
// a right click on a result opens it in a new window or copies its link.
import { useEffect, useState, useTransition } from "react";
import { find } from "@/app/os/actions";
import type { ChatRow, Hit, ServiceRow } from "@/lib/agent";
import { Icons } from "@/lib/icons";
import { Mark } from "@/lib/marks";
import { docHref } from "@/lib/search-url";
import { Working } from "@/components/motion";
import { Menu, copyItem, type MenuItem } from "@/components/app/menu";
import { askHref } from "@/components/app/link-menu";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { LINKS } from "@/components/vasishta/primary-nav";
import { linkTo, useOpenHref } from "./open";

/** Settle this long after the last keystroke before asking the server. */
const QUIET_MS = 180;

const has = (text: string, q: string) => text.toLowerCase().includes(q.toLowerCase());

export function Spotlight({
  chats,
  apps,
  onOpen,
  onClose,
}: {
  chats: ChatRow[];
  apps: typeof LINKS;
  /** An address, as the desktop follows any link: a chat swaps the ground, a page opens its window. */
  onOpen: (href: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [asking, startAsking] = useTransition();

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(
      () =>
        startAsking(async () => {
          const found = await find(q).catch(() => null);
          if (stale || !found) return;
          setHits(found.hits);
          setServices(found.services);
        }),
      QUIET_MS,
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [q]);

  const words = q.trim();
  const go = (href: string) => {
    onClose();
    onOpen(href);
  };
  const openHref = useOpenHref();
  const menuOf = (href: string): MenuItem[] => [
    { label: "Open", keys: "↵", primary: true, onSelect: () => go(href) },
    {
      label: "Open in new window",
      onSelect: () => {
        onClose();
        openHref(href, true);
      },
    },
    "rule",
    copyItem("Copy link", linkTo(href)),
  ];

  return (
    <div className="absolute inset-0 z-40 bg-background/60 backdrop-blur-[2px] motion-safe:animate-in motion-safe:fade-in-0" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <Command
        shouldFilter={false}
        loop
        onKeyDown={(event) => event.key === "Escape" && onClose()}
        data-os-glass-menu
        className="mx-auto mt-[14vh] h-auto w-[min(640px,calc(100%-2rem))] rounded-xl border border-border bg-popover/95 shadow-raised backdrop-blur-md [&_[data-slot=command-input-wrapper]]:h-14 [&_[data-slot=command-input-wrapper]]:px-4 [&_[data-slot=command-input-wrapper]_svg]:size-5 [&_[data-slot=command-input]]:text-lg"
      >
        <CommandInput autoFocus value={q} onValueChange={setQ} placeholder="Ask, open an app, find a chat or what a service can do" />
        {/* The list is always there (the field names it): before a word, the latest chats and the apps. */}
        {!words ? (
          <CommandList className="max-h-[min(60vh,32rem)] p-2">
            {chats.length ? (
              <CommandGroup heading="Recent chats">
                {chats.slice(0, 4).map((row) => (
                  <Menu key={row.id} items={menuOf(`/chat/${encodeURIComponent(row.id)}`)}>
<CommandItem value={`chat ${row.id}`} onSelect={() => go(`/chat/${encodeURIComponent(row.id)}`)}>
                    <Icons.Chat />
                    <span className="truncate">{row.name}</span>
                  </CommandItem>
</Menu>
                ))}
              </CommandGroup>
            ) : null}
            <CommandGroup heading="Apps">
              {apps.slice(0, 6).map(({ href, label, Icon }) => (
                <Menu key={href} items={menuOf(href)}>
<CommandItem value={`app ${href}`} onSelect={() => go(href)}>
                  <span data-app-art data-app={label.toLowerCase().replace(/\s+/g, "-")} className="grid size-4 place-items-center">
                    <Icon />
                  </span>
                  {label}
                </CommandItem>
</Menu>
              ))}
            </CommandGroup>
          </CommandList>
        ) : (
          <CommandList className="max-h-[min(60vh,32rem)] p-2">
            <CommandGroup heading="Ask">
              <CommandItem value="ask" onSelect={() => go(`${askHref(words)}&send=1`)}>
                <Icons.Chat />
                <span className="truncate">Ask Vasishta “{words}”</span>
              </CommandItem>
            </CommandGroup>
            {apps.some((app) => has(app.label, words)) ? (
              <CommandGroup heading="Apps">
                {apps
                  .filter((app) => has(app.label, words))
                  .map(({ href, label, Icon }) => (
                    <Menu key={href} items={menuOf(href)}>
<CommandItem value={`app ${href}`} onSelect={() => go(href)}>
                      <span data-app-art data-app={label.toLowerCase().replace(/\s+/g, "-")} className="grid size-4 place-items-center">
                        <Icon />
                      </span>
                      {label}
                    </CommandItem>
</Menu>
                  ))}
              </CommandGroup>
            ) : null}
            {chats.some((row) => has(row.name, words)) ? (
              <CommandGroup heading="Chats">
                {chats
                  .filter((row) => has(row.name, words))
                  .slice(0, 5)
                  .map((row) => (
                    <Menu key={row.id} items={menuOf(`/chat/${encodeURIComponent(row.id)}`)}>
<CommandItem value={`chat ${row.id}`} onSelect={() => go(`/chat/${encodeURIComponent(row.id)}`)}>
                      <Icons.Chat />
                      <span className="truncate">{row.name}</span>
                    </CommandItem>
</Menu>
                  ))}
              </CommandGroup>
            ) : null}
            {services.length ? (
              <CommandGroup heading="Applications">
                {services.map((service) => (
                  <Menu key={service.name} items={menuOf(`/applications?service=${encodeURIComponent(service.name)}`)}>
                    <CommandItem value={`service ${service.name}`} onSelect={() => go(`/applications?service=${encodeURIComponent(service.name)}`)}>
                      <Mark slug={service.name} />
                      <span className="truncate">{service.name}</span>
                    </CommandItem>
                  </Menu>
                ))}
              </CommandGroup>
            ) : null}
            <CommandGroup heading={asking ? <span className="flex items-center gap-2">What services can do <Working /></span> : "What services can do"}>
              {hits.map((hit) => (
                <Menu key={hit.id} items={menuOf(docHref({ id: hit.id }))}>
<CommandItem value={`doc ${hit.id}`} onSelect={() => go(docHref({ id: hit.id }))} className="items-start">
                  <Mark slug={hit.service} className="mt-1" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-mono text-xs text-foreground">{hit.key}</span>
                    <span className="truncate text-xs text-muted-foreground">{hit.searchable}</span>
                  </span>
                </CommandItem>
</Menu>
              ))}
            </CommandGroup>
          </CommandList>
        )}
      </Command>
    </div>
  );
}
