// The house, loaded the first time you step into it, and let go with the desk.
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Flight } from "../flight";
import { homeNow } from "../where";
import type { House } from "./house";

/** How often the sun moves on. */
const MINUTE = 60_000;

export type Opening = "closed" | "opening" | "open" | "failed";

export function useHouse(flight: RefObject<Flight | null>, canvas: RefObject<HTMLCanvasElement | null>) {
  const [house, setHouse] = useState<House | null>(null);
  const [opening, setOpening] = useState<Opening>("closed");
  const gone = useRef(false);
  const wake = useCallback(() => flight.current?.redraw(), [flight]);

  /** Loads the house; answers whether there is one. */
  const open = useCallback(async (): Promise<boolean> => {
    setOpening("opening");
    try {
      const { houseOn } = await import("./house");
      const made = await houseOn(canvas.current!, homeNow(new Date()), wake);
      if (gone.current) {
        made.end();
        return false;
      }
      flight.current?.giveHouse(made, canvas.current);
      setHouse(made);
      setOpening("open");
      return true;
    } catch {
      setOpening("failed");
      return false;
    }
  }, [canvas, flight, wake]);

  useEffect(() => {
    if (!house) return;
    const minute = setInterval(house.clock, MINUTE);
    return () => {
      clearInterval(minute);
      house.end();
    };
  }, [house]);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  return { house, opening, open, wake };
}
