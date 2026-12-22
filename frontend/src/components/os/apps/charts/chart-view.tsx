"use client";

// A .chart file, drawn by chart.js: the file is chart.js's own configuration
// as JSON (`type`, `data`, `options`), fetched through the files proxy and
// handed to chart.js on a canvas. It is data only: a function cannot travel
// in JSON, so nothing in the file runs. Client-only, imported through
// next/dynamic with ssr:false from media-app.tsx, like the other views.
import { useEffect, useRef, useState } from "react";
import { Chart, registerables, type ChartConfiguration } from "chart.js";
import { Failed, Loading } from "@/components/chat/viewer-status";

Chart.register(...registerables);

/** The file's configuration, when it has the two parts every chart.js chart needs. */
function configOf(value: unknown): ChartConfiguration | null {
  if (value === null || typeof value !== "object") return null;
  const { type, data } = value as { type?: unknown; data?: unknown };
  return typeof type === "string" && data !== null && typeof data === "object" ? (value as ChartConfiguration) : null;
}

/** Whether chart.js draws charts of this type (bar, line, pie and the rest it registers). */
function known(type: string): boolean {
  try {
    Chart.registry.getController(type);
    return true;
  } catch {
    return false;
  }
}

export function ChartView({ url, title }: { url: string; title: string }) {
  const [config, setConfig] = useState<ChartConfiguration | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((body: unknown) => {
        if (cancelled) return;
        const read = configOf(body);
        if (!read) return setFailed("This file is not a chart: it needs chart.js's type and data.");
        if (!known(read.type)) return setFailed(`chart.js has no chart of type "${read.type}".`);
        setConfig(read);
      })
      .catch(() => {
        if (!cancelled) setFailed("Could not load this chart. Download it instead.");
      });
    return () => {
      cancelled = true;
    };
  }, [url]);
  useEffect(() => {
    if (!config || !box.current || !canvas.current) return;
    // Labels and axes in the window's own dim ink, so the chart reads in every look.
    Chart.defaults.color = getComputedStyle(box.current).color;
    const drawn = canvas.current;
    try {
      new Chart(drawn, { ...config, options: { ...config.options, responsive: true, maintainAspectRatio: false } });
    } catch {
      // chart.js throws on options it cannot draw, such as a time axis with no date library.
      queueMicrotask(() => setFailed("chart.js could not draw this chart."));
    }
    return () => Chart.getChart(drawn)?.destroy();
  }, [config]);
  if (failed) return <Failed label={failed} />;
  if (!config) return <Loading label="Loading chart…" />;
  return (
    <div ref={box} className="relative min-h-0 flex-1 bg-background p-6 text-muted-foreground">
      <canvas ref={canvas} role="img" aria-label={title} />
    </div>
  );
}
