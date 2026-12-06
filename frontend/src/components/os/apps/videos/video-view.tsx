"use client";

// The video player: plyr around the staged file's proxy URL — play, restart,
// seek, time, mute, volume, speed, PiP and fullscreen (the element-level
// fullscreen, on top of the viewer's own panel/fullscreen toggle).
// Client-only — imported through next/dynamic with ssr:false from
// file-viewer.tsx, like the PDF viewer. `command` is the agent's playback
// command for this file (use-playback.ts); the source and options stay stable
// across renders, since plyr-react rebuilds the player when either changes.
import { useMemo } from "react";
import { Plyr, type PlyrOptions } from "plyr-react";
import "plyr-react/plyr.css";
import type { MediaCommand } from "@/lib/chat-stream";
import { cn } from "@/lib/utils";
import { usePlayback } from "@/components/chat/use-playback";

const OPTIONS: PlyrOptions = {
  controls: [
    "play-large",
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
    "pip",
    "fullscreen",
  ],
  settings: ["speed"],
  seekTime: 10,
  ratio: "16:9",
};

export function VideoView({
  url,
  command,
  compact = false,
}: {
  url: string;
  command?: MediaCommand | null;
  /** The viewer's mini player: edge to edge, no frame. */
  compact?: boolean;
}) {
  const source = useMemo(() => ({ type: "video" as const, sources: [{ src: url }] }), [url]);
  const player = usePlayback(command);
  return (
    <div className={cn("flex min-h-0 items-center justify-center bg-wash", !compact && "flex-1 p-4")}>
      <div className={cn("w-full overflow-hidden", !compact && "max-w-4xl rounded-lg shadow-field")}>
        <Plyr ref={player} source={source} options={OPTIONS} />
      </div>
    </div>
  );
}
