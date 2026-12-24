// What each running chat's light is at, read again a few times a second while you are in the house: a call
// lasts as long as an eye needs, not only as long as it took (calls.ts).
import { useEffect, useMemo, useRef, useState } from "react";
import type { SceneProps } from "../../scene";
import type { Call } from "../calls";
import { waitsIn } from "../use-standing";
import { errandsOf, type Errand, type Standing } from "./errands";
import { APPS_MOST } from "./plan";

const AGAIN_MS = 200;
const same = (a: Errand[], b: Errand[]) => JSON.stringify(a) === JSON.stringify(b);

export function useErrands(calls: Call[], running: SceneProps["running"], windows: SceneProps["windows"], screens: number[], services: string[], waiting: boolean, on: boolean) {
  const standing = useMemo((): Standing => {
    // A chat's own desktop is the one its window or its work stands in; the first otherwise.
    const spaceOf = (chat: string) => windows.find(({ shows }) => shows === `chat#${chat}`)?.space ?? windows.find(({ space }) => space !== 1)?.space ?? 1;
    return {
      waiting,
      running,
      waits: waitsIn(running),
      screenOf: (chat) => {
        const at = screens.indexOf(spaceOf(chat));
        return at < 0 ? null : at;
      },
      boxOf: (service) => {
        const at = services.indexOf(service);
        return at < 0 ? null : APPS_MOST + at;
      },
    };
  }, [running, windows, screens, services, waiting]);
  const [errands, setErrands] = useState<Errand[]>([]);
  const latest = useRef({ calls, standing });
  useEffect(() => {
    latest.current = { calls, standing };
  });
  useEffect(() => {
    if (!on) return;
    const again = setInterval(() => {
      const now = errandsOf(latest.current.calls, latest.current.standing, performance.now());
      setErrands((was) => (same(was, now) ? was : now));
    }, AGAIN_MS);
    return () => clearInterval(again);
  }, [on]);
  return errands;
}
