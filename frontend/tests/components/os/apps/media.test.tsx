// Which apps open a file, the address an app opens a thing at, and what a chat played on this desktop, per app.
import { expect, test } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import { appHref, itemName, openers, opensIt, remember, usePlayed } from "@/components/os/apps/media";

test("an app opens a file by its extension, its type, or its type's family", () => {
  const gallery = { opens: ["pdf", "image/*"] };
  expect(opensIt(gallery, { name: "A.PDF", content_type: "" })).toBe(true);
  expect(opensIt(gallery, { name: "photo", content_type: "image/webp" })).toBe(true);
  expect(opensIt(gallery, { name: "song.mp3", content_type: "audio/mpeg" })).toBe(false);
});

test("Open with names each app with the view it draws the file in", () => {
  const json = openers({ name: "chart.json", content_type: "application/json" });
  expect(json.map((o) => [o.app.name, o.view])).toEqual([
    ["Text Editor", "TextFile"],
    ["Charts", "Chart"],
  ]);
  const picture = openers({ name: "cat.png", content_type: "image/png" });
  expect(picture.map((o) => [o.app.name, o.view])).toEqual([["Gallery", "Image"]]);
});

test("an app's address carries the element's props", () => {
  expect(appHref("Audio", { type: "Audio", props: { path: "/a.mp3" } })).toBe(`/music?view=Audio&item=${encodeURIComponent('{"path":"/a.mp3"}')}`);
});

test("the name in an app's address is read back, and nothing when it has none", () => {
  expect(itemName(appHref("Pdf", { type: "Pdf", props: { name: "r.pdf" } }))).toBe("r.pdf");
  expect(itemName("/gallery")).toBeNull();
  expect(itemName("/gallery?item=%7Bbroken")).toBeNull();
  expect(itemName(`/gallery?item=${encodeURIComponent('{"name":3}')}`)).toBeNull();
});

test("a thing played lists first in its own app, and played again it moves to the top", () => {
  const { result } = renderHook(() => usePlayed("/videos"));
  const first = { id: "media-test-v1", kind: "Video" as const, element: { type: "Video", props: { path: "/v1.mp4" } }, label: "One", session: "c1" };
  const second = { ...first, id: "media-test-v2", label: "Two" };
  act(() => remember(first));
  act(() => remember(second));
  act(() => remember({ id: "media-test-p", kind: "Pdf", element: { type: "Pdf", props: {} }, label: "Not a video", session: "c1" }));
  expect(result.current.slice(0, 2).map((p) => p.label)).toEqual(["Two", "One"]);
  act(() => remember(first));
  expect(result.current.slice(0, 2).map((p) => p.label)).toEqual(["One", "Two"]);
  expect(result.current.some((p) => p.label === "Not a video")).toBe(false);
});
