// The embedded players' frames: claimed by a host, placed over it, popped out to float, and released.
import { afterEach, expect, test } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import { claimFrame, closeFrame, dock, dropAt, placeFrame, popOut, releaseFrame, useFrames } from "@/lib/floating";

const META = { src: "https://player/1", title: "Song", allow: "autoplay" };
const BOX = { left: 1, top: 2, width: 300, height: 200 };
const CLIP = { left: 0, top: 0, width: 800, height: 600 };

afterEach(() => {
  closeFrame("song");
});

test("a host claims a docked frame and places it over its box", () => {
  const { result } = renderHook(() => useFrames());
  act(() => claimFrame("song", META));
  expect(result.current.get("song")).toEqual({ key: "song", ...META, mode: "docked", box: null, clip: null, hosted: true, spot: null });
  act(() => placeFrame("song", BOX, CLIP));
  const placed = result.current;
  act(() => placeFrame("song", { ...BOX }, { ...CLIP }));
  expect(result.current).toBe(placed);
  expect(result.current.get("song")?.box).toEqual(BOX);
  act(() => placeFrame("nothing", BOX, CLIP));
});

test("a docked frame goes with its host, a floating one plays on", () => {
  const { result } = renderHook(() => useFrames());
  act(() => claimFrame("song", META));
  act(() => releaseFrame("song"));
  expect(result.current.has("song")).toBe(false);
  act(() => claimFrame("song", META));
  act(() => popOut("song"));
  act(() => dropAt("song", { x: 5, y: 6 }));
  act(() => releaseFrame("song"));
  expect(result.current.get("song")).toMatchObject({ mode: "floating", hosted: false, box: null, spot: { x: 5, y: 6 } });
  act(() => releaseFrame("nothing"));
});

test("a frame docks again only while a host is there, and a new claim keeps it floating", () => {
  const { result } = renderHook(() => useFrames());
  act(() => claimFrame("song", META));
  act(() => popOut("song"));
  act(() => releaseFrame("song"));
  act(() => dock("song"));
  expect(result.current.get("song")?.mode).toBe("floating");
  act(() => claimFrame("song", { ...META, title: "Song again" }));
  expect(result.current.get("song")).toMatchObject({ mode: "floating", hosted: true, title: "Song again" });
  act(() => dock("song"));
  expect(result.current.get("song")).toMatchObject({ mode: "docked", spot: null });
  act(() => closeFrame("song"));
  act(() => closeFrame("song"));
  expect(result.current.size).toBe(0);
});
