// The sky and the flight, made once for a desk and let go with it. The sky's code comes after the
// desktop has: until it is drawn, and on a machine that cannot draw it, the theme's picture stands there.
import { useEffect, useRef, useState, type RefObject } from "react";
import { stillness } from "@/lib/appearance";
import { flightOn, type Flight, type Told } from "./flight";
import type { Size } from "./places";

/** How often the Earth is drawn again while nothing moves, so its day and night keep to the clock. */
const MINUTE = 60_000;

export function useSky(desk: RefObject<HTMLElement | null>, canvas: RefObject<HTMLCanvasElement | null>, told: Told, onSize: (size: Size) => void) {
  const flight = useRef<Flight | null>(null);
  const [drawn, setDrawn] = useState(false);
  const latest = useRef(told);
  useEffect(() => {
    latest.current = told;
    flight.current?.tell(told, stillness());
  }, [told]);
  useEffect(() => {
    const at = desk.current;
    if (!at) return;
    const flying = flightOn(at, latest.current);
    flight.current = flying;
    let gone = false;
    const watch = new ResizeObserver(() => {
      onSize({ width: at.clientWidth, height: at.clientHeight });
      flying.size();
    });
    watch.observe(at);
    const clock = setInterval(flying.redraw, MINUTE);
    const draw = async () => {
      const { skyOn } = await import("./sky/sky");
      if (gone || !canvas.current) return;
      const sky = await skyOn(canvas.current);
      if (gone) return sky.end();
      flying.give(sky);
      setDrawn(true);
    };
    draw().catch(() => setDrawn(false));
    return () => {
      gone = true;
      clearInterval(clock);
      watch.disconnect();
      flying.end();
      flight.current = null;
    };
  }, [desk, canvas, onSize]);
  return { flight, drawn };
}
