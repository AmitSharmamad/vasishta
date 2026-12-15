"use client";

// Settings › Appearance: the desktop's theme; light or dark and how much moves,
// for the whole app; then what sits behind the desktop, the rings or a photograph. It all lives in
// this browser (lib/prefs.ts), so a choice lands at once on every open page.
// Every swatch is drawn by the desktop's own rules (src/themes and
// components/os/os.css, read off the same data attributes the desktop wears), so a
// swatch and the desktop can never disagree.
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "@/components/app/settings-section";
import { POINTER_SIZES } from "@/components/os/cursors";
import { SEGMENTED, segment } from "@/components/app/segmented";
import { ARCH_VARIABLE } from "@/components/os/look";
import { LOOK_NAMES, lookOf } from "@/themes";
import { Icons } from "@/lib/icons";
import "./appearance-scene.css";
import { toast } from "sonner";
import { PREF_DEFAULTS, setPref, usePrefs, type Theme } from "@/lib/prefs";
import { PHOTOS, photoOf } from "@/lib/wallpapers";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";

/** What can sit behind the desktop: the rings drawn for it, then the photographs. */
const BACKGROUNDS: { value: Theme["wallpaper"]; label: string }[] = [{ value: "rings", label: "Rings" }, ...PHOTOS];

/** A row of the card: what it sets, then its choices. */
function Option({
  id,
  label,
  description,
  quiet = false,
  children,
}: {
  id: string;
  label: string;
  description?: string;
  quiet?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-3">
      <div className={cn("min-w-0", quiet && "sr-only")}>
        <p id={id} className="text-ui font-medium text-foreground">
          {label}
        </p>
        {description ? (
          <p className="mt-1 text-ui text-muted-foreground">{description}</p>
        ) : null}
      </div>
      <div role="radiogroup" aria-labelledby={id}>
        {children}
      </div>
    </div>
  );
}

/** Pick one of a few words, as a segmented row. */
function Words<V extends string>({
  value,
  choices,
  onPick,
}: {
  value: V;
  choices: { value: V; label: string }[];
  onPick: (value: V) => void;
}) {
  return (
    <span className={SEGMENTED}>
      {choices.map((choice) => (
        <Button
          key={choice.value}
          variant="ghost"
          size="xs"
          role="radio"
          aria-checked={choice.value === value}
          onClick={() => onPick(choice.value)}
          className={segment(choice.value === value)}
        >
          {choice.label}
        </Button>
      ))}
    </span>
  );
}

/** A picture to pick, ringed when chosen. */
function Tile({
  on,
  label,
  onPick,
  children,
}: {
  on: boolean;
  label: string;
  onPick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      variant="ghost"
      role="radio"
      aria-checked={on}
      aria-label={label}
      onClick={onPick}
      className="h-auto min-w-0 flex-col items-stretch gap-2 p-0 font-normal hover:bg-transparent"
    >
      {children}
    </Button>
  );
}

const SWATCH = "block aspect-[16/10] w-full rounded-md border border-border";
const RING = "ring-2 ring-foreground ring-offset-2 ring-offset-background";
/** The settings of a section stand on the page itself, one under another: no box around a switch. */
const STACK = "flex flex-col gap-8";

/** A small desktop drawn in the choice: the bar, the greeting, the composer and a window, in
 *  real words, over the background (appearance-scene.css). Its sizes are in container units. */
function Scene({ theme, className }: { theme: Theme; className?: string }) {
  const look = lookOf(theme.look);
  return (
    <div
      aria-hidden
      data-os-swatch
      data-os-scene
      data-look={theme.look}
      data-bar={look.bar}
      {...photoOf(theme.wallpaper, "small")}
      className={cn("relative w-full overflow-hidden [container-type:inline-size]", ARCH_VARIABLE, look.font, className)}
    >
      <div
        data-part="bar"
        className="absolute inset-x-0 top-0 flex h-[9%] items-center gap-[1.6cqw] px-[2cqw] text-[1.6cqw]"
      >
        <span data-pixel className="font-semibold">
          Vasishta
        </span>
        <span data-ink="dim">Chat · New chat</span>
        <span data-ink="dim" className="ml-auto">
          Search or ask
        </span>
      </div>
      {/* Each glyph names its size: inside a Tile (a Button) an unsized icon is forced to 16px. */}
      <div
        data-part="dock"
        className="absolute top-[28%] left-[1.5%] flex h-[46%] w-[4.6%] flex-col items-center justify-evenly rounded-[1cqw]"
      >
        <Icons.Chat className="size-[2cqw]" />
        <Icons.Library className="size-[2cqw]" />
        <Icons.Bash className="size-[2cqw]" />
        <Icons.AppGrid className="size-[2cqw]" />
      </div>
      <div className="absolute top-[28%] left-[10%] w-[42%]">
        <p
          data-face-prose
          data-glow
          className="text-[2.6cqw] leading-tight font-semibold"
        >
          Good evening. What should we do?
        </p>
        <p data-ink="dim" className="mt-[0.8cqw] text-[1.5cqw]">
          Ask in plain words.
        </p>
      </div>
      <div
        data-part="composer"
        className="absolute top-[58%] left-[10%] flex h-[13%] w-[40%] items-center rounded-[1cqw] px-[1.6cqw] text-[1.5cqw]"
      >
        <span data-ink="dim">Ask anything</span>
      </div>
      <div
        data-part="window"
        className="absolute top-[17%] right-[3%] h-[74%] w-[40%] overflow-hidden rounded-[1.2cqw] shadow-raised"
      >
        <div
          data-part="titlebar"
          className="flex h-[17%] items-center justify-center text-[1.5cqw] font-semibold"
        >
          <span data-pixel>Memories</span>
        </div>
        {["Prefers dark mode", "Works in Amsterdam", "Ships on Fridays"].map(
          (line) => (
            <div
              key={line}
              data-face-ui
              className="flex items-center gap-[1cqw] px-[2cqw] py-[1.2cqw] text-[1.5cqw]"
            >
              <Icons.Memory className="size-[1.8cqw]" />
              <span>{line}</span>
            </div>
          ),
        )}
      </div>
    </div>
  );
}

/** While the big preview is scrolled out of view, a small one keeps the choice in sight. */
function useAway(): [React.RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [away, setAway] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    // Away once less than 40% of it shows above the fold, under the page's sticky header.
    const watch = new IntersectionObserver(
      ([entry]) =>
        setAway(
          entry!.intersectionRatio < 0.4 && entry!.boundingClientRect.top < 0,
        ),
      {
        threshold: [0, 0.4, 1],
        rootMargin: "-64px 0px 0px 0px",
      },
    );
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  return [ref, away];
}

export function ThemePrefs() {
  const { theme } = usePrefs();
  const [previewRef, away] = useAway();
  const set =
    <K extends keyof Theme>(key: K) =>
    (value: Theme[K]) =>
      setPref("theme", { ...theme, [key]: value });

  return (
    <>
      <SettingsSection level={3} id="theme" title="Theme" description="How the desktop looks: its colours, its bar and its windows.">
        <Option id="theme-look" label="Theme" quiet>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {LOOK_NAMES.map((look) => (
              // A theme comes with its own rings behind it; a photograph can be picked again below.
              <Tile key={look} on={theme.look === look} label={lookOf(look).label} onPick={() => setPref("theme", { ...theme, look, wallpaper: "rings" })}>
                <Scene theme={{ ...theme, look, wallpaper: "rings" }} className={cn(SWATCH, theme.look === look && RING)} />
                <span className="text-left text-ui text-muted-foreground">{lookOf(look).label}</span>
              </Tile>
            ))}
          </div>
        </Option>
      </SettingsSection>

      <SettingsSection level={3} id="mode" title="Mode" description="Light or dark, everywhere in the app.">
        <div className={STACK}>
          <Option id="theme-mode" label="Mode" quiet>
            <Words
              value={theme.mode}
              onPick={set("mode")}
              choices={[
                { value: "dark", label: "Dark" },
                { value: "light", label: "Light" },
                { value: "system", label: "System" },
              ]}
            />
          </Option>
        </div>
      </SettingsSection>

      <SettingsSection level={3} id="background" title="Background" description="What sits behind the chat and your windows.">
        <div className={STACK}>
          <div ref={previewRef}>
            <Scene theme={theme} className="aspect-[16/7] rounded-lg border border-border" />
          </div>
          {away ? (
            <div
              aria-hidden
              className="rise fixed right-6 bottom-6 z-30 w-72 rounded-xl bg-popover p-2 shadow-raised ring-1 ring-border max-md:hidden"
            >
              <Scene theme={theme} className="aspect-[16/9] rounded-lg" />
            </div>
          ) : null}
          <Option id="theme-background" label="Background" quiet>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
              {BACKGROUNDS.map((wall) => (
                <Tile key={wall.value} on={theme.wallpaper === wall.value} label={wall.label} onPick={() => set("wallpaper")(wall.value)}>
                  <span
                    data-os-swatch
                    data-look={theme.look}
                    {...photoOf(wall.value, "small")}
                    className={cn(SWATCH, theme.wallpaper === wall.value && RING)}
                  />
                  <span className="text-left text-ui text-muted-foreground">{wall.label}</span>
                </Tile>
              ))}
            </div>
          </Option>
        </div>
      </SettingsSection>

      <SettingsSection level={3} id="pointer" title="Pointer" description="How large the pointer is drawn.">
        <div className={STACK}>
          <Option id="theme-pointer" label="Pointer size" quiet>
            <Words
              value={theme.pointer}
              onPick={set("pointer")}
              choices={POINTER_SIZES.map((size) => ({ value: size, label: `${size} px` }))}
            />
          </Option>
        </div>
      </SettingsSection>

      <SettingsSection level={3} id="sound" title="Sound">
        <div className={STACK}>
          <SwitchRow
            id="theme-sounds"
            label="Typing and click sounds"
            description="A mechanical keyboard's blue switch click as you type, the same for every key, and a click as you press the mouse."
            checked={theme.sounds}
            onChange={set("sounds")}
          />
          <Option id="theme-keys" label="Key sound">
            <Words
              value={theme.keys}
              onPick={set("keys")}
              choices={[
                { value: "synthesised", label: "Synthesised" },
                { value: "recorded", label: "Recorded blue switch" },
              ]}
            />
          </Option>
          <div className="grid gap-3">
            <Label id="theme-volume" className="text-ui font-medium text-foreground">
              Volume
            </Label>
            <div className="flex items-center gap-3">
              <Slider
                aria-labelledby="theme-volume"
                min={0}
                max={1}
                step={0.05}
                value={[theme.volume]}
                onValueChange={([value]) => set("volume")(value!)}
                className="max-w-xs"
              />
              <span className="w-10 text-right text-ui text-muted-foreground tabular-nums">{Math.round(theme.volume * 100)}%</span>
            </div>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection level={3} id="motion" title="Motion">
        <SwitchRow
          id="theme-motion"
          label="Reduce motion"
          description="Still every animation, whatever the system says. Off follows the system."
          checked={theme.motion === "reduce"}
          onChange={(on) => set("motion")(on ? "reduce" : "system")}
        />
      </SettingsSection>

      <SettingsSection level={3} id="reset" title="Reset" description="Back to every default on this page.">
        <Button
          variant="outline"
          className="self-start"
          onClick={() => {
            const before = theme;
            setPref("theme", { ...PREF_DEFAULTS.theme });
            // Undo, not a confirm: the reset is harmless and one click puts everything back.
            toast("Appearance is back to its defaults.", { action: { label: "Undo", onClick: () => setPref("theme", before) } });
          }}
        >
          Reset to defaults
        </Button>
      </SettingsSection>
    </>
  );
}

/** An on or off setting, as settings lay them out everywhere: what it is and what it does on the
 *  left, the switch on the right. One pattern for every yes-or-no choice, so on is always the same side. */
function SwitchRow({
  id,
  label,
  description,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-6">
      <div className="min-w-0">
        <Label htmlFor={id} className="text-ui font-medium text-foreground">
          {label}
        </Label>
        {description ? (
          <p id={`${id}-about`} className="mt-1 text-ui text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} aria-describedby={description ? `${id}-about` : undefined} className="mt-1" />
    </div>
  );
}
