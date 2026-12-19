// Snap layouts: Maximise fills or restores at once; resting on it or pressing down offers the places a window can take.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { SNAP_NAMES, SnapLayouts, placesOf, type Snap } from "@/components/os/snap-layouts";

test("windows that tile only fill or float; others may also take a half", () => {
  expect(placesOf(true)).toEqual(["max", "free"]);
  expect(placesOf(false)).toEqual(["max", "right", "left", "free"]);
  expect(SNAP_NAMES.right).toBe("Beside the chat");
});

test("a click on Maximise fills a free window, and on Restore floats a full one", () => {
  const snaps: Snap[] = [];
  const { rerender } = render(<SnapLayouts snap="free" tiles={false} onSnap={(place) => snaps.push(place)} />);
  fireEvent.click(screen.getByRole("button", { name: /^Maximise/ }));
  rerender(<SnapLayouts snap="max" tiles={false} onSnap={(place) => snaps.push(place)} />);
  fireEvent.click(screen.getByRole("button", { name: /^Restore/ }));
  expect(snaps).toEqual(["max", "free"]);
});

test("pressing down opens the layouts, and a layout picked snaps the window there", () => {
  const snaps: Snap[] = [];
  render(<SnapLayouts snap="free" tiles={false} onSnap={(place) => snaps.push(place)} />);
  fireEvent.keyDown(screen.getByRole("button", { name: /^Maximise/ }), { key: "ArrowDown" });
  const layouts = screen.getByRole("group", { name: "Layouts" });
  expect(layouts.textContent).toBe("FillBeside the chatLeft halfFloat");
  expect(screen.getByRole("button", { name: "Float" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Left half" }));
  expect(snaps).toEqual(["left"]);
  expect(screen.queryByRole("group", { name: "Layouts" })).toBeNull();
});

test("resting on Maximise opens the layouts after a beat, and leaving closes them", async () => {
  render(<SnapLayouts snap="max" tiles onSnap={() => {}} />);
  const button = screen.getByRole("button", { name: /^Restore/ });
  fireEvent.pointerEnter(button);
  expect(await screen.findByRole("group", { name: "Layouts" }, { timeout: 1500 })).toBeTruthy();
  fireEvent.pointerEnter(screen.getByRole("group", { name: "Layouts" }).parentElement!);
  fireEvent.pointerLeave(button);
  await new Promise((done) => setTimeout(done, 300));
  expect(screen.queryByRole("group", { name: "Layouts" })).toBeNull();
});
