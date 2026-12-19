// An .excalidraw file opens on Excalidraw's canvas inside a box that follows the window's light or dark.
import { expect, test } from "bun:test";
import { render, screen, waitFor } from "@testing-library/react";
import { ExcalidrawView } from "@/components/os/apps/excalidraw/excalidraw-view";

test("the board shows, and the window's mode is read on the next frame", async () => {
  let frames = 0;
  const frame = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (step) => {
    frames += 1;
    return frame(step);
  };
  const { unmount } = render(<ExcalidrawView url="/api/agent/files/plan.excalidraw" />);
  expect(screen.getByTestId("excalidraw")).toBeTruthy();
  await waitFor(() => expect(frames).toBeGreaterThan(0));
  unmount();
  globalThis.requestAnimationFrame = frame;
});
