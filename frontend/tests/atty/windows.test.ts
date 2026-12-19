// The desktop's window list as the agent sees it: watchers hear only a change, and an address says what a window shows.
import { afterEach, expect, test } from "bun:test";
import { handsOf, newId, report, serve, showsOf, watch, windows, type Shown } from "@/atty/windows";

afterEach(() => {
  report([]);
  serve(null);
});

const NOTES: Shown = { id: "aaaaaaaaaaaa", app: "notes", shows: null, title: "Notes", state: "front", opened_by: "user" };

test("a watcher hears the list only when it changes, and not after it stops", () => {
  const heard: Shown[][] = [];
  const stop = watch((list) => heard.push(list));
  report([NOTES]);
  report([{ ...NOTES }]);
  expect(heard).toEqual([[NOTES]]);
  expect(windows()).toEqual([NOTES]);
  stop();
  report([]);
  expect(heard).toHaveLength(1);
});

test("the desktop's hands are there while it serves them", () => {
  const hands = { open: () => null, close: () => {}, raise: () => null, glance: () => {} };
  serve(hands);
  expect(handsOf()).toBe(hands);
  serve(null);
  expect(handsOf()).toBeNull();
});

test("a new id is twelve hex characters", () => {
  expect(newId()).toHaveLength(12);
  expect([...newId()].every((c) => "0123456789abcdef".includes(c))).toBe(true);
});

test("a window's address says what it shows as a pointer", () => {
  expect(showsOf(`/os?item=${encodeURIComponent('{"path":"a/b.txt"}')}`)).toBe("file#a/b.txt");
  expect(showsOf(`/memories?view=Memory&item=${encodeURIComponent('{"id":"0123-4567-89ab-cd"}')}`)).toBe("memory#0123456789ab");
  expect(showsOf(`/docs?item=${encodeURIComponent('{"id":"abc"}')}`)).toBe("document#abc");
  expect(showsOf("/chats?chat=xyz")).toBe("chat#xyz");
  expect(showsOf("/clock/0123-4567-89ab-cdef")).toBe("timer#0123456789ab");
  expect(showsOf("/os?item={broken")).toBeNull();
  expect(showsOf("/settings")).toBeNull();
});
