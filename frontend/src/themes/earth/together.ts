// What the agent says belongs together (its gather tool), found among the open windows and the
// user's chats. The agent names things by their pointers.
import type { ChatRow } from "@/lib/agent";
import type { SceneWindow } from "../scene";

/** One thing found: a window by its key, or a chat by its id. */
export type Found = { kind: "window" | "chat"; id: string; name: string };

/** A chat with a window is that window. What nothing shows is left out. */
export function togetherOf(pointers: string[], windows: SceneWindow[], chats: ChatRow[]): Found[] {
  const found = pointers.flatMap((pointer): Found[] => {
    const window = windows.find(({ key, shows }) => pointer === `window#${key}` || pointer === shows);
    if (window) return [{ kind: "window", id: window.key, name: window.name }];
    const chat = chats.find(({ id }) => pointer === `chat#${id}`);
    return chat ? [{ kind: "chat", id: chat.id, name: chat.name }] : [];
  });
  return [...new Map(found.map((one) => [one.id, one])).values()];
}

/** The windows and chats whose names hold every word typed; none typed, nothing looked for. */
export function lookFor(typed: string, windows: SceneWindow[], chats: ChatRow[], most: number): Found[] | null {
  const words = typed.toLowerCase().split(" ").filter(Boolean);
  if (!words.length) return null;
  const all: Found[] = [...windows.map(({ key, name }): Found => ({ kind: "window", id: key, name })), ...chats.map(({ id, name }): Found => ({ kind: "chat", id, name }))];
  return all.filter(({ name }) => words.every((word) => name.toLowerCase().includes(word))).slice(0, most);
}
