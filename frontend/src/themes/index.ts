// The desktop's themes, one folder each: its colours and rules (theme.css), its rings, and what the
// code has to know of it (theme.ts). One is worn at a time, named on the desktop as data-look
// (lib/prefs.ts Theme.look), and no theme reads another.
import type { ComponentType } from "react";
import type { IconType } from "@/lib/icons";
import type { SceneProps } from "./scene";
import { adwaita } from "./adwaita/theme";
import { breeze } from "./breeze/theme";
import { catppuccin } from "./catppuccin/theme";
import { earth } from "./earth/theme";
import { gruvbox } from "./gruvbox/theme";
import { nord } from "./nord/theme";
import { vasishta } from "./vasishta/theme";
import { yaru } from "./yaru/theme";

export type Look = {
  label: string;
  /** Where the apps stand from a tablet up (base.css): in the bar along the top, in the same bar
   *  along the foot, floating at the foot, or down the left edge. */
  bar: "top" | "foot" | "dash" | "left";
  /** The class that carries its own face's variable; without one it wears a face the desktop has (look.ts). */
  font?: string;
  /** Its windows stand side by side beside the chat instead of floating. */
  tiles?: boolean;
  /** A scene of its own behind the desktop, told what is open and what the agent does (scene.ts). */
  Scene?: ComponentType<SceneProps>;
  /** Its own glyphs on a window's buttons. */
  controls?: { Minimise: IconType; Maximise: IconType; Restore: IconType };
};

export const LOOKS = { vasishta, adwaita, yaru, breeze, nord, catppuccin, gruvbox, earth };
export type LookName = keyof typeof LOOKS;
export const LOOK_NAMES = Object.keys(LOOKS) as LookName[];
export const lookOf = (name: LookName): Look => LOOKS[name];
