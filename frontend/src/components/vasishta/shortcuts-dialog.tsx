"use client";

// The Keyboard shortcuts sheet (Ctrl / or ⌘ /, or "See all" in Settings): every
// shortcut from lib/shortcuts.ts by group, its keys as this platform names
// them, a search over the names and keys, and the ones turned off marked Off.
// Any part of the app opens it with openShortcuts(); it is mounted once.
import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { usePrefs } from "@/lib/prefs";
import { SHORTCUTS, keysFor, type ShortcutGroup } from "@/lib/shortcuts";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";

const OPEN = "vasishta:shortcuts";

/** Open the sheet from anywhere. */
export function openShortcuts(): void {
  window.dispatchEvent(new Event(OPEN));
}

const never = () => () => {};
/** A Mac names the modifier ⌘; read once on the client, Ctrl in the server's HTML. */
export function useMac(): boolean {
  return useSyncExternalStore(
    never,
    () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent),
    () => false,
  );
}

/** One way to press it, as key caps. */
export function Keys({ keys, mac }: { keys: string[]; mac: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      {keysFor(keys, mac).map((k) => (
        <Kbd key={k}>{k}</Kbd>
      ))}
    </span>
  );
}

const GROUPS: ShortcutGroup[] = ["General", "Apps", "Desktop"];

export function ShortcutsDialog() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { shortcuts } = usePrefs();
  const mac = useMac();

  useEffect(() => {
    const show = () => {
      setQuery("");
      setOpen(true);
    };
    window.addEventListener(OPEN, show);
    return () => window.removeEventListener(OPEN, show);
  }, []);

  const words = query.trim().toLowerCase();
  const shown = SHORTCUTS.filter((s) => !words || `${s.label} ${s.keys.map((k) => keysFor(k, mac).join(" ")).join(" ")}`.toLowerCase().includes(words));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="flex max-h-[min(80vh,44rem)] flex-col gap-4 sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription className={cn(shortcuts.on && "sr-only")}>
            {shortcuts.on ? "Every shortcut, and the keys that press it." : "Shortcuts are off. Turn them on in Settings."}
          </DialogDescription>
        </DialogHeader>
        <span className="relative">
          <Icons.Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
          <Input aria-label="Search shortcuts" placeholder="Search shortcuts" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
        </span>
        <div className="-mx-6 min-h-0 flex-1 overflow-y-auto px-6">
          {shown.length ? null : <p className="py-6 text-center text-ui text-muted-foreground">No shortcut matches.</p>}
          {GROUPS.map((group) => {
            const rows = shown.filter((s) => s.group === group);
            if (!rows.length) return null;
            return (
              <section key={group} className="pb-4">
                <h3 className="pb-1 text-ui font-medium text-foreground">{group}</h3>
                <ul>
                  {rows.map((s) => {
                    const off = !shortcuts.on || shortcuts.off.includes(s.id);
                    return (
                      <li key={s.id} className="flex min-h-11 items-center justify-between gap-4 border-b border-border-muted py-2 last:border-0">
                        <span className={cn("text-ui", off ? "text-muted-foreground" : "text-foreground")}>
                          {s.label}
                          {s.where === "desktop" ? <span className="text-muted-foreground"> · desktop</span> : null}
                        </span>
                        <span className="flex shrink-0 flex-wrap items-center justify-end gap-2 text-xs text-muted-foreground">
                          {off ? <span>Off</span> : null}
                          {s.keys.map((k, i) => (
                            <span key={i} className={cn("flex items-center gap-2", off && "opacity-60")}>
                              {i ? <span>or</span> : null}
                              <Keys keys={k} mac={mac} />
                            </span>
                          ))}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
        <p className="text-ui text-muted-foreground">
          Turn shortcuts on or off in{" "}
          <Link href="/admin/settings#shortcuts" onClick={() => setOpen(false)} className="text-foreground underline underline-offset-4">
            Settings
          </Link>
          .
        </p>
      </DialogContent>
    </Dialog>
  );
}
