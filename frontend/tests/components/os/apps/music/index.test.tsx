// Music lists the audio a chat played and the sandbox keeps, plays the track in the address, and keeps new audio dropped on it.
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MusicApp } from "@/components/os/apps/music";
import { remember } from "@/components/os/apps/media";
import type { FileRow } from "@/lib/agent";
import { answer, asked, json } from "../../../../fetch";
import { router } from "../../../../next";

const FILES: FileRow[] = [
  { path: "/sandbox/one.mp3", content_type: "audio/mpeg", bytes: 2048, name: "one.mp3" },
  { path: "/sandbox/two.wav", content_type: "audio/wav", bytes: 10, name: null },
  { path: "/sandbox/notes.txt", content_type: "text/plain", bytes: 10, name: "notes.txt" },
];

/** Files no chat ever plays in these tests, so none of them moves up to "From chats". */
const UNPLAYED: FileRow[] = [
  { path: "/sandbox/quiet.mp3", content_type: "audio/mpeg", bytes: 2048, name: "quiet.mp3" },
  ...FILES.slice(1),
];

function hrefOf(path: string, name: string): string {
  return `/music?view=Audio&item=${encodeURIComponent(JSON.stringify({ path, name, playing: true }))}`;
}

/** The app with `props` as the track in the window's address. */
function playing(props: Record<string, unknown>, files = FILES) {
  return <MusicApp raw={JSON.stringify(props)} props={props} files={files} />;
}

function audio(): HTMLAudioElement {
  return document.querySelector("audio")!;
}

let plays: ReturnType<typeof spyOn>;

beforeEach(() => {
  plays = spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
});

afterEach(() => {
  plays.mockRestore();
});

test("the library lists the sandbox's audio with its type and size, and nothing plays until one is picked", () => {
  render(<MusicApp raw={null} props={null} files={UNPLAYED} />);
  const sandbox = screen.getByRole("region", { name: "In your sandbox" });
  expect(within(sandbox).getByText("MP3 · 2.0 KB")).toBeTruthy();
  expect(within(sandbox).getByText("two.wav")).toBeTruthy();
  expect(screen.queryByText("notes.txt")).toBeNull();
  expect(screen.getByRole("heading", { name: "Nothing playing" })).toBeTruthy();
  fireEvent.click(within(sandbox).getByRole("button", { name: /two\.wav/ }));
  expect(router.pushed).toEqual([hrefOf("/sandbox/two.wav", "two.wav")]);
});

test("a track a chat played lists first, once, and its source opens the chat", () => {
  remember({ id: "music-test-played", kind: "Audio", element: { type: "Audio", props: { path: "/sandbox/one.mp3" } }, label: "Chat song", session: "c9" });
  render(playing({ path: "/sandbox/one.mp3", name: "one.mp3" }));
  const fromChats = screen.getByRole("region", { name: "From chats" });
  expect(within(fromChats).getByText("Chat song")).toBeTruthy();
  expect(within(screen.getByRole("region", { name: "In your sandbox" })).queryByText("one.mp3")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "From a chat" }));
  expect(router.pushed).toEqual(["/os?chat=c9"]);
});

test("the track in the address plays, with previous and next through the library", () => {
  const files: FileRow[] = [
    { path: "/sandbox/a.ogg", content_type: "audio/ogg", bytes: 1, name: "a.ogg" },
    { path: "/sandbox/b.ogg", content_type: "audio/ogg", bytes: 1, name: "b.ogg" },
    { path: "/sandbox/c.ogg", content_type: "audio/ogg", bytes: 1, name: "c.ogg" },
  ];
  render(playing({ path: "/sandbox/b.ogg", name: "b.ogg" }, files));
  const now = screen.getByRole("region", { name: "Now playing" });
  expect(within(now).getByRole("heading", { name: "b.ogg" })).toBeTruthy();
  expect(within(now).getByText("In your sandbox")).toBeTruthy();
  expect(audio().getAttribute("src")).toBe("/api/agent/files/b.ogg");
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  fireEvent.click(screen.getByRole("button", { name: "Previous" }));
  expect(router.pushed).toEqual([hrefOf("/sandbox/c.ogg", "c.ogg"), hrefOf("/sandbox/a.ogg", "a.ogg")]);
});

test("a track the library does not hold plays under the name in the address", () => {
  render(playing({ path: "/elsewhere/live.mp3", name: "Live" }, []));
  expect(screen.getByRole("heading", { name: "Live" })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(true);
});

test("play and pause follow the audio, and the library row shows its bars while it plays", () => {
  render(playing({ path: "/sandbox/two.wav", name: "two.wav" }));
  fireEvent.click(screen.getByRole("button", { name: "Play" }));
  expect(plays).toHaveBeenCalled();
  fireEvent.play(audio());
  expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  expect(screen.getByRole("img", { name: "Playing" })).toBeTruthy();
  const pauses = spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  Object.defineProperty(audio(), "paused", { configurable: true, value: false });
  fireEvent.click(screen.getByRole("button", { name: "Pause" }));
  expect(pauses).toHaveBeenCalled();
  pauses.mockRestore();
  fireEvent.pause(audio());
  expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
});

test("the clock shows the time played and the time left once the length is known", () => {
  render(playing({ path: "/sandbox/two.wav", name: "two.wav" }));
  expect(screen.getByText("--:--")).toBeTruthy();
  Object.defineProperty(audio(), "duration", { configurable: true, value: 125 });
  fireEvent.durationChange(audio());
  audio().currentTime = 65;
  fireEvent.timeUpdate(audio());
  expect(screen.getByText("1:05")).toBeTruthy();
  expect(screen.getByText("-1:00")).toBeTruthy();
});

test("a track opened at a time starts there and plays", () => {
  render(playing({ path: "/sandbox/two.wav", name: "two.wav", at: 30 }));
  Object.defineProperty(audio(), "duration", { configurable: true, value: 60 });
  fireEvent.loadedMetadata(audio());
  expect(audio().currentTime).toBe(30);
  expect(plays).toHaveBeenCalled();
});

test("when a track ends the next one plays", () => {
  render(playing({ path: "/sandbox/one.mp3", name: "one.mp3" }, FILES.slice(0, 2)));
  fireEvent.ended(audio());
  expect(router.pushed).toEqual([hrefOf("/sandbox/two.wav", "two.wav")]);
});

test("mute silences the track and says Unmute", () => {
  render(playing({ path: "/sandbox/two.wav", name: "two.wav" }));
  fireEvent.click(screen.getByRole("button", { name: "Mute" }));
  expect(audio().muted).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Unmute" }));
  expect(audio().muted).toBe(false);
});

test("Add files keeps each audio file in the sandbox and plays the one kept, skipping what is not audio", async () => {
  answer("POST /api/agent/files", json({ path: "/sandbox/new.mp3", content_type: "audio/mpeg", bytes: 3, name: "new.mp3" }));
  const { container } = render(<MusicApp raw={null} props={null} files={[]} />);
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  const song = new File(["abc"], "new.mp3", { type: "audio/mpeg" });
  const text = new File(["x"], "a.txt", { type: "text/plain" });
  await act(async () => {
    fireEvent.change(input, { target: { files: [song, text] } });
  });
  expect(asked.map((call) => `${call.method} ${call.url}`)).toEqual(["POST /api/agent/files?name=new.mp3"]);
  expect(router.pushed).toEqual([hrefOf("/sandbox/new.mp3", "new.mp3")]);
});

test("a drop of files shows the drop cover, then keeps them; one the server refuses is not played", async () => {
  render(<MusicApp raw={null} props={null} files={[]} />);
  const app = screen.getByRole("navigation", { name: "Library" }).parentElement!;
  fireEvent.dragOver(app, { dataTransfer: { types: ["Files"], files: [] } });
  expect(screen.getByText("Drop to add to your music")).toBeTruthy();
  const song = new File(["abc"], "x.mp3", { type: "audio/mpeg" });
  await act(async () => {
    fireEvent.drop(app, { dataTransfer: { types: ["Files"], files: [song] } });
  });
  expect(screen.queryByText("Drop to add to your music")).toBeNull();
  expect(asked.length).toBe(1);
  expect(router.pushed).toEqual([]);
});

test("a drag of something other than files leaves the window as it was", () => {
  render(<MusicApp raw={null} props={null} files={[]} />);
  const app = screen.getByRole("navigation", { name: "Library" }).parentElement!;
  fireEvent.dragOver(app, { dataTransfer: { types: ["text/plain"], files: [] } });
  expect(screen.queryByText("Drop to add to your music")).toBeNull();
});
