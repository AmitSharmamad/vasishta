"use client";

// The two charts of json-render's own demo catalog, vendored: BarGraph and
// LineGraph from vercel-labs/json-render, apps/web/lib/render/registry.tsx
// (Apache License 2.0, Copyright Vercel, Inc.). Kept as they wrote them — a
// single series of {label, value}, bars as flex columns, the line as one
// smooth SVG path with its area — with three changes only: pixel text sizes
// go through the type scale (`text-xs`), the gradient id comes from React's
// useId so server and client agree, and the mark colours read our tokens
// (one dim tone for every bar, the largest in ink so the eye lands on it —
// one series is one colour; never the brand).
import { useId } from "react";

export type Point = { label: string; value: number };

export function BarGraph({ title, data }: { title?: string | null; data: Point[] }) {
  const maxValue = Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="space-y-3">
      {title ? <div className="text-sm font-medium text-foreground">{title}</div> : null}
      <div className="flex items-end gap-2" style={{ height: 160 }}>
        {data.map((d, i) => (
          <div key={i} className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5">
            <div className="text-xs font-medium text-muted-foreground tabular-nums">{d.value}</div>
            <div className="flex w-full flex-1 items-end">
              <div
                className={`w-full ${d.value === maxValue ? "bg-foreground" : "bg-dim"} rounded-t-md transition-all group-hover:opacity-80`}
                style={{ height: `${(d.value / maxValue) * 100}%`, minHeight: 4 }}
              />
            </div>
            <div className="w-full truncate text-center text-xs text-muted-foreground">{d.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function LineGraph({ title, data }: { title?: string | null; data: Point[] }) {
  const gradientId = useId();
  const maxValue = Math.max(...data.map((d) => d.value));
  const minValue = Math.min(...data.map((d) => d.value));
  const range = maxValue - minValue || 1;

  const width = 300;
  const height = 140;
  const padding = { top: 12, right: 12, bottom: 12, left: 12 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  const points = data.map((d, i) => {
    const x = padding.left + (data.length > 1 ? (i / (data.length - 1)) * chartWidth : chartWidth / 2);
    const y = padding.top + chartHeight - ((d.value - minValue) / range) * chartHeight;
    return { x, y, ...d };
  });

  // Build smooth cubic bezier curve through points
  let smoothPath = "";
  let areaPath = "";
  if (points.length > 1) {
    const first = points[0]!;
    const last = points[points.length - 1]!;
    smoothPath = `M ${first.x} ${first.y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const curr = points[i]!;
      const next = points[i + 1]!;
      const cpx = (curr.x + next.x) / 2;
      smoothPath += ` C ${cpx} ${curr.y}, ${cpx} ${next.y}, ${next.x} ${next.y}`;
    }
    const bottomY = height - padding.bottom;
    areaPath = `${smoothPath} L ${last.x} ${bottomY} L ${first.x} ${bottomY} Z`;
  } else if (points.length === 1) {
    const only = points[0]!;
    smoothPath = `M ${only.x} ${only.y}`;
  }

  return (
    <div className="space-y-3">
      {title ? <div className="text-sm font-medium text-foreground">{title}</div> : null}
      <div className="relative" style={{ height: 160 }}>
        <svg viewBox={`0 0 ${width} ${height}`} className="h-full w-full" preserveAspectRatio="none">
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.15" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => (
            <line
              key={frac}
              x1={padding.left}
              y1={padding.top + chartHeight * frac}
              x2={width - padding.right}
              y2={padding.top + chartHeight * frac}
              stroke="currentColor"
              strokeOpacity="0.07"
              vectorEffect="non-scaling-stroke"
              strokeWidth="1"
            />
          ))}
          {areaPath ? <path d={areaPath} fill={`url(#${gradientId})`} className="text-foreground" /> : null}
          {smoothPath ? (
            <path
              d={smoothPath}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              className="text-foreground"
            />
          ) : null}
        </svg>
        {points.map((p, i) => (
          <div
            key={i}
            className="absolute size-1.75 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground"
            style={{ left: `${(p.x / width) * 100}%`, top: `${(p.y / height) * 100}%` }}
          />
        ))}
      </div>
      {points.length > 0 ? (
        <div className="relative h-4">
          {points.map((p, i) => (
            <span
              key={i}
              className="absolute -translate-x-1/2 text-xs text-muted-foreground"
              style={{ left: `${(p.x / width) * 100}%` }}
            >
              {data[i]?.label}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
