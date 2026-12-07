// The desktop's end of the agent's mouse and keyboard tools (vasishta/computer_use):
// this page asks the server for the next act, lands it, and answers with the screen
// after it, one at a time. One page of a user listens: the last that asked. A page
// that was told another listens stops, and asks again when the user comes back to it.
import { useEffect } from "react";
import { act, screen } from "./act";
import type { Act } from "./land";

const ACTS = "/api/agent/desktop/acts";
/** How long before asking again a server that did not answer, as one that restarts. */
const AGAIN_MS = 3000;
/** Another page of the user's desktop listens now. */
const ELSEWHERE = 409;
const SIGNED_OUT = 401;

type Mouse = { action: "move" | "click" | "double_click" | "right_click"; x: number; y: number } | { action: "scroll"; x: number; y: number; scroll_y: number };
type Keyboard = { text: string; keys: string[] };
type Asked = { id: string; call: Mouse | Keyboard };

/** The tool's call as the act the page lands. */
function actOf(call: Mouse | Keyboard): Act {
  if ("action" in call) return call.action === "scroll" ? { kind: "scroll", x: call.x, y: call.y, scroll_y: call.scroll_y } : { kind: call.action, x: call.x, y: call.y };
  return call.keys.length ? { kind: "key", keys: call.text ? [...call.keys, call.text] : call.keys } : { kind: "type", text: call.text };
}

async function answer({ id, call }: Asked): Promise<void> {
  const landed = await act(actOf(call));
  const body = JSON.stringify({ landed: landed && landed.name, ...(await screen()) });
  await fetch(`${ACTS}/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body });
}

async function listen(signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    const res = await fetch(ACTS, { signal }).catch(() => null);
    if (res?.status === SIGNED_OUT || (res?.status === ELSEWHERE && !document.hasFocus())) return;
    const asked = res?.ok ? ((await res.json().catch(() => null)) as Asked | null) : null;
    if (asked) await answer(asked).catch(() => null);
    else if (!res?.ok) await new Promise((resolve) => setTimeout(resolve, AGAIN_MS));
  }
}

/** While the desktop shows, the agent's acts land on it. */
export function useActs(): void {
  useEffect(() => {
    const gone = new AbortController();
    let listening = false;
    const start = () => {
      if (listening || gone.signal.aborted) return;
      listening = true;
      void listen(gone.signal).finally(() => {
        listening = false;
      });
    };
    start();
    window.addEventListener("focus", start, { signal: gone.signal });
    return () => gone.abort();
  }, []);
}
