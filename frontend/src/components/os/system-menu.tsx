"use client";

// The system menu, on the Vasishta mark at the top bar's left, as the Apple menu
// is on a Mac: About Vasishta first, then the system's own places (Settings,
// Appearance, the apps, the recent chats), the desktop's (the overview, closing
// every window), the ways to learn it (Help, the keyboard shortcuts), and last
// the ways to step away (Lock, Log out). Each row names its shortcut from the
// one list (lib/shortcuts.ts) when that shortcut is on.
import type { ChatRow } from "@/lib/agent";
import { Icons } from "@/lib/icons";
import { shortcutOn, SHORTCUTS, keysFor } from "@/lib/shortcuts";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { openShortcuts, useMac } from "@/components/vasishta/shortcuts-dialog";
import { useSignOut } from "./user-menu";

/** A shortcut's first keys, as this platform names them, when it's on. */
function Keys({ id, mac }: { id: string; mac: boolean }) {
  const shortcut = SHORTCUTS.find((s) => s.id === id);
  if (!shortcut || !shortcutOn(id)) return null;
  return <DropdownMenuShortcut>{keysFor(shortcut.keys[0]!, mac).join(mac ? "" : " ")}</DropdownMenuShortcut>;
}

export function SystemMenu({
  who,
  chats,
  onAbout,
  onOpen,
  onChat,
  onApps,
  onOverview,
  onCloseAll,
  onLock,
}: {
  who: string | null;
  chats: ChatRow[];
  onAbout: () => void;
  /** Open a page of the app as its window. */
  onOpen: (href: string) => void;
  /** Open a chat on the ground; null for a new one. */
  onChat: (id: string | null) => void;
  onApps: () => void;
  onOverview: () => void;
  onCloseAll: () => void;
  onLock: () => void;
}) {
  const mac = useMac();
  const signOut = useSignOut();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label="Vasishta menu" className="gap-2 rounded-lg px-2 font-semibold text-foreground data-[state=open]:bg-wash">
          <span aria-hidden className="grid size-[18px] place-items-center rounded-md bg-foreground">
            <span className="size-2 rounded-full border-2 border-background" />
          </span>
          <span className="max-md:hidden">Vasishta</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6} className="w-64">
        <DropdownMenuItem onSelect={onAbout}>
          <Icons.Rings />
          About Vasishta
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => onOpen("/admin/settings")}>
          <Icons.Settings />
          Settings…
          <Keys id="settings" mac={mac} />
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onOpen("/appearance")}>
          <Icons.Appearance />
          Appearance…
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onApps}>
          <Icons.AppGrid />
          Apps
          <Keys id="apps" mac={mac} />
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Icons.History />
            Recent chats
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-64">
            <DropdownMenuItem onSelect={() => onChat(null)}>
              <Icons.NewChat />
              New chat
              <Keys id="new-chat" mac={mac} />
            </DropdownMenuItem>
            {chats.length ? <DropdownMenuSeparator /> : null}
            {chats.slice(0, 8).map((row) => (
              <DropdownMenuItem key={row.id} onSelect={() => onChat(row.id)}>
                <span className="truncate">{row.name}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onOverview}>
          <Icons.Window />
          Overview
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onCloseAll}>
          <Icons.Close />
          Close all windows
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => onOpen("/help")}>
          <Icons.Help />
          Help
          <Keys id="help" mac={mac} />
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={openShortcuts}>
          <Icons.Keyboard />
          Keyboard shortcuts
          <Keys id="shortcuts" mac={mac} />
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onLock}>
          <Icons.Locked />
          Lock screen
          <Keys id="lock" mac={mac} />
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={signOut}>
          <Icons.SignOut />
          {who ? `Log out ${who}…` : "Log out…"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
