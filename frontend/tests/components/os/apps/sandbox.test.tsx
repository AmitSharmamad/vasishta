// The sandbox's file manager lists its files, filters and sorts them, previews one, and opens it in the app its type opens in.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { SandboxBrowser } from "@/components/os/apps/sandbox";
import type { FileRow } from "@/lib/agent";
import { router, routerState } from "../../../next";

const FILES: FileRow[] = [
  { path: "/sandbox/b-photo.png", content_type: "image/png", bytes: 5000, name: "b-photo.png" },
  { path: "/sandbox/a-notes.md", content_type: "text/markdown", bytes: 9000, name: null },
  { path: "/sandbox/c-blob", content_type: "application/octet-stream", bytes: 10, name: "c-blob" },
];

function names(): string[] {
  return screen.getAllByRole("button", { pressed: false }).map((button) => button.textContent ?? "");
}

test("the grid shows every file, newest first, the ones no app opens by their extension", () => {
  render(<SandboxBrowser files={FILES} />);
  expect(names()).toEqual(["b-photo.png", "a-notes.md", "FILEc-blob"]);
});

test("A to Z and Largest reorder the files", () => {
  routerState.search = "sort=az";
  const { unmount } = render(<SandboxBrowser files={FILES} />);
  expect(names()[0]).toBe("a-notes.md");
  unmount();
  routerState.search = "sort=size";
  render(<SandboxBrowser files={FILES} />);
  expect(names()[0]).toBe("a-notes.md");
  expect(names()[1]).toBe("b-photo.png");
});

test("a click previews an image with its facts, and Open sends it to its app", () => {
  render(<SandboxBrowser files={FILES} />);
  fireEvent.click(screen.getByRole("button", { name: "b-photo.png" }));
  const preview = screen.getByRole("complementary", { name: "Preview" });
  expect(within(preview).getByRole("img", { name: "b-photo.png" }).getAttribute("src")).toBe("/api/agent/files/b-photo.png");
  expect(within(preview).getByText("4.9 KB")).toBeTruthy();
  expect(within(preview).getByText("Gallery")).toBeTruthy();
  fireEvent.click(within(preview).getByRole("button", { name: "Open in Gallery" }));
  expect(router.pushed).toEqual([`/gallery?view=Image&item=${encodeURIComponent('{"path":"/sandbox/b-photo.png","name":"b-photo.png"}')}`]);
});

test("a file no app opens says so, and a double click on it does nothing", () => {
  render(<SandboxBrowser files={FILES} />);
  const blob = screen.getByRole("button", { name: "c-blob" });
  fireEvent.click(blob);
  expect(screen.getByText("No app opens this type")).toBeTruthy();
  fireEvent.doubleClick(blob);
  expect(router.pushed).toEqual([]);
});

test("the list view shows kind, size and app; a double click opens the file", () => {
  routerState.search = "view=list";
  render(<SandboxBrowser files={FILES} />);
  expect(screen.getByText("No app")).toBeTruthy();
  fireEvent.doubleClick(screen.getByText("a-notes.md").closest("tr")!);
  expect(router.pushed).toEqual([`/text-editor?view=TextFile&item=${encodeURIComponent('{"path":"/sandbox/a-notes.md","name":"a-notes.md"}')}`]);
});

test("the filter keeps the files whose name holds its words, and says when none do", () => {
  routerState.search = "q=photo";
  const { unmount } = render(<SandboxBrowser files={FILES} />);
  expect(names()).toEqual(["b-photo.png"]);
  unmount();
  routerState.search = "q=zzz";
  render(<SandboxBrowser files={FILES} />);
  expect(screen.getByText("No file matches")).toBeTruthy();
});

test("with no files it says what will show", () => {
  render(<SandboxBrowser files={[]} />);
  expect(screen.getByText("No files yet")).toBeTruthy();
});

test("a file's menu downloads it", async () => {
  render(<SandboxBrowser files={FILES} />);
  const clicked: string[] = [];
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function record(this: HTMLAnchorElement) {
    clicked.push(`${this.getAttribute("href")} as ${this.download}`);
  };
  await act(async () => {
    fireEvent.contextMenu(screen.getByRole("button", { name: "c-blob" }));
  });
  fireEvent.click(screen.getByRole("menuitem", { name: "Download" }));
  HTMLAnchorElement.prototype.click = click;
  expect(clicked).toEqual(["/api/agent/files/c-blob as c-blob"]);
});

test("a file no app opens offers Show in its menu", async () => {
  render(<SandboxBrowser files={FILES} />);
  await act(async () => {
    fireEvent.contextMenu(screen.getByRole("button", { name: "c-blob" }));
  });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Show" }));
  expect(screen.getByText("No app opens this type")).toBeTruthy();
});
