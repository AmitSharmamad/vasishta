"use client";

// Agent-driven playback: applies a `media_command` (play, pause, stop, seek)
// to a plyr player. Returns the ref the <Plyr> takes. The player mounts lazily
// (next/dynamic) and plyr-react hands out a stub until its instance exists, so
// the command waits a frame at a time for the real player, then for the media's
// metadata (plyr ignores a seek before it knows the duration). A blocked
// autoplay leaves the player paused with its own play button — never an error.
import { useEffect, useRef } from "react";
import type { APITypes } from "plyr-react";
import type { MediaCommand } from "@/lib/chat-stream";

export function usePlayback(command: MediaCommand | null | undefined) {
  const ref = useRef<APITypes>(null);
  useEffect(() => {
    if (!command) return;
    let frame = 0;
    let live = true;
    const run = () => {
      const plyr = ref.current?.plyr;
      if (!live || !plyr) return;
      if (command.at != null) plyr.currentTime = command.at;
      if (command.action === "play") Promise.resolve(plyr.play()).catch(() => {});
      else if (command.action === "pause") plyr.pause();
      else if (command.action === "stop") plyr.stop();
    };
    const wait = () => {
      const plyr = ref.current?.plyr;
      if (!plyr || typeof plyr.play !== "function") {
        frame = requestAnimationFrame(wait);
        return;
      }
      if (plyr.duration) run();
      else plyr.once("loadedmetadata", run);
    };
    wait();
    return () => {
      live = false;
      cancelAnimationFrame(frame);
    };
  }, [command]);
  return ref;
}
