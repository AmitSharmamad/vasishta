// A file of pages loads in its viewer, then walks pages and zooms from its bar, or says it could not be read.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Pages, type Open } from "@/components/os/apps/documents/pages";

type Said = string[];

const existing = globalThis.ResizeObserver;

beforeEach(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => {
  globalThis.ResizeObserver = existing;
});

/** A viewer that records what it is asked, and reads the file as `loads` says. */
function opener(said: Said, loads: Promise<void>): { open: Open; turn: (index: number, total: number) => void } {
  let onPageHeard: (index: number, total: number) => void = () => {};
  const open: Open = (box, onPage) => {
    onPageHeard = onPage;
    return {
      viewer: {
        load: (url) => {
          said.push(`load ${url}`);
          return loads;
        },
        zoomIn: () => void said.push("zoom in"),
        zoomOut: () => void said.push("zoom out"),
        destroy: () => void said.push("destroy"),
      },
      fit: () => void said.push("fit"),
      goTo: (index) => void said.push(`go to ${index}`),
    };
  };
  return { open, turn: (index, total) => onPageHeard(index, total) };
}

test("while the file is read it says so", () => {
  const said: Said = [];
  const { open } = opener(said, new Promise(() => {}));
  render(<Pages url="/a.docx" open={open} what="document" page="page" />);
  expect(screen.getByText("Loading document…")).toBeTruthy();
  expect(said).toEqual(["load /a.docx"]);
});

test("once read, the bar walks the pages and zooms, and leaving destroys the viewer", async () => {
  const said: Said = [];
  const { open, turn } = opener(said, Promise.resolve());
  const { unmount } = render(<Pages url="/a.docx" open={open} what="document" page="page" />);
  await screen.findByRole("button", { name: "Zoom in" });
  act(() => turn(1, 3));
  expect(screen.getByText("2 / 3")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
  fireEvent.click(screen.getByRole("button", { name: "Next page" }));
  fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
  fireEvent.click(screen.getByRole("button", { name: "Reset zoom" }));
  fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
  unmount();
  expect(said).toEqual(["load /a.docx", "go to 0", "go to 2", "zoom out", "fit", "zoom in", "destroy"]);
});

test("on the last page Next is off, and on the first Previous is", async () => {
  const { open, turn } = opener([], Promise.resolve());
  render(<Pages url="/deck.pptx" open={open} what="deck" page="slide" />);
  await screen.findByRole("button", { name: "Zoom in" });
  act(() => turn(0, 1));
  expect((screen.getByRole("button", { name: "Previous slide" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Next slide" }) as HTMLButtonElement).disabled).toBe(true);
});

test("a file the viewer cannot read says to download it", async () => {
  const { open } = opener([], Promise.reject(new Error("bad")));
  render(<Pages url="/deck.pptx" open={open} what="deck" page="slide" />);
  await screen.findByText("Could not read this deck. Download it instead.");
});
