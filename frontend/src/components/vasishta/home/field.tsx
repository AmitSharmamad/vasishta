// The depth behind the hero: Vasishta's rings, the anatomy as a mark. Each
// ring turns on its own at its own pace, and a call or two rides each one, so
// the page breathes while the run in front plays. Purely a picture: hidden
// from a screen reader, still under reduced motion (landing.css).
const RINGS = [
  { r: 300, dash: "2 10", s: 140, dir: 1, dots: [0, 160] },
  { r: 232, dash: "1 7", s: 110, dir: -1, dots: [70] },
  { r: 166, dash: "3 9", s: 80, dir: 1, dots: [200, 20] },
  { r: 100, dash: "1 5", s: 60, dir: -1, dots: [120] },
];

export function Field({ className }: { className?: string }) {
  return (
    <svg viewBox="-320 -320 640 640" className={className} aria-hidden focusable="false">
      {RINGS.map((ring) => (
        <g key={ring.r} className="field-ring" style={{ animationDuration: `${ring.s}s`, animationDirection: ring.dir > 0 ? "normal" : "reverse" }}>
          <circle r={ring.r} fill="none" stroke="var(--color-line)" strokeOpacity={0.9} strokeDasharray={ring.dash} vectorEffect="non-scaling-stroke" />
          {ring.dots.map((deg) => {
            const a = (deg * Math.PI) / 180;
            return <circle key={deg} cx={ring.r * Math.cos(a)} cy={ring.r * Math.sin(a)} r={2.5} fill="var(--color-ink)" fillOpacity={0.8} />;
          })}
        </g>
      ))}
      <circle r={34} fill="none" stroke="var(--color-line)" strokeOpacity={0.7} />
      <circle r={6} fill="var(--color-ink)" className="field-core" />
    </svg>
  );
}
