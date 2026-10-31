"use client";

// With the Desktop setting on (lib/prefs), a chat opens on the desktop: the
// new chat at /os, a kept one at /os?chat=<id>. Its run review stays a page.
// Off, the chat pages are as they always were.
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { usePrefs } from "@/lib/prefs";
import { chatHref } from "./links";

export function DesktopDoor() {
  const { desktop } = usePrefs();
  const path = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (!desktop || !path.startsWith("/chat") || path.endsWith("/review")) return;
    const chat = path === "/chat" || path === "/chat/new" ? null : decodeURIComponent(path.slice("/chat/".length));
    router.replace(chatHref(chat, window.location.hash));
  }, [desktop, path, router]);
  return null;
}
