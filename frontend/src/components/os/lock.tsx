"use client";

// The desktop's two doors. The lock screen covers the desktop (quick settings'
// Lock, or Super L): a large clock, the date, and what is waiting since you
// left, as unread notifications; a click or a key brings up the password, which
// signs in again through the agent's /login. The login screen is the same
// ground for a browser that is not signed in: the app's own sign-in form,
// which lands back on the desktop.
import { useEffect, useId, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { today } from "@/app/os/actions";
import type { NotificationRow } from "@/lib/agent";
import { Icons } from "@/lib/icons";
import { usePrefs } from "@/lib/prefs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SourceIcon } from "@/components/vasishta/notifications-console";
import { SignInFields } from "@/components/vasishta/sign-in";
import { useDesktopLook } from "./look";

// The lock and sign-in ground: the desktop's own wallpaper, blurred and dimmed under the system's
// ink, above every other layer (the banner, the switcher, menus, the agent's pointer).
const GROUND = "fixed inset-0 z-[70] flex flex-col items-center bg-background/70 text-foreground backdrop-blur-2xl";

export function LockScreen({ who, username, onUnlock }: { who: string | null; username: string | null; onUnlock: () => void }) {
  const [asking, setAsking] = useState(false);
  const [notes, setNotes] = useState<NotificationRow[]>([]);
  const [, startReading] = useTransition();

  useEffect(() => {
    // What was typed in stays behind the lock, so no key lands in it.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    startReading(async () => {
      const day = await today().catch(() => null);
      if (day) setNotes(day.notes.filter((n) => !n.read_at).slice(0, 3));
    });
    const wake = (event: KeyboardEvent) => {
      if (event.key !== "Escape") setAsking(true);
    };
    window.addEventListener("keydown", wake);
    return () => window.removeEventListener("keydown", wake);
  }, []);

  return (
    <div data-os-system className={GROUND} onClick={() => setAsking(true)} role="dialog" aria-label="Locked">
      {asking ? (
        <Unlock who={who} username={username} onUnlock={onUnlock} />
      ) : (
        <>
          <Time />
          {notes.length ? (
            <ul className="mt-12 flex w-96 max-w-[calc(100%-2rem)] flex-col gap-2">
              {notes.map((note) => (
                <li key={note.id} className="flex items-center gap-2 rounded-xl bg-card p-3 text-ui shadow-card">
                  <SourceIcon note={note} />
                  <span className="line-clamp-2">{note.message}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <span role="img" aria-label="Click or press any key to unlock" title="Click or press any key to unlock" className="absolute bottom-11 text-faint">
            <Icons.Locked />
          </span>
        </>
      )}
    </div>
  );
}

/** The password, for the user who locked; a new sign-in through the agent's /login, by their username. */
function Unlock({ who, username, onUnlock }: { who: string | null; username: string | null; onUnlock: () => void }) {
  const id = useId();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !username) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/agent/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    }).catch(() => null);
    setBusy(false);
    if (res?.ok) return onUnlock();
    setError("That password didn’t work. Try again.");
  };
  return (
    <Door who={who}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="flex w-72 flex-col gap-2">
        <Label htmlFor={id} className="sr-only">
          Password
        </Label>
        <div className="flex gap-2">
          <Input id={id} type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Button type="submit" disabled={busy || !password}>
            Unlock
          </Button>
        </div>
        {error ? <p role="alert" className="text-ui text-danger">{error}</p> : null}
      </form>
    </Door>
  );
}

/** The desktop for a browser that is not signed in: the app's sign-in form on the lock ground. */
export function LoginScreen({ unreachable }: { unreachable: string | null }) {
  useDesktopLook();
  const { theme } = usePrefs();
  return (
    <div data-os-desktop data-look={theme.look} className="fixed inset-0">
      <div data-os-system className={GROUND}>
        <Door who={null}>
          <div className="w-80">
            <SignInFields next="/os" unreachable={unreachable} />
          </div>
        </Door>
      </div>
    </div>
  );
}

function Door({ who, children }: { who: string | null; children: ReactNode }) {
  return (
    <div className="mt-[22vh] flex flex-col items-center gap-4">
      <span className="grid size-24 place-items-center rounded-full bg-secondary text-3xl font-semibold shadow-card" aria-hidden>
        {who ? who.slice(0, 1).toUpperCase() : <Icons.User className="size-10" />}
      </span>
      <span className="type-h2">{who ?? "Sign in"}</span>
      {children}
    </div>
  );
}

function Time() {
  const [time, date] = useSyncExternalStore(everyFewSeconds, now, () => "|").split("|");
  return (
    <>
      <span className="mt-[18vh] text-8xl font-medium tabular-nums">{time}</span>
      <span className="mt-2 text-lg text-muted-foreground">{date}</span>
    </>
  );
}

function everyFewSeconds(fn: () => void): () => void {
  const timer = setInterval(fn, 10_000);
  return () => clearInterval(timer);
}

function now(): string {
  const at = new Date();
  return `${at.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}|${at.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}`;
}
