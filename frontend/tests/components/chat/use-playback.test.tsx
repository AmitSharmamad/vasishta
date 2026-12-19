// The agent's play, pause, stop and seek reach the player once it exists, and a seek waits for the media to know its length.
import { expect, test } from "bun:test";
import { renderHook, waitFor } from "@testing-library/react";
import type { APITypes } from "plyr-react";
import { usePlayback } from "@/components/chat/use-playback";
import type { MediaCommand } from "@/lib/chat-stream";

type FakePlayer = {
  done: string[];
  duration: number;
  currentTime: number;
  later: (() => void) | null;
  play: () => Promise<void>;
  pause: () => void;
  stop: () => void;
  once: (event: string, run: () => void) => void;
};

function player(duration: number): FakePlayer {
  const fake: FakePlayer = {
    done: [],
    duration,
    currentTime: 0,
    later: null,
    play: async () => {
      fake.done.push("play");
    },
    pause: () => {
      fake.done.push("pause");
    },
    stop: () => {
      fake.done.push("stop");
    },
    once: (event, run) => {
      fake.done.push(`wait ${event}`);
      fake.later = run;
    },
  };
  return fake;
}

function command(action: MediaCommand["action"], at: number | null = null): MediaCommand {
  return { tool: "audio", action, at, staged_file: "staged/song.mp3", content_type: "audio/mpeg", bytes: 1, name: "song.mp3" };
}

function playing(cmd: MediaCommand | null, fake: FakePlayer) {
  const hook = renderHook(() => usePlayback(cmd));
  hook.result.current.current = { plyr: fake } as unknown as APITypes;
  return hook;
}

test("a play command waits for the player, then seeks and plays", async () => {
  const fake = player(30);
  const { unmount } = playing(command("play", 12), fake);
  await waitFor(() => expect(fake.done).toEqual(["play"]));
  expect(fake.currentTime).toBe(12);
  unmount();
});

test("pause and stop reach the player", async () => {
  const paused = player(30);
  playing(command("pause"), paused);
  await waitFor(() => expect(paused.done).toEqual(["pause"]));
  const stopped = player(30);
  playing(command("stop"), stopped);
  await waitFor(() => expect(stopped.done).toEqual(["stop"]));
});

test("before the media knows its length the command waits for its metadata", async () => {
  const fake = player(0);
  playing(command("seek", 5), fake);
  await waitFor(() => expect(fake.done).toEqual(["wait loadedmetadata"]));
  fake.later?.();
  expect(fake.currentTime).toBe(5);
});

test("no command touches nothing", () => {
  const { result } = renderHook(() => usePlayback(null));
  expect(result.current.current).toBeNull();
});
