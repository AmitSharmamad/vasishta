"use client";

// The bar chart of json-render's own demo catalog, vendored: BarGraph from
// vercel-labs/json-render, apps/web/lib/render/registry.tsx (Apache License
// 2.0, Copyright Vercel, Inc.). Kept as they wrote it — a single series of
// {label, value}, bars as flex columns — with two changes only: pixel text
// sizes go through the type scale (`text-xs`), and the mark colours read our
// tokens (one dim tone for every bar, the largest in ink so the eye lands on
// it — one series is one colour; never the brand).

export type Point = { label: string; value: number };

export function BarGraph({ title, data }: { title?: string | null; data: Point[] }) {
  const maxValue = Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="space-y-3">
      {title ? <div className="text-sm font-medium text-foreground">{title}</div> : null}
      <div className="flex items-end gap-2" style={{ height: 160 }}>
        {data.map((d, i) => (
          <div key={i} className="group flex h-full flex-1 flex-col items-center justify-end gap-2">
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
