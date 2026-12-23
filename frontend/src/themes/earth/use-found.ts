// What stands in front instead of a view: what the user looks for by name, or what the agent
// brought together, once the user takes its offer.
import { useEffect, useMemo, useState } from "react";
import { serveGather } from "@/atty/gather";
import type { ChatRow } from "@/lib/agent";
import type { SceneWindow } from "../scene";
import { FOUND_MOST } from "./places";
import { lookFor, togetherOf, type Found } from "./together";

export function useFound(windows: SceneWindow[], chats: ChatRow[]) {
  const [typed, setTyped] = useState("");
  const [offered, setOffered] = useState<Found[] | null>(null);
  const [together, setTogether] = useState<Found[] | null>(null);
  const [shown, setShown] = useState<Found[]>([]);
  const front = useMemo(() => lookFor(typed, windows, chats, FOUND_MOST) ?? together, [typed, windows, chats, together]);
  // A card that was found stays on the page, so it can leave as it came.
  const fresh = front?.filter(({ id }) => !shown.some((one) => one.id === id)) ?? [];
  if (fresh.length) setShown([...shown, ...fresh]);

  useEffect(() => {
    serveGather((pointers) => {
      const all = togetherOf(pointers, windows, chats);
      if (all.length) setOffered(all);
      return all.map(({ name }) => name);
    });
    return () => serveGather(null);
  }, [windows, chats]);

  const clear = () => {
    setTyped("");
    setTogether(null);
  };
  const take = () => {
    setTogether(offered);
    setOffered(null);
  };
  return { typed, setTyped, offered, front, shown, clear, take };
}
