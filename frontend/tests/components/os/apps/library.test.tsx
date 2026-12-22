// Gallery's and Videos' library lists the sandbox's files of their kinds, filters by place and words, and keeps new files dropped on it.
import { expect, test } from "bun:test";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MediaLibrary } from "@/components/os/apps/library";
import type { Played } from "@/components/os/apps/media";
import type { FileRow } from "@/lib/agent";
import { answer, asked, json } from "../../../fetch";
import { router, routerState } from "../../../next";

const FILES: FileRow[] = [
  { path: "/sandbox/cat.png", content_type: "image/png", bytes: 2048, name: "cat.png" },
  { path: "/sandbox/report.pdf", content_type: "application/pdf", bytes: 10, name: null },
  { path: "/sandbox/clip.mp4", content_type: "video/mp4", bytes: 10, name: "clip.mp4" },
  { path: "/sandbox/notes.txt", content_type: "text/plain", bytes: 10, name: "notes.txt" },
];

const PLAYED: Played[] = [{ id: "p1", kind: "Image", element: { type: "Image", props: { path: "/sandbox/dog.jpg" } }, label: "A dog", session: "c1" }];

function itemHref(app: string, view: string, path: string, name: string): string {
  return `${app}?view=${view}&item=${encodeURIComponent(JSON.stringify({ path, name }))}`;
}

function sandbox(): HTMLElement {
  return screen.getByRole("region", { name: /In your sandbox/ });
}

test("Gallery shows its images and PDFs as tiles, with what chats opened first", () => {
  render(<MediaLibrary app="/gallery" files={FILES} played={PLAYED} />);
  const recent = screen.getByRole("region", { name: "Opened from chats" });
  expect(within(recent).getByText("A dog")).toBeTruthy();
  expect(within(sandbox()).getByTitle("PNG · 2.0 KB")).toBeTruthy();
  expect(within(sandbox()).getByText("report.pdf")).toBeTruthy();
  expect(within(sandbox()).queryByText("clip.mp4")).toBeNull();
  expect(within(sandbox()).queryByText("notes.txt")).toBeNull();
  fireEvent.click(within(sandbox()).getByRole("button", { name: /cat\.png/ }));
  fireEvent.click(within(recent).getByRole("button", { name: /A dog/ }));
  expect(router.pushed[0]).toBe(itemHref("/gallery", "Image", "/sandbox/cat.png", "cat.png"));
  expect(router.pushed[1]).toBe(`/gallery?view=Image&item=${encodeURIComponent(JSON.stringify({ path: "/sandbox/dog.jpg", playing: true }))}`);
});

test("Videos shows its videos with a first frame", () => {
  const { container } = render(<MediaLibrary app="/videos" files={FILES} played={[]} />);
  expect(within(sandbox()).getByText("clip.mp4")).toBeTruthy();
  expect(container.querySelector("video")?.getAttribute("src")).toBe("/api/agent/files/clip.mp4#t=0.5");
  expect(screen.queryByRole("region", { name: "Opened from chats" })).toBeNull();
});

test("a place narrows to its kind and hides what chats opened", () => {
  routerState.search = "show=pdf";
  render(<MediaLibrary app="/gallery" files={FILES} played={PLAYED} />);
  expect(within(sandbox()).getByText("report.pdf")).toBeTruthy();
  expect(within(sandbox()).queryByText("cat.png")).toBeNull();
  expect(screen.queryByRole("region", { name: "Opened from chats" })).toBeNull();
});

test("words that match nothing say so, and an empty library says how to fill it", () => {
  routerState.search = "q=zebra";
  const { unmount } = render(<MediaLibrary app="/gallery" files={FILES} played={[]} />);
  expect(screen.getByText("Nothing matches")).toBeTruthy();
  unmount();
  routerState.search = "";
  render(<MediaLibrary app="/videos" files={[]} played={[]} />);
  expect(screen.getByText("No videos yet")).toBeTruthy();
});

test("List shows each file as a row linking to it", () => {
  routerState.search = "view=list";
  render(<MediaLibrary app="/gallery" files={FILES} played={[]} />);
  expect(within(sandbox()).getByRole("link", { name: /cat\.png/ }).getAttribute("href")).toBe(itemHref("/gallery", "Image", "/sandbox/cat.png", "cat.png"));
});

test("Add files keeps a picture and opens it, skipping what Gallery does not show", async () => {
  answer("POST /api/agent/files", json({ path: "/sandbox/new.png", content_type: "image/png", bytes: 3, name: "x" }));
  const { container } = render(<MediaLibrary app="/gallery" files={[]} played={[]} />);
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  const picture = new File(["abc"], "new.png", { type: "image/png" });
  const song = new File(["abc"], "a.mp3", { type: "audio/mpeg" });
  await act(async () => {
    fireEvent.change(input, { target: { files: [picture, song] } });
  });
  expect(asked.map((call) => call.url)).toEqual(["/api/agent/files?name=new.png"]);
  expect(router.pushed).toEqual([itemHref("/gallery", "Image", "/sandbox/new.png", "new.png")]);
});

test("a drop shows its cover, then keeps the files; a refused one opens nothing", async () => {
  render(<MediaLibrary app="/videos" files={[]} played={[]} />);
  const app = sandbox().parentElement!;
  fireEvent.dragOver(app, { dataTransfer: { types: ["Files"], files: [] } });
  expect(screen.getByText("Drop to add to your sandbox")).toBeTruthy();
  fireEvent.dragLeave(app, { dataTransfer: { types: ["Files"], files: [] } });
  expect(screen.queryByText("Drop to add to your sandbox")).toBeNull();
  const clip = new File(["abc"], "x.mp4", { type: "video/mp4" });
  await act(async () => {
    fireEvent.drop(app, { dataTransfer: { types: ["Files"], files: [clip] } });
  });
  expect(asked.length).toBe(1);
  expect(router.pushed).toEqual([]);
});

test("a drop of only what the app does not show sends nothing", async () => {
  render(<MediaLibrary app="/videos" files={[]} played={[]} />);
  await act(async () => {
    fireEvent.drop(sandbox().parentElement!, { dataTransfer: { types: ["Files"], files: [new File(["a"], "a.txt", { type: "text/plain" })] } });
  });
  expect(asked).toEqual([]);
});
