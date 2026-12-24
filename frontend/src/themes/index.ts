// The desktop's themes, one folder each: its colours and rules (theme.css), its rings, and what the
// code has to know of it (theme.ts). One is worn at a time, named on the desktop as data-look
// (lib/prefs.ts Theme.look), and no theme reads another.
import type { ComponentType } from "react";
import type { SceneProps } from "./scene";
import { earth } from "./earth/theme";
import { vasishta } from "./vasishta/theme";

export type Look = {
  label: string;
  /** A scene of its own behind the desktop, told what is open and what the agent does (scene.ts). */
  Scene?: ComponentType<SceneProps>;
};

export const LOOKS = { vasishta, earth };
export type LookName = keyof typeof LOOKS;
export const LOOK_NAMES = Object.keys(LOOKS) as LookName[];
export const lookOf = (name: LookName): Look => LOOKS[name];
