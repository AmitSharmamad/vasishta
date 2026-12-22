"use client";

// Settings › General › Keyboard shortcuts: all of them on or off, then each one,
// by group, its keys beside its switch, from the one list (lib/shortcuts.ts).
// It lives in this browser (lib/prefs.ts), and the handlers ask at every key
// press, so a switch lands at once. The way out of a menu (Esc) is always on.
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { setPref, usePrefs } from "@/lib/prefs";
import { SHORTCUTS, type ShortcutGroup } from "@/lib/shortcuts";
import { Keys, openShortcuts, useMac } from "./shortcuts-dialog";

const GROUPS: ShortcutGroup[] = ["General", "Apps", "Desktop"];

export function ShortcutPrefs() {
  const { shortcuts } = usePrefs();
  const mac = useMac();
  const set = (id: string, on: boolean) =>
    setPref("shortcuts", { ...shortcuts, off: on ? shortcuts.off.filter((x) => x !== id) : [...shortcuts.off, id] });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4" title="Esc always closes what’s open">
        <div className="min-w-0">
          <Label htmlFor="shortcuts-on">Keyboard shortcuts</Label>
          <p id="shortcuts-on-hint" className="sr-only text-ui text-muted-foreground [@media(hover:none)]:not-sr-only [@media(hover:none)]:mt-1">
            Open apps and pages from the keyboard. Esc always closes what’s open.
          </p>
        </div>
        <Switch
          id="shortcuts-on"
          checked={shortcuts.on}
          onCheckedChange={(on) => setPref("shortcuts", { ...shortcuts, on })}
          aria-describedby="shortcuts-on-hint"
        />
      </div>

      {GROUPS.map((group) => (
        <section key={group} className="flex flex-col">
          <h4 className="type-h4 pb-1">{group}</h4>
          {SHORTCUTS.filter((s) => s.group === group).map((s) => {
            const id = `shortcut-${s.id}`;
            return (
              <div key={s.id} className="flex min-h-12 items-center justify-between gap-4 border-b border-border-muted py-2 last:border-0">
                <Label htmlFor={id} className={shortcuts.on ? "font-normal" : "font-normal text-muted-foreground"}>
                  {s.label}
                  {s.where === "desktop" ? <span className="text-muted-foreground"> · desktop</span> : null}
                </Label>
                <span className="flex shrink-0 items-center gap-4">
                  <span className="flex flex-wrap items-center justify-end gap-2 text-xs text-muted-foreground">
                    {s.keys.map((k, i) => (
                      <span key={i} className="flex items-center gap-2">
                        {i ? <span>or</span> : null}
                        <Keys keys={k} mac={mac} />
                      </span>
                    ))}
                  </span>
                  {s.fixed ? (
                    <span className="min-w-8 text-right text-xs text-muted-foreground">Always</span>
                  ) : (
                    <Switch
                      id={id}
                      checked={shortcuts.on && !shortcuts.off.includes(s.id)}
                      disabled={!shortcuts.on}
                      onCheckedChange={(on) => set(s.id, on)}
                    />
                  )}
                </span>
              </div>
            );
          })}
        </section>
      ))}

      <Button variant="outline" size="sm" onClick={openShortcuts} className="self-start">
        See all shortcuts
      </Button>
    </div>
  );
}
