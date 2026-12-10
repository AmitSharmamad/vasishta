"use client";

// The shortcuts that work on every page (lib/shortcuts.ts, `where: "app"`),
// bound once on window: Settings, New chat, the Keyboard shortcuts sheet and
// Help. The desktop binds its own (components/os/desktop.tsx). Each is asked
// at the key press whether it's on, so Settings › Keyboard shortcuts lands at
// once. Help lives on the desktop: from anywhere else F1 opens the desktop with
// Help in front. Browsers that keep a chord for themselves never deliver it.
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { shortcutFor } from "@/lib/shortcuts";
import { openShortcuts, ShortcutsDialog } from "./shortcuts-dialog";

export function Shortcuts() {
  const router = useRouter();
  const path = usePathname() ?? "/";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const shortcut = shortcutFor(e, "app");
      if (!shortcut) return;
      // On the desktop, Settings, New chat and Help open there, as windows or a fresh chat (desktop.tsx).
      if (path.startsWith("/os") && shortcut.id !== "shortcuts") return;
      e.preventDefault();
      if (shortcut.id === "settings") router.push("/admin/settings");
      else if (shortcut.id === "new-chat") router.push("/chat/new");
      else if (shortcut.id === "shortcuts") openShortcuts();
      else if (shortcut.id === "help") router.push("/os?open=/manual");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, path]);

  return <ShortcutsDialog />;
}
