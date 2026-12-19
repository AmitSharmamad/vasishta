// The audio player wraps the file in plyr: the full card names the track, the mini player is the controls alone.
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { AudioView } from "@/components/os/apps/music/audio-view";

test("at full size the card names the track over the player", () => {
  const { container } = render(<AudioView url="/api/agent/files/song.mp3" name="Morning raga" />);
  expect(screen.getByText("Morning raga")).toBeTruthy();
  expect(container.querySelector("audio source")?.getAttribute("src")).toBe("/api/agent/files/song.mp3");
});

test("a track with no name is called Audio", () => {
  render(<AudioView url="/api/agent/files/song.mp3" />);
  expect(screen.getAllByText("Audio").length).toBe(2);
});

test("the mini player is the controls alone, with no name", () => {
  const { container } = render(<AudioView url="/api/agent/files/song.mp3" name="Morning raga" compact />);
  expect(screen.queryByText("Morning raga")).toBeNull();
  expect(container.querySelector("[data-audio-player] audio")).toBeTruthy();
});
