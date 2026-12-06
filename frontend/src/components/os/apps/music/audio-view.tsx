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
import { Icons } from "@/lib/icons";
import { usePlayback } from "@/components/chat/use-playback";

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
  name,
}: {
  url: string;
  command?: MediaCommand | null;
  /** The viewer's mini player: the control bar alone. */
  compact?: boolean;
  /** The track's name, over the controls at full size. */
  name?: string;
}) {
  const source = useMemo(() => ({ type: "audio" as const, sources: [{ src: url }] }), [url]);
  const player = usePlayback(command);
  if (compact) {
    return (
      <div data-audio-player className="px-1 py-1">
        <Plyr ref={player} source={source} options={OPTIONS} />
      </div>
    );
  }
  // Full size, the same player as Music's: the track's tile and name over the controls, one card.
  return (
    <div className="px-4 py-8">
      <div data-audio-player className="flex flex-col gap-3 rounded-xl bg-card p-4 shadow-card ring-1 ring-border">
        <div className="flex min-w-0 items-center gap-3">
          <span data-app-icon data-app="music" aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-muted-foreground [&_svg]:size-5">
            <Icons.FileAudio />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="type-h4 truncate">{name || "Audio"}</span>
            <span className="text-xs text-muted-foreground">Audio</span>
          </span>
        </div>
        <Plyr ref={player} source={source} options={OPTIONS} />
      </div>
    </div>
  );
}
