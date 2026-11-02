"use client";

// Settings › Appearance: the theme (Vasishta or Jarvis), light or dark and how
// much moves, for the whole app;
// then the desktop's look (Slate, Glass, Parchment), what sits behind it and
// its colour, the options a look has, and the interface face. It all lives in
// this browser (lib/prefs.ts), so a choice lands at once on every open page.
// Every swatch is drawn by the desktop's own rules (components/os/os.css, read
// off the same data attributes the desktop wears), so a swatch and the
// desktop can never disagree.
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "@/components/app/settings-section";
import { FACES, PIXEL_VARIABLE } from "@/components/os/look";
import { JARVIS_FACE } from "./jarvis-hud";
import { Icons } from "@/lib/icons";
import "./appearance-scene.css";
import { setPref, usePrefs, type Theme } from "@/lib/prefs";
import { PHOTOS, photoOf } from "@/lib/wallpapers";

/** A look to pick: the desktop's own, or Jarvis, which is the palette of the whole app
 *  (theme.palette) and so draws the desktop too. */
type LookChoice = Theme["look"] | "jarvis";

const LOOKS: { value: LookChoice; label: string; hint: string }[] = [
  { value: "minimal", label: "Minimal", hint: "A page and its words" },
  { value: "slate", label: "Slate", hint: "Solid and quiet" },
  { value: "glass", label: "Glass", hint: "Frosted over the background" },
  { value: "parchment", label: "Parchment", hint: "Paper by torchlight" },
  { value: "retro", label: "Retro", hint: "Old desktops in neon" },
  {
    value: "jarvis",
    label: "Jarvis",
    hint: "A heads-up display, the whole app",
  },
];

const BACKGROUNDS: { value: Theme["wallpaper"]; label: string }[] = [
  { value: "plain", label: "Plain" },
  { value: "mesh", label: "Mesh" },
  { value: "horizon", label: "Horizon" },
  { value: "grain", label: "Grain" },
  { value: "lines", label: "Lines" },
  { value: "grid", label: "Grid" },
];

const HUES: { value: Theme["hue"]; label: string }[] = [
  { value: "graphite", label: "Graphite" },
  { value: "ocean", label: "Ocean" },
  { value: "forest", label: "Forest" },
  { value: "plum", label: "Plum" },
  { value: "ember", label: "Ember" },
];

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
  disabled = false,
}: {
  value: V;
  choices: { value: V; label: string }[];
  onPick: (value: V) => void;
  disabled?: boolean;
}) {
  return (
    <span className="inline-flex gap-1 rounded-full bg-wash p-1">
      {choices.map((choice) => (
        <Button
          key={choice.value}
          variant="ghost"
          size="xs"
          role="radio"
          aria-checked={choice.value === value}
          disabled={disabled}
          onClick={() => onPick(choice.value)}
          className={cn(
            "rounded-full px-3",
            choice.value === value
              ? "bg-card font-semibold text-foreground shadow-card hover:bg-card"
              : "text-muted-foreground",
          )}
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

/** A small desktop drawn in a choice: the bar, the dock, the greeting, the composer and a
 *  window, in real words, so the look, the background, the colour, Glass's blur, the
 *  typeface and Retro's scanlines all show as they change (appearance-scene.css). Its
 *  sizes are in container units, so the same scene is the big preview and a Look's tile. */
function Scene({
  theme,
  look = theme.look,
  className,
}: {
  theme: Theme;
  look?: LookChoice;
  className?: string;
}) {
  return (
    <div
      aria-hidden
      data-os-swatch
      data-os-scene
      data-look={look}
      data-wallpaper={theme.wallpaper}
      data-hue={theme.hue}
      data-blur={theme.blur}
      data-scanlines={theme.scanlines}
      {...photoOf(theme.wallpaper, "small")}
      className={cn(
        "relative w-full overflow-hidden [container-type:inline-size]",
        FACES[theme.face].className,
        PIXEL_VARIABLE,
        JARVIS_FACE,
        className,
      )}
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
  // Glass over nothing is just grey: the first time it is chosen it brings a background along.
  // Jarvis is the whole app's palette: picking it keeps the desktop's own look underneath.
  const pickLook = (look: LookChoice) =>
    look === "jarvis"
      ? setPref("theme", { ...theme, palette: "jarvis" })
      : setPref("theme", {
          ...theme,
          palette: "vasishta",
          look,
          wallpaper:
            look === "glass" && theme.wallpaper === "plain"
              ? "mesh"
              : theme.wallpaper,
        });

  const jarvis = theme.palette === "jarvis";
  /** The look the desktop wears: Jarvis while it is the palette. */
  const shown: LookChoice = jarvis ? "jarvis" : theme.look;

  return (
    <>
      <SettingsSection
        level={3}
        id="mode"
        title="Mode"
        description={
          jarvis
            ? "Jarvis is always dark."
            : "Light or dark, everywhere in the app."
        }
      >
        <div className={STACK}>
          <Option id="theme-mode" label="Mode" quiet>
            <Words
              value={jarvis ? "dark" : theme.mode}
              onPick={set("mode")}
              disabled={jarvis}
              choices={[
                { value: "dark", label: "Dark" },
                { value: "light", label: "Light" },
                { value: "system", label: "System" },
              ]}
            />
          </Option>
        </div>
      </SettingsSection>

      <SettingsSection
        level={3}
        id="desktop"
        title="Desktop"
        description="How the desktop is drawn behind your chats and windows. Jarvis restyles the whole app."
      >
        <div className={STACK}>
          <div ref={previewRef}>
            <Scene
              theme={theme}
              look={shown}
              className="aspect-[16/7] rounded-lg border border-border"
            />
          </div>
          {away ? (
            <div
              aria-hidden
              className="rise fixed right-6 bottom-6 z-30 w-72 rounded-xl bg-popover p-2 shadow-raised ring-1 ring-border max-md:hidden"
            >
              <Scene
                theme={theme}
                look={shown}
                className="aspect-[16/9] rounded-lg"
              />
            </div>
          ) : null}
          <Option id="theme-look" label="Look">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {LOOKS.map((look) => (
                <Tile
                  key={look.value}
                  on={shown === look.value}
                  label={look.label}
                  onPick={() => pickLook(look.value)}
                >
                  {/* Each look as a small desktop in itself; Glass over a background even when yours is plain. */}
                  <Scene
                    theme={{
                      ...theme,
                      wallpaper:
                        look.value === "glass" && theme.wallpaper === "plain"
                          ? "mesh"
                          : theme.wallpaper,
                    }}
                    look={look.value}
                    className={cn(
                      "aspect-[16/10] rounded-md border border-border",
                      shown === look.value && RING,
                    )}
                  />
                  <span className="text-left text-ui">
                    <span className="block font-medium text-foreground">
                      {look.label}
                    </span>
                    <span className="block text-muted-foreground">
                      {look.hint}
                    </span>
                  </span>
                </Tile>
              ))}
            </div>
          </Option>

          {!jarvis && (theme.look === "slate" || theme.look === "glass") ? (
            <Option id="theme-background" label="Background">
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
                {[...BACKGROUNDS, ...PHOTOS].map((wall) => (
                  <Tile
                    key={wall.value}
                    on={theme.wallpaper === wall.value}
                    label={wall.label}
                    onPick={() => set("wallpaper")(wall.value)}
                  >
                    <span
                      data-os-swatch
                      data-look={theme.look}
                      data-wallpaper={wall.value}
                      data-hue={theme.hue}
                      {...photoOf(wall.value, "small")}
                      className={cn(
                        SWATCH,
                        theme.wallpaper === wall.value && RING,
                      )}
                    />
                    <span className="text-left text-ui text-muted-foreground">
                      {wall.label}
                    </span>
                  </Tile>
                ))}
              </div>
            </Option>
          ) : null}

          {!jarvis && (theme.look === "slate" || theme.look === "glass") ? (
            <Option
              id="theme-hue"
              label="Colour"
              description="The background draws in it, and windows, dialogs and menus take a touch of it."
            >
              <div className="flex flex-wrap gap-3">
                {HUES.map((hue) => (
                  <Tile
                    key={hue.value}
                    on={theme.hue === hue.value}
                    label={hue.label}
                    onPick={() => set("hue")(hue.value)}
                  >
                    <span className="flex items-center gap-2 pr-1">
                      <span
                        data-os-swatch
                        data-os-hue-chip
                        data-hue={hue.value}
                        className={cn(
                          "block size-8 rounded-full border border-border",
                          theme.hue === hue.value && RING,
                        )}
                      />
                      <span className="text-ui text-muted-foreground">
                        {hue.label}
                      </span>
                    </span>
                  </Tile>
                ))}
              </div>
            </Option>
          ) : null}

          {!jarvis && theme.look === "glass" ? (
            <>
              <Option
                id="theme-blur"
                label="Blur"
                description="How much the bars, the composer and windows blur what is behind them."
              >
                <Words
                  value={theme.blur}
                  onPick={set("blur")}
                  choices={[
                    { value: "light", label: "Light" },
                    { value: "medium", label: "Medium" },
                    { value: "heavy", label: "Heavy" },
                  ]}
                />
              </Option>
              <Option
                id="theme-contents"
                label="Window contents"
                description="Solid keeps a window's page opaque, for reading."
              >
                <Words
                  value={theme.contents}
                  onPick={set("contents")}
                  choices={[
                    { value: "glass", label: "Glass" },
                    { value: "solid", label: "Solid" },
                  ]}
                />
              </Option>
            </>
          ) : null}

          {!jarvis && theme.look === "parchment" ? (
            <Option
              id="theme-light"
              label="Light"
              description="A torch on the wall, a steady lamp, or plain daylight."
            >
              <Words
                value={theme.light}
                onPick={set("light")}
                choices={[
                  { value: "torch", label: "Torch" },
                  { value: "lamp", label: "Lamp" },
                  { value: "daylight", label: "Daylight" },
                ]}
              />
            </Option>
          ) : null}

          {!jarvis && theme.look === "retro" ? (
            <Option
              id="theme-scanlines"
              label="Scanlines"
              description="The faint lines of an old screen over everything."
            >
              <Words
                value={theme.scanlines}
                onPick={set("scanlines")}
                choices={[
                  { value: "on", label: "On" },
                  { value: "off", label: "Off" },
                ]}
              />
            </Option>
          ) : null}

          <Option
            id="theme-dock"
            label="Dock position"
            description="Where the dock sits on the desktop. On a phone it stays at the bottom."
          >
            <Words
              value={theme.dock ?? "left"}
              onPick={set("dock")}
              choices={[
                { value: "left", label: "Left" },
                { value: "bottom", label: "Bottom" },
                { value: "right", label: "Right" },
              ]}
            />
          </Option>

          <Option
            id="theme-dock-hide"
            label="Hide the dock"
            description="Slide it away until the pointer reaches its edge, so windows get the whole width. Tab still reaches it."
          >
            <Words
              value={theme.dockHide ?? "never"}
              onPick={set("dockHide")}
              choices={[
                { value: "never", label: "Always show" },
                { value: "auto", label: "Hide automatically" },
              ]}
            />
          </Option>

          <Option
            id="theme-face"
            label="Typeface"
            description="For menus, buttons and labels. Code keeps its mono."
          >
            {/* Sans first, then the serifs; each face is shown, and named, in itself. */}
            <div className="flex flex-col gap-4">
              {(["sans", "serif"] as const).map((kind) => (
                <div key={kind} className="flex flex-col gap-2">
                  <p className="text-xs text-muted-foreground">
                    {kind === "sans" ? "Sans serif" : "Serif"}
                  </p>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {(Object.keys(FACES) as Theme["face"][])
                      .filter((face) => FACES[face].kind === kind)
                      .map((face) => (
                        <Tile
                          key={face}
                          on={theme.face === face}
                          label={FACES[face].label}
                          onPick={() => set("face")(face)}
                        >
                          <span
                            className={cn(
                              "flex flex-col items-center gap-1 rounded-md border border-border py-2",
                              FACES[face].className,
                              theme.face === face &&
                                "border-foreground bg-wash",
                            )}
                          >
                            <span className="text-xl font-semibold text-foreground">
                              Aa
                            </span>
                            <span className="text-ui text-muted-foreground">
                              {FACES[face].label}
                            </span>
                          </span>
                        </Tile>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          </Option>
        </div>
      </SettingsSection>

      <SettingsSection
        level={3}
        id="motion"
        title="Motion"
        description="Reduce stills every animation, whatever the system says."
      >
        <div className={STACK}>
          <Option id="theme-motion" label="Motion" quiet>
            <Words
              value={theme.motion}
              onPick={set("motion")}
              choices={[
                { value: "system", label: "Follow the system" },
                { value: "reduce", label: "Reduce" },
              ]}
            />
          </Option>
        </div>
      </SettingsSection>
    </>
  );
}
