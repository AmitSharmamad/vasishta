// The video player wraps the file in plyr, framed at full size and edge to edge as the mini player.
import { expect, test } from "bun:test";
import { render } from "@testing-library/react";
import { VideoView } from "@/components/os/apps/videos/video-view";

test("the file plays from its own address in a framed player", () => {
  const { container } = render(<VideoView url="/api/agent/files/clip.mp4" />);
  expect(container.querySelector("video source")?.getAttribute("src")).toBe("/api/agent/files/clip.mp4");
  expect(container.querySelector(".max-w-4xl")).toBeTruthy();
});

test("the mini player has no frame", () => {
  const { container } = render(<VideoView url="/api/agent/files/clip.mp4" compact />);
  expect(container.querySelector("video")).toBeTruthy();
  expect(container.querySelector(".max-w-4xl")).toBeNull();
});
