"use client";

// The right-click menu, the one owner of it: a surface wraps its element in
// <Menu items={…}> and only declares the list. The same list opens on a right
// click, a long press, Shift F10 or the Menu key. Every list keeps one order:
// the bold first item does what a left click does, then Open, Copy and Act,
// and the one destructive item last, in red, asking first when it says so.
// The browser keeps its own menu over fields, editable text, players and any
// selection; nested menus need nothing, the innermost one opens. An item that
// holds `items` opens them as a submenu beside it.
import { useState, type ReactElement } from "react";
import { toast } from "sonner";
import type { IconType } from "@/lib/icons";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

export type MenuItem =
  | {
      label: string;
      onSelect: () => void;
      Icon?: IconType;
      keys?: string;
      /** The left click's own action, drawn bold; the first item. */
      primary?: boolean;
      /** The destructive item, last and red. */
      danger?: boolean;
      /** Asks this before it runs, as "Forget this memory?". */
      confirm?: { title: string; body: string };
    }
  | { label: string; Icon?: IconType; items: MenuItem[] }
  | "rule";

/** Where the browser's own menu wins: fields, editable text, players, a selection. */
const NATIVE = "input, textarea, select, [contenteditable=''], [contenteditable='true'], video, audio, iframe, [data-native-menu]";

function keepsNative(target: EventTarget | null, only?: (target: Element) => boolean) {
  if (window.getSelection()?.toString() || !(target instanceof Element)) return true;
  return target.closest(NATIVE) !== null || (only !== undefined && !only(target));
}

/** An item that copies `text` and says so. */
export function copyItem(label: string, text: string, what = label.startsWith("Copy ") ? label.slice("Copy ".length) : label): Extract<MenuItem, { onSelect: () => void }> {
  return {
    label,
    onSelect: () =>
      void navigator.clipboard
        .writeText(text)
        .then(() => toast.success(`${what[0]!.toUpperCase()}${what.slice(1)} copied`))
        .catch(() => toast.error("Couldn't copy — the clipboard was refused")),
  };
}

export function Menu({
  items,
  children,
  label,
  only,
}: {
  items: MenuItem[];
  children: ReactElement;
  label?: string;
  /** Where on the element the menu opens; elsewhere the browser's own. */
  only?: (target: Element) => boolean;
}) {
  const [native, setNative] = useState(false);
  const [asking, setAsking] = useState<Extract<MenuItem, { onSelect: () => void }> | null>(null);
  // Rules only between items: none leading, trailing or doubled when a list drops a row.
  const shown = items.filter((item, i) => item !== "rule" || (i > 0 && i < items.length - 1 && items[i - 1] !== "rule"));
  if (shown.length === 0) return children;
  return (
    <>
      <ContextMenu modal={false}>
        <ContextMenuTrigger
          asChild
          disabled={native}
          // Decided before the menu event: a right button or a touch going down, a key that opens menus.
          onPointerDownCapture={(e) => setNative(keepsNative(e.target, only))}
          onKeyDownCapture={(e) => (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) && setNative(keepsNative(e.target, only))}
        >
          {children}
        </ContextMenuTrigger>
        <ContextMenuContent aria-label={label} className="w-60 rounded-xl p-2 shadow-raised">
          <MenuRows items={shown} onAsk={setAsking} />
        </ContextMenuContent>
      </ContextMenu>
      <AlertDialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        {asking?.confirm ? (
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{asking.confirm.title}</AlertDialogTitle>
              <AlertDialogDescription>{asking.confirm.body}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => asking.onSelect()}>
                {asking.label.endsWith("…") ? asking.label.slice(0, -1) : asking.label}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        ) : null}
      </AlertDialog>
    </>
  );
}

/** The rows of a menu, a submenu for an item that holds `items`. */
function MenuRows({ items, onAsk }: { items: MenuItem[]; onAsk: (item: Extract<MenuItem, { onSelect: () => void }>) => void }) {
  return items.map((item, i) =>
    item === "rule" ? (
      <ContextMenuSeparator key={`rule-${i}`} />
    ) : "items" in item ? (
      <ContextMenuSub key={item.label}>
        <ContextMenuSubTrigger className="h-8 gap-2 px-2 text-ui">
          {item.Icon ? <item.Icon /> : null}
          <span className="flex-1 truncate">{item.label}</span>
        </ContextMenuSubTrigger>
        <ContextMenuSubContent className="w-52 rounded-xl p-2 shadow-raised">
          <MenuRows items={item.items} onAsk={onAsk} />
        </ContextMenuSubContent>
      </ContextMenuSub>
    ) : (
      <ContextMenuItem
        key={item.label}
        variant={item.danger ? "destructive" : "default"}
        onSelect={() => (item.confirm ? onAsk(item) : item.onSelect())}
        className={cn("h-8 gap-2 px-2 text-ui", item.primary && "font-semibold")}
      >
        {item.Icon ? <item.Icon /> : null}
        <span className="flex-1 truncate">{item.label}</span>
        {item.keys ? <ContextMenuShortcut className="font-mono">{item.keys}</ContextMenuShortcut> : null}
      </ContextMenuItem>
    ),
  );
}
