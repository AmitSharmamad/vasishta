// What a theme is given when it draws a scene of its own behind the desktop, as Earth does
// (earth/scene.tsx). The desktop says what is open and what the agent does; the scene says how it
// looks, and answers with where the user went.
import type { RefObject } from "react";
import type { ChatRow } from "@/lib/agent";

/** Whether the agent works in a thing, or waits on the user in it. */
export type Doing = "working" | "waiting" | null;

/** One open window. */
export type SceneWindow = { key: string; name: string; app: string; space: number; hidden: boolean; shows: string | null };

/** One workspace, by its number. */
export type SceneSpace = { n: number; doing: Doing };

/** A chat whose turn runs, by its hash; `windowed` when a window or the desktop shows it. */
export type SceneChat = { hash: string; asked: string; doing: Doing; windowed: boolean };

export type SceneProps = {
  /** What holds the desktop's chat and its windows. */
  desk: RefObject<HTMLDivElement | null>;
  /** Room in the bar for the scene's own buttons. */
  bar: HTMLElement | null;
  /** A photograph the user picked lies over it, until they step back. */
  covered: boolean;
  /** Counts each time the user went somewhere on the desktop: a scene that is stepped back comes home. */
  arrivals: number;
  windows: SceneWindow[];
  spaces: SceneSpace[];
  /** The workspace in view. */
  space: number;
  running: SceneChat[];
  chats: ChatRow[];
  onSpace: (n: number) => void;
  onWindow: (key: string) => void;
  onOpen: (href: string) => void;
};
