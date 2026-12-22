"use client";

// Who is signed in, at the top bar's right end, and the menu it opens: their
// name, Settings, Lock (lock.tsx) and Log out, each once on the desktop. Log out ends the token on the agent's
// server, which clears its cookie, so the front page with its sign-in is the
// next thing the browser sees; quick settings' Log out is this same one.
import { useRouter } from "next/navigation";
import { Icons } from "@/lib/icons";
import { SIGNS_IN } from "@/lib/shortcuts";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { forgetDesktop } from "./saved-desktop";

/** End the session on the agent's server and go to the front page. */
export function useSignOut(): () => Promise<void> {
  const router = useRouter();
  return async () => {
    await fetch("/api/agent/logout", { method: "POST" }).catch(() => {});
    forgetDesktop();
    router.replace("/");
    router.refresh();
  };
}

export function UserMenu({ who, onLock, onSettings }: { who: string | null; onLock: () => void; onSettings: () => void }) {
  const signOut = useSignOut();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={who ? `${who}, account` : "Account"} className="rounded-full data-[state=open]:bg-wash">
          {/* Who is signed in, as an initial; until the name arrives, the person glyph, never a "?". */}
          <span className="grid size-6 place-items-center rounded-full bg-secondary text-xs font-semibold" aria-hidden>
            {who ? who.slice(0, 1).toUpperCase() : <Icons.User className="size-3.5" />}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel className="truncate">{who ?? "Signed in"}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onSettings}>
          <Icons.Settings />
          Settings
        </DropdownMenuItem>
        {SIGNS_IN ? (
          <>
            <DropdownMenuItem onSelect={onLock}>
              <Icons.Locked />
              Lock
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={signOut}>
              <Icons.SignOut />
              Log out
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
