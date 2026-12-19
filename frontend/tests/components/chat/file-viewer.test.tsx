// The stage shows an open file beside the chat, fills the screen, shrinks media to a mini player, and switches between what the chat made.
import { afterEach, expect, test } from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { FileViewer } from "@/components/chat/file-viewer";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Attachment } from "@/lib/chat-stream";
import { DEFAULT_PANEL_WIDTH, setPanelWidth, showFile, shelve, unshelve, useViewer } from "@/lib/viewer";

// A board has a kind of its own but no viewer here, so the stage draws its plain "no viewer" line.
const BOARD: Attachment = { staged_file: "staged/plan.board", content_type: "application/json", bytes: 2150, name: "plan.board" };
const SONG: Attachment = { staged_file: "staged/song.mp3", content_type: "audio/mpeg", bytes: 400, name: "song.mp3" };

afterEach(() => {
  act(() => {
    showFile("stage-test", null);
    unshelve("stage-test", BOARD.staged_file);
    unshelve("stage-test", SONG.staged_file);
    setPanelWidth(DEFAULT_PANEL_WIDTH);
  });
});

function stage(file: Attachment | null, view: string | null, extra: { mini?: boolean; onMini?: (on: boolean) => void; onClose?: () => void } = {}) {
  return render(
    <FileViewer
      session="stage-test"
      file={file}
      view={view}
      mini={extra.mini}
      onMini={extra.onMini}
      onClose={extra.onClose ?? (() => {})}
    />,
  );
}

function openMore() {
  fireEvent.pointerDown(screen.getByRole("button", { name: "More" }), { button: 0, ctrlKey: false, pointerType: "mouse" });
}

test("nothing open draws nothing", () => {
  const { container } = stage(null, null);
  expect(container.innerHTML).toBe("");
});

test("an open file shows its name, its kind and its size, and closes on its button", () => {
  const closed: string[] = [];
  stage(BOARD, "Board", { onClose: () => closed.push("closed") });
  expect(screen.getByRole("region", { name: "Stage" })).toBeTruthy();
  expect(screen.getByText("Board · 2.1 KB")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Close the stage" }));
  expect(closed).toEqual(["closed"]);
});

test("a file with no view of its own is named by its extension", () => {
  stage({ ...BOARD, name: "data.xyz", bytes: 0 }, null);
  expect(screen.getByText("XYZ file")).toBeTruthy();
});

test("an embed from an answer reads as a document from the answer", () => {
  render(<FileViewer session="stage-test" file={null} element={{ type: "Map", props: {} }} view={null} onClose={() => {}} />);
  expect(screen.getByText("Document · from the answer")).toBeTruthy();
});

test("Esc closes a file, and puts media away into the mini player", () => {
  const said: string[] = [];
  const first = stage(BOARD, "Board", { onClose: () => said.push("closed") });
  fireEvent.keyDown(window, { key: "Escape" });
  first.unmount();
  stage(SONG, "Audio", { onMini: (on) => said.push(`mini ${on}`), onClose: () => said.push("closed") });
  fireEvent.keyDown(window, { key: "Escape" });
  expect(said).toEqual(["closed", "mini true"]);
});

test("the mini player names what plays and restores or closes", () => {
  const said: string[] = [];
  stage(SONG, "Audio", { mini: true, onMini: (on) => said.push(`mini ${on}`), onClose: () => said.push("closed") });
  expect(screen.getByRole("region", { name: "Playing song.mp3" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Restore viewer" }));
  fireEvent.click(screen.getByRole("button", { name: "Close player" }));
  expect(said).toEqual(["mini false", "closed"]);
});

test("the mini player is dragged by its title bar", () => {
  stage(SONG, "Audio", { mini: true });
  const player = screen.getByRole("region", { name: "Playing song.mp3" });
  const bar = player.querySelector("header")!;
  bar.setPointerCapture = () => {};
  fireEvent.pointerDown(bar, { clientX: 10, clientY: 10, pointerId: 1 });
  fireEvent.pointerMove(bar, { clientX: 60, clientY: 40, pointerId: 1 });
  fireEvent.pointerUp(bar, { pointerId: 1 });
  expect(player.style.left).toBe("50px");
  expect(player.style.top).toBe("30px");
});

test("the More menu offers download and full screen, and full screen is a dialog", async () => {
  stage(BOARD, "Board");
  openMore();
  const download = await screen.findByRole("menuitem", { name: "Download" });
  expect(download.getAttribute("href")).toBe("/api/agent/files/plan.board");
  fireEvent.click(screen.getByRole("menuitem", { name: "Full screen" }));
  expect(screen.getByRole("dialog", { name: "Stage" })).toBeTruthy();
});

test("media offers picture in picture from the More menu", async () => {
  const said: boolean[] = [];
  stage(SONG, "Audio", { onMini: (on) => said.push(on) });
  openMore();
  fireEvent.click(await screen.findByRole("menuitem", { name: "Picture in picture" }));
  expect(said).toEqual([true]);
});

test("the split's edge drags the stage's width and a double click resets it", () => {
  stage(BOARD, "Board");
  const edge = screen.getByRole("separator", { name: "Resize split" });
  edge.setPointerCapture = () => {};
  fireEvent.pointerDown(edge, { pointerId: 1 });
  fireEvent.pointerMove(edge, { clientX: window.innerWidth - 500, buttons: 1 });
  const region = screen.getByRole("region", { name: "Stage" });
  expect(region.style.width).toBe("calc(500px - 1rem)");
  fireEvent.pointerUp(window);
  fireEvent.doubleClick(edge);
  expect(region.style.width).toBe(`calc(${DEFAULT_PANEL_WIDTH}px - 1rem)`);
});

function Open() {
  const viewer = useViewer();
  return <span data-testid="open">{viewer?.file?.name ?? "none"}</span>;
}

test("what the chat made shows as tabs, a click brings one onto the stage, and More takes it off", async () => {
  act(() => {
    shelve({ id: SONG.staged_file, session: "stage-test", label: "song.mp3", view: "Audio", file: SONG, element: null });
    showFile("stage-test", BOARD, { view: "Board" });
  });
  render(
    <TooltipProvider>
      <FileViewer session="stage-test" file={BOARD} view="Board" onClose={() => {}} />
      <Open />
    </TooltipProvider>,
  );
  expect(screen.getByRole("group", { name: "Made in this chat" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "plan.board" }).getAttribute("aria-current")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "song.mp3" }));
  expect(screen.getByTestId("open").textContent).toBe("song.mp3");
  openMore();
  fireEvent.click(await screen.findByRole("menuitem", { name: "Remove from the stage" }));
  expect(screen.getByTestId("open").textContent).toBe("plan.board");
});
