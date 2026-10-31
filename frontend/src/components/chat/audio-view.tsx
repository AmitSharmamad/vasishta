"use client";

// The audio player: plyr around the staged file's proxy URL — play, restart
// (the stop equivalent: back to zero), rewind/fast-forward, progress, time,
// mute, volume and speed. Client-only — imported through next/dynamic with
// ssr:false from file-viewer.tsx, like the PDF viewer. `command` is the
// agent's playback command for this file (use-playback.ts); the source and
// options stay stable across renders, since plyr-react rebuilds the player
// when either changes.
import { useMemo } from "react";
import { Plyr, type PlyrOptions } from "plyr-react";
import "plyr-react/plyr.css";
import type { MediaCommand } from "@/lib/chat-stream";
import { usePlayback } from "./use-playback";

const OPTIONS: PlyrOptions = {
  controls: [
    "restart",
    "rewind",
    "play",
    "fast-forward",
    "progress",
    "current-time",
    "duration",
    "mute",
    "volume",
    "settings",
  ],
  settings: ["speed"],
  seekTime: 10,
};

export function AudioView({
  url,
  command,
  compact = false,
}: {
  url: string;
  command?: MediaCommand | null;
  /** The viewer's mini player: the control bar alone. */
  compact?: boolean;
}) {
  const source = useMemo(() => ({ type: "audio" as const, sources: [{ src: url }] }), [url]);
  const player = usePlayback(command);
  return (
    // Full size, the controls sit on a card of their own, as every surface
    // does; the mini player is the bar alone.
    <div className={compact ? "px-1 py-1" : "px-4 py-8"}>
      <div className={compact ? undefined : "overflow-hidden rounded-lg border border-border bg-card shadow-card"}>
        <Plyr ref={player} source={source} options={OPTIONS} />
      </div>
    </div>
  );
}
