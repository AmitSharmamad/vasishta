// The desktop kept for a reload: its windows come back where they were, Chats on its tabs, and what does not fit is dropped.
import { afterEach, expect, test } from "bun:test";
import type { Win } from "@/components/os/desktop";
import { forgetDesktop, saveDesktop, savedDesktop } from "@/components/os/saved-desktop";

const LIBRARY: Win = { id: 1, space: 1, key: "a1", start: "/sandbox", at: "/memories", z: 1, hidden: false, title: "Memories", spot: { x: 40, y: 60 }, size: { width: 700, height: 500 } };

afterEach(() => sessionStorage.clear());

test("a window comes back at the address it was on, in its place and size", () => {
  saveDesktop({ wins: [LIBRARY], space: 1, chat: "abc" });
  expect(savedDesktop()).toEqual({ wins: [{ ...LIBRARY, start: "/memories", goTo: undefined }], space: 1, chat: "abc" });
});

test("Chats comes back on its tabs with the same chat in front, and never sends its draft again", () => {
  const chats: Win = { ...LIBRARY, at: "/chats?new=1&draft=Hello&send=1&n=3", shows: "chat#abc" };
  saveDesktop({ wins: [chats, { ...chats, id: 2, shows: null }], space: 1, chat: null });
  expect(savedDesktop()!.wins.map((win) => win.start)).toEqual(["/chats?restore=1&front=abc", "/chats?restore=1"]);
});

test("nothing kept, or kept in another shape, brings nothing back", () => {
  expect(savedDesktop()).toBeNull();
  for (const kept of ["not json", "7", "{}", '{"wins":[{"id":1}],"space":1,"chat":null}', '{"wins":[null],"space":1,"chat":null}']) {
    sessionStorage.setItem("vasishta:desktop", kept);
    expect(savedDesktop()).toBeNull();
  }
});

test("a forgotten desktop does not come back", () => {
  saveDesktop({ wins: [LIBRARY], space: 1, chat: null });
  forgetDesktop();
  expect(savedDesktop()).toBeNull();
});
