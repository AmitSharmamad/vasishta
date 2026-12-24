// The chats that run now. The server sends its list as a turn begins, but a new chat is not in it until its
// first step is saved, and the desktop then knows nothing of it for that whole turn. So while you look
// from outside, the list is read again every few seconds, and what the desktop has missed is added.
import { useEffect, useMemo, useState } from "react";
import { listProcesses } from "@/lib/agent-stream";
import { hashOf } from "@/lib/chat-stream";
import type { SceneChat } from "../scene";

const AGAIN_MS = 2500;
const NONE: SceneChat[] = [];

/** The list as it is at this moment; the stream is left once it has told it. */
async function listNow(signal: AbortSignal): Promise<SceneChat[]> {
  const enough = new AbortController();
  try {
    for await (const rows of listProcesses(AbortSignal.any([signal, enough.signal]))) {
      return rows.map((row): SceneChat => ({ hash: hashOf(row.chat), asked: row.asked, doing: "working", windowed: true }));
    }
    return NONE;
  } finally {
    enough.abort();
  }
}

const same = (a: SceneChat[], b: SceneChat[]) => a.map(({ hash }) => hash).join() === b.map(({ hash }) => hash).join();

/** What the desktop tells, and the chats it has missed. */
export function useRunningNow(told: SceneChat[], out: boolean): SceneChat[] {
  const [read, setRead] = useState(NONE);
  useEffect(() => {
    if (!out) return;
    const gone = new AbortController();
    const look = () => void listNow(gone.signal).then((all) => !gone.signal.aborted && setRead((was) => (same(was, all) ? was : all))).catch(() => {});
    look();
    const again = setInterval(look, AGAIN_MS);
    return () => {
      clearInterval(again);
      gone.abort();
    };
  }, [out]);
  const known = told.map(({ hash }) => hash).join();
  return useMemo(() => {
    const missed = out ? read.filter(({ hash }) => !known.split(",").includes(hash)) : NONE;
    return missed.length ? [...told, ...missed] : told;
  }, [told, known, read, out]);
}
