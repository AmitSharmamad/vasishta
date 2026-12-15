// Windows side by side beside the chat, for a theme that tiles them (themes Look.tiles): the chat
// keeps the left of the desktop, the windows share the rest, one under another up to three and in two
// columns from four, the last one taking the whole row when it stands alone in it. `taken` is the
// width something on the right already has (the agent's pane, the stage).
import type { CSSProperties } from "react";

/** The part of the free width the chat keeps, so its box stays comfortable to write in. */
const CHAT = 0.4;

/** Where the chat ends, from the desktop's right edge. */
export const chatRoom = (taken: string): string => `calc(${taken} + (100% - ${taken}) * ${1 - CHAT})`;

/** The place of one window among `count`, 8px apart. */
export function tileAt(index: number, count: number, taken: string): CSSProperties {
  const columns = count > 3 ? 2 : 1;
  const rows = Math.ceil(count / columns);
  const row = Math.floor(index / columns);
  const alone = index === count - 1 && index % columns === 0;
  const width = (1 - CHAT) / (alone ? 1 : columns);
  return {
    left: `calc((100% - ${taken}) * ${CHAT + ((1 - CHAT) / columns) * (index % columns)} + 4px)`,
    width: `calc((100% - ${taken}) * ${width} - 8px)`,
    top: `calc(100% * ${row / rows} + 4px)`,
    height: `calc(100% / ${rows} - 8px)`,
  };
}
