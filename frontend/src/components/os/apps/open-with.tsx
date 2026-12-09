"use client";

// Open with, the one way a file's right-click names every app that opens it:
// the desktop's (media.ts openers, from what registry.ts declares) and then
// the installed packages', each opening the file in its app's window. The
// Library builds its own file menu around it; a chat's file chips and tiles
// wear FileMenu, the chat's click first, then Open with.
import type { ReactElement } from "react";
import type { AppRow } from "@/lib/agent";
import { Menu, type MenuItem } from "@/components/app/menu";
import { useOpenHref } from "../open";
import { appHref, openers, opensIt } from "./media";

/** A file as Open with reads it: where it is kept, its name and its type. */
export type Openable = { path: string; name: string; content_type: string };

/** A package's window on this file: the file in the address, as media.ts appHref writes it. */
export const packageHref = (app: AppRow, f: Openable) =>
  `/apps/${encodeURIComponent(app.name)}?item=${encodeURIComponent(JSON.stringify({ path: f.path, name: f.name, content_type: f.content_type }))}`;

/** The installed package a file opens in by default, by what its manifest says. */
export const packageFor = (apps: AppRow[], f: Openable) => apps.find((app) => opensIt({ opens: app.default_for }, f));

/** Open with as a menu item holding every app that opens the file; nothing when none does. */
export function useOpenWith(apps: AppRow[] = []): (f: Openable) => MenuItem[] {
  const go = useOpenHref();
  return (f) => {
    const items: MenuItem[] = [
      ...openers(f).map(({ app, view }): MenuItem => ({ label: app.name, onSelect: () => go(appHref(view, { type: view, props: { path: f.path, name: f.name } })) })),
      ...apps.filter((a) => opensIt(a, f)).map((a): MenuItem => ({ label: a.name, onSelect: () => go(packageHref(a, f)) })),
    ];
    return items.length ? [{ label: "Open with", items }] : [];
  };
}

/** A chat's file: its click's own action first, then Open with. */
export function FileMenu({ file, onOpen, children }: { file: Openable; onOpen?: () => void; children: ReactElement }) {
  const openWith = useOpenWith();
  const items: MenuItem[] = [...(onOpen ? [{ label: "Open beside the chat", primary: true, onSelect: onOpen }] : []), ...openWith(file)];
  if (!items.length) return children;
  return (
    <Menu label={file.name} items={items}>
      {children}
    </Menu>
  );
}
