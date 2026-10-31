"use client";

// The right-click items that go somewhere, and the menu a server-drawn list
// declares with them. A list rendered on the server cannot hand functions to
// <Menu>, so it names each item by where it goes instead: an address to open
// (here, or in a fresh window), text or a link to copy, or a draft to ask in a
// new chat; this side turns them into the menu's items. A client surface uses
// `copyLink` and `askHref` with <Menu> directly.
import type { ReactElement } from "react";
import { Menu, copyItem, type MenuItem } from "@/components/app/menu";
import { linkTo, useOpenHref } from "@/components/os/open";

export type LinkItem =
  | { label: string; open: string; fresh?: boolean; primary?: boolean }
  | { label: string; copy: string }
  | { label: string; link: string }
  | { label: string; ask: string }
  | "rule";

/** A new chat whose box holds `draft`, sent by no one: the desktop and the plain page both read it. */
export const askHref = (draft: string) => `/chat/new?draft=${encodeURIComponent(draft)}`;

/** Copies the absolute link to `href`, read when chosen (the origin is the browser's). */
export function copyLink(label: string, href: string): MenuItem {
  return { label, onSelect: () => (copyItem(label, linkTo(href), "link") as Exclude<MenuItem, "rule">).onSelect() };
}

export function LinkMenu({ items, label, children }: { items: LinkItem[]; label?: string; children: ReactElement }) {
  const open = useOpenHref();
  const menu = items.map((item): MenuItem => {
    if (item === "rule") return item;
    if ("copy" in item) return copyItem(item.label, item.copy);
    if ("link" in item) return copyLink(item.label, item.link);
    if ("ask" in item) return { label: item.label, onSelect: () => open(askHref(item.ask)) };
    return { label: item.label, primary: item.primary, onSelect: () => open(item.open, item.fresh) };
  });
  return (
    <Menu items={menu} label={label}>
      {children}
    </Menu>
  );
}
