"use client";

// Jarvis's heads-up display, while the palette is Jarvis (Settings › Appearance
// › Theme). Three layers, all aria-hidden and never in the way of a click:
//   the display (z -1, under every page): a hairline grid, the arc reactor
//     (a compass, segmented arcs, a turbine and a breathing core, each ring at
//     its own pace, leaning toward the pointer by its depth), a radar, a
//     telemetry column and a stream of hex down the right edge;
//   the cockpit (over everything, at the edges only): angled bezels in the
//     four corners, a notch at the top with the time and one at the foot;
//   the boot: when Jarvis is switched on (and once a visit), the reactor
//     draws itself in and three lines bring the systems online, then it fades.
// The telemetry is real, never invented: the time, the date, how long this
// visit has run, the pointer's place and the viewport. Under reduced motion
// (the system or Appearance › Reduce) nothing turns, scrolls or boots.
// Drawn by src/app/jarvis.css; the display face is loaded here.
import { Chakra_Petch } from "next/font/google";
import { useEffect, useRef, useState } from "react";
import { stillness } from "@/lib/appearance";
import { readPrefs, usePrefs } from "@/lib/prefs";

const display = Chakra_Petch({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--jarvis-display",
  display: "swap",
  preload: false,
});

/** The display face as a variable, for a page that draws Jarvis without it on (the Appearance preview). */
export const JARVIS_FACE = display.variable;

const BOOTED = "vasishta:jarvis-booted";

/** Ticks round a ring: `count` marks `length` long on a circle of radius `r`. */
function Ticks({
  r,
  count,
  length,
  className,
}: {
  r: number;
  count: number;
  length: number;
  className?: string;
}) {
  const step = (2 * Math.PI * r) / count;
  return (
    <circle
      r={r}
      className={className}
      strokeWidth={length}
      strokeDasharray={`1.5 ${step - 1.5}`}
      fill="none"
    />
  );
}

const point = (r: number, deg: number) => [
  r * Math.sin((deg * Math.PI) / 180),
  -r * Math.cos((deg * Math.PI) / 180),
];

/** An arc of a ring from one angle to another, in degrees from twelve o'clock. */
function Arc({
  r,
  from,
  to,
  className,
  dash,
}: {
  r: number;
  from: number;
  to: number;
  className?: string;
  dash?: string;
}) {
  const [x1, y1] = point(r, from).map((n) => n.toFixed(2));
  const [x2, y2] = point(r, to).map((n) => n.toFixed(2));
  return (
    <path
      d={`M${x1} ${y1}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`}
      className={className}
      strokeDasharray={dash}
      fill="none"
    />
  );
}

/** An unseen circle the size of the reactor, so a spinning group's box is centred on the core
 *  and it turns about its middle (transform-box: fill-box), whatever arcs it holds. */
const Anchor = () => <circle r={499} fill="none" stroke="none" data-anchor />;

/** The turbine: ten blades round the core. */
const BLADES = Array.from({ length: 10 }, (_, i) => i * 36);
/** The compass's bearings, every 30°. */
const BEARINGS = Array.from({ length: 12 }, (_, i) => i * 30);

/** A fixed stream of hex, the same on every render (a small seeded generator, not Math.random). */
const STREAM = (() => {
  let seed = 0x5eed;
  const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
  return Array.from({ length: 48 }, () =>
    Array.from({ length: 4 }, () =>
      (next() % 0xffff).toString(16).toUpperCase().padStart(4, "0"),
    ).join(" "),
  );
})();

/** The telemetry column's bars: their resting heights, in percent. */
const BARS = [62, 38, 84, 51, 70, 29, 93, 46, 58, 77, 34, 66];

const pad = (n: number) => String(n).padStart(2, "0");

/** The reactor, drawn once and used by the display and the boot alike. */
function Reactor({ boot = false }: { boot?: boolean }) {
  return (
    <svg
      viewBox="-500 -500 1000 1000"
      data-hud="reactor"
      data-boot={boot ? "" : undefined}
    >
      <defs>
        <radialGradient id={boot ? "boot-core" : "hud-core"}>
          <stop offset="0" stopColor="#bff1ff" stopOpacity="0.95" />
          <stop
            offset="0.25"
            stopColor="var(--jarvis-cyan)"
            stopOpacity="0.6"
          />
          <stop
            offset="0.6"
            stopColor="var(--jarvis-cyan)"
            stopOpacity="0.12"
          />
          <stop offset="1" stopColor="var(--jarvis-cyan)" stopOpacity="0" />
        </radialGradient>
        <linearGradient
          id={boot ? "boot-sweep" : "hud-sweep"}
          x1="0"
          y1="0"
          x2="1"
          y2="0"
        >
          <stop offset="0" stopColor="var(--jarvis-cyan)" stopOpacity="0" />
          <stop offset="1" stopColor="var(--jarvis-cyan)" stopOpacity="0.28" />
        </linearGradient>
      </defs>
      <g data-depth="3">
        <g data-spin="slow">
          <Anchor />
          <Ticks
            r={480}
            count={180}
            length={8}
            className="hud-line hud-faint"
          />
          <Ticks r={480} count={36} length={18} className="hud-line" />
          {BEARINGS.map((deg) => {
            const [x, y] = point(440, deg);
            return (
              <text
                key={deg}
                x={x}
                y={y}
                className="hud-text"
                textAnchor="middle"
                dominantBaseline="middle"
                transform={`rotate(${deg} ${x} ${y})`}
              >
                {String(deg).padStart(3, "0")}
              </text>
            );
          })}
        </g>
      </g>
      <g data-depth="2">
        <circle r={410} className="hud-line hud-faint" fill="none" />
        <g data-spin="reverse">
          <Anchor />
          <Arc
            r={385}
            from={-70}
            to={70}
            className="hud-line hud-bright hud-bar"
            dash="22 7"
          />
          <Arc
            r={385}
            from={110}
            to={160}
            className="hud-line hud-strong hud-bar"
            dash="22 7"
          />
          <Arc
            r={385}
            from={200}
            to={250}
            className="hud-line hud-strong hud-bar"
            dash="22 7"
          />
        </g>
        <g data-spin="sweep">
          <Anchor />
          <path
            d="M0 0L0 -405A405 405 0 0 1 286.4 -286.4Z"
            fill={`url(#${boot ? "boot-sweep" : "hud-sweep"})`}
          />
        </g>
        <g data-spin="mid">
          <Anchor />
          <Arc r={350} from={20} to={100} className="hud-line hud-strong" />
          <Arc r={350} from={200} to={280} className="hud-line hud-strong" />
          <Arc
            r={350}
            from={140}
            to={170}
            className="hud-line hud-bright hud-wide"
          />
        </g>
      </g>
      <g data-depth="1">
        <g data-spin="mid">
          <Anchor />
          <Ticks r={310} count={72} length={16} className="hud-line" />
        </g>
        <circle r={278} className="hud-line hud-faint" fill="none" />
        <g data-spin="fast">
          <Anchor />
          <Arc
            r={250}
            from={0}
            to={70}
            className="hud-line hud-bright hud-wide"
          />
          <Arc
            r={250}
            from={180}
            to={250}
            className="hud-line hud-bright hud-wide"
          />
          <Arc
            r={250}
            from={95}
            to={155}
            className="hud-line hud-faint hud-wide"
          />
        </g>
        <circle
          r={212}
          className="hud-line"
          fill="none"
          strokeDasharray="6 10"
        />
      </g>
      <g data-depth="0">
        <circle
          r={190}
          fill={`url(#${boot ? "boot-core" : "hud-core"})`}
          data-hud="core"
        />
        <g data-spin="turbine">
          <Anchor />
          {BLADES.map((deg) => (
            <path
              key={deg}
              d="M-16 -168L16 -168L26 -112L-26 -112Z"
              className="hud-blade"
              transform={`rotate(${deg})`}
            />
          ))}
        </g>
        <circle
          r={104}
          className="hud-line hud-bright"
          fill="none"
          strokeWidth={3}
        />
        <g data-spin="reverse">
          <Anchor />
          <Ticks
            r={80}
            count={12}
            length={20}
            className="hud-line hud-bright"
          />
        </g>
        <circle
          r={46}
          className="hud-line hud-bright"
          fill="none"
          strokeWidth={4}
        />
        <circle r={20} className="hud-dot" />
      </g>
    </svg>
  );
}

/** One cockpit corner: an angled bezel with a lit segment and a run of dashes. Drawn for the top left; CSS mirrors it. */
function Corner({ at }: { at: "tl" | "tr" | "bl" | "br" }) {
  return (
    <svg data-corner={at} viewBox="0 0 260 140" width="260" height="140">
      <path d="M4 136V40L40 4H256" className="frame-edge" />
      <path d="M12 120V46L46 12H180" className="frame-inner" />
      <path d="M4 40L40 4H120" className="frame-lit" />
      <path d="M190 12H252" className="frame-dash" />
      <path d="M12 128V132" className="frame-inner" />
      <rect x="54" y="20" width="10" height="4" className="frame-pip" />
      <rect x="68" y="20" width="10" height="4" className="frame-pip" />
      <rect
        x="82"
        y="20"
        width="10"
        height="4"
        className="frame-pip"
        data-blink
      />
    </svg>
  );
}

export function JarvisHud() {
  const { theme } = usePrefs();
  const on = theme.palette === "jarvis";
  const ref = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const date = useRef<HTMLSpanElement>(null);
  const uptime = useRef<HTMLSpanElement>(null);
  const coords = useRef<HTMLSpanElement>(null);
  const view = useRef<HTMLSpanElement>(null);
  const [boot, setBoot] = useState(false);
  // Whether Jarvis was on at the last look; null until the first, read from the stored choice.
  const was = useRef<boolean | null>(null);

  // The face's variable on <html>, so titles anywhere (dialogs portalled to the body too) can wear it.
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    root.classList.add(display.variable);
    return () => root.classList.remove(display.variable);
  }, [on]);

  // The boot: when Jarvis is switched on, or on the first page of a visit.
  useEffect(() => {
    const stored = readPrefs().theme.palette === "jarvis";
    if (was.current === null) was.current = stored;
    // Hydration draws the server's default first; that pass is not a switch.
    if (on !== stored) return;
    const switched = on && !was.current;
    was.current = on;
    if (!on || stillness()) return;
    let first = false;
    try {
      first = sessionStorage.getItem(BOOTED) === null;
      sessionStorage.setItem(BOOTED, "1");
    } catch {
      /* storage disabled: boot only on a switch */
    }
    if (!switched && !first) return;
    const start = window.setTimeout(() => setBoot(true), 0);
    const end = window.setTimeout(() => setBoot(false), 2800);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(end);
    };
  }, [on]);

  // The readouts: the time each second, written straight into their spans so nothing re-renders.
  useEffect(() => {
    if (!on) return;
    const began = Date.now();
    const tick = () => {
      const now = new Date();
      if (clock.current)
        clock.current.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
      if (date.current)
        date.current.textContent = now
          .toLocaleDateString(undefined, {
            weekday: "short",
            day: "2-digit",
            month: "short",
          })
          .toUpperCase();
      const s = Math.floor((Date.now() - began) / 1000);
      if (uptime.current)
        uptime.current.textContent = `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
      if (view.current)
        view.current.textContent = `${window.innerWidth}×${window.innerHeight}`;
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [on]);

  // The lean and the pointer's readout: its place as -1…1 on two variables, eased in CSS.
  useEffect(() => {
    const node = ref.current;
    if (!on || !node) return;
    let frame = 0;
    const move = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (coords.current)
          coords.current.textContent = `X ${String(event.clientX).padStart(4, "0")} · Y ${String(event.clientY).padStart(4, "0")}`;
        if (stillness()) return;
        node.style.setProperty(
          "--hud-x",
          ((event.clientX / window.innerWidth) * 2 - 1).toFixed(3),
        );
        node.style.setProperty(
          "--hud-y",
          ((event.clientY / window.innerHeight) * 2 - 1).toFixed(3),
        );
      });
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
    };
  }, [on]);

  if (!on) return null;
  return (
    <>
      <div ref={ref} aria-hidden data-jarvis-hud>
        <span data-hud="scan" />
        <Reactor />
        <div data-hud="radar">
          <span data-hud="radar-sweep" />
          <span data-hud="blip" style={{ left: "64%", top: "30%" }} />
          <span
            data-hud="blip"
            style={{ left: "28%", top: "62%", animationDelay: "1.4s" }}
          />
        </div>
        <div data-hud="telemetry">
          <p data-hud="label">Systems</p>
          <div data-hud="bars">
            {BARS.map((h, i) => (
              <span
                key={i}
                style={{ height: `${h}%`, animationDelay: `${-i * 0.37}s` }}
              />
            ))}
          </div>
          <p data-hud="label">Session</p>
          <p data-hud="value">
            <span ref={uptime}>00:00:00</span>
          </p>
          <p data-hud="label">Pointer</p>
          <p data-hud="value">
            <span ref={coords}>X 0000 · Y 0000</span>
          </p>
          <p data-hud="label">Display</p>
          <p data-hud="value">
            <span ref={view} />
          </p>
        </div>
        <div data-hud="stream">
          <div>
            {[...STREAM, ...STREAM].map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        </div>
      </div>

      <div aria-hidden data-jarvis-frame>
        <Corner at="tl" />
        <Corner at="tr" />
        <Corner at="bl" />
        <Corner at="br" />
        <div data-frame="top">
          <svg viewBox="0 0 420 34" preserveAspectRatio="none">
            <path d="M0 1H420L392 33H28Z" className="frame-notch" />
            <path d="M28 33H392" className="frame-lit" />
          </svg>
          <span data-frame="date" ref={date} />
          <span data-frame="clock" ref={clock} />
          <span data-frame="dots">
            <i />
            <i />
            <i />
          </span>
        </div>
        <div data-frame="foot">
          <svg viewBox="0 0 220 18" preserveAspectRatio="none">
            <path d="M0 17H220L204 1H16Z" className="frame-notch" />
            <path
              d="M92 12L102 6L112 12M108 12L118 6L128 12"
              className="frame-lit"
            />
          </svg>
        </div>
      </div>

      {boot ? (
        <div aria-hidden data-jarvis-boot>
          <Reactor boot />
          <div data-boot="lines">
            <p style={{ animationDelay: "0.3s" }}>Initializing display</p>
            <p style={{ animationDelay: "0.9s" }}>Calibrating sensors</p>
            <p style={{ animationDelay: "1.5s" }} data-boot="online">
              All systems online
            </p>
          </div>
        </div>
      ) : null}
    </>
  );
}
