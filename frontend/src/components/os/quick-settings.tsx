"use client";

// The top bar's right corner and the menu it opens: who is signed in, with
// Settings, Lock (lock.tsx) and Log out; then tiles for what you reach for mid-chat (the
// permission mode, the model, whether thinking, tool calls and the agent's
// view show, and the desktop itself), all the same preferences the composer
// and Settings set (lib/prefs), so a change here shows there at once; then how
// the services stand. Turning the desktop off goes back to the chat page.
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { standing } from "@/app/os/actions";
import { Icons, type IconType } from "@/lib/icons";
import { PERMISSION_FACE } from "@/lib/permission";
import { setPref, usePrefs } from "@/lib/prefs";
import { cn } from "@/lib/utils";
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ModelPicker } from "@/components/chat/model-picker";
import type { ModelChoices } from "@/components/chat/console";
import { useSignOut } from "./user-menu";

export function QuickSettings({
  chat,
  who,
  models,
  onOpen,
  onLock,
}: {
  chat: string | null;
  /** Who is signed in, as the agent's /me names them. */
  who: string | null;
  models: ModelChoices | null;
  onOpen: (href: string) => void;
  onLock: () => void;
}) {
  const router = useRouter();
  const prefs = usePrefs();
  const [services, setServices] = useState<{ ready: number; needs: string[] } | null>(null);
  const [reading, startReading] = useTransition();

  const read = (open: boolean) => {
    if (open) startReading(async () => setServices(await standing()));
  };
  const signOut = useSignOut();
  const leave = () => {
    setPref("desktop", false);
    router.push(chat ? `/chat/${encodeURIComponent(chat)}` : "/chat/new");
  };
  const mode = PERMISSION_FACE[prefs.permissionMode];

  return (
    <Popover onOpenChange={read}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="xs" className="rounded-full px-3 data-[state=open]:bg-wash">
          <Icons.Permission />
          {mode.label}
          <Icons.ChevronDown />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="flex w-96 flex-col gap-3 rounded-xl p-3.5 shadow-raised max-md:w-[calc(100vw-1rem)]">
        <header className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-full bg-secondary text-ui font-semibold" aria-hidden>
            {(who ?? "?").slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1 truncate font-semibold">{who ?? "…"}</span>
          <Button variant="ghost" size="icon" aria-label="Settings" onClick={() => onOpen("/admin/settings")} className="rounded-full bg-secondary">
            <Icons.Settings />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Lock" onClick={onLock} className="rounded-full bg-secondary">
            <Icons.Locked />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Log out" onClick={signOut} className="rounded-full bg-secondary">
            <Icons.SignOut />
          </Button>
        </header>

        <div className="grid grid-cols-2 gap-2">
          <Tile
            Icon={Icons.Permission}
            label={mode.label}
            hint={mode.hint}
            on={prefs.permissionMode !== "manual"}
            onClick={() => setPref("permissionMode", prefs.permissionMode === "manual" ? "auto" : "manual")}
          />
          <div className="flex h-12 items-center gap-2 rounded-full bg-secondary pr-1 pl-3.5">
            <Icons.Model className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              {models ? (
                <ModelPicker models={models} value={prefs.model} onChange={(spec) => setPref("model", spec)} disabled={false} />
              ) : (
                <span className="text-ui text-muted-foreground">Model</span>
              )}
            </span>
          </div>
          <Tile Icon={Icons.Thinking} label="Thinking" hint={prefs.showThinking ? "Shown" : "Hidden"} on={prefs.showThinking} onClick={() => setPref("showThinking", !prefs.showThinking)} />
          <Tile Icon={Icons.Tools} label="Tool calls" hint={prefs.showTools ? "Shown" : "Hidden"} on={prefs.showTools} onClick={() => setPref("showTools", !prefs.showTools)} />
          <Tile
            Icon={Icons.Agent}
            label="Agent view"
            hint={prefs.view === "agent" ? "Raw calls" : "Off"}
            on={prefs.view === "agent"}
            onClick={() => setPref("view", prefs.view === "agent" ? "human" : "agent")}
          />
          <Tile Icon={Icons.Stage} label="Desktop" hint="On" on onClick={leave} />
        </div>

        <Panel>
          <span className="flex items-center justify-between text-xs text-faint">
            Services
            {reading ? <Working /> : null}
          </span>
          {services ? (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ui">
              <span className="flex items-center gap-1.5">
                <Icons.Check className="size-3.5 text-success" />
                {services.ready} ready
              </span>
              {services.needs.length ? (
                <a href="/services" target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1.5 text-warning hover:underline">
                  <Icons.NeedsYou className="size-3.5 shrink-0" />
                  <span className="truncate">{services.needs.join(", ")} {services.needs.length === 1 ? "needs" : "need"} you</span>
                </a>
              ) : null}
            </span>
          ) : null}
        </Panel>
      </PopoverContent>
    </Popover>
  );
}

/** One quick switch: a pill, white when on, with what it is and how it stands. */
function Tile({ Icon, label, hint, on, onClick }: { Icon: IconType; label: string; hint: string; on: boolean; onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "h-12 justify-start gap-2.5 rounded-full px-3.5 text-left",
        on ? "bg-foreground text-background hover:bg-foreground/90 hover:text-background" : "bg-secondary hover:bg-secondary/80",
      )}
    >
      <Icon className="size-4 shrink-0" />
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate text-ui font-semibold">{label}</span>
        <span className="truncate text-xs opacity-70">{hint}</span>
      </span>
    </Button>
  );
}

function Panel({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-1.5 rounded-lg bg-card p-2.5 shadow-card">{children}</div>;
}
