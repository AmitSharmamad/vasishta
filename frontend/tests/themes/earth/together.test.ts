// What the agent brings together, and what the user looks for.
import { expect, test } from "bun:test";
import { lookFor, togetherOf } from "@/themes/earth/together";

const WINDOWS = [{ key: "aaaaaaaaaaaa", name: "Notes", app: "/notepad", space: 1, hidden: false, shows: "chat#c2" }];
const CHATS = [{ id: "c1", name: "Close September", at: "", started: "" }, { id: "c2", name: "September invoices", at: "", started: "" }];

test("a pointer names a window, a chat with a window is that window, and what nothing shows is left out", () => {
  expect(togetherOf(["chat#c1", "chat#c2", "window#aaaaaaaaaaaa", "file#/files/a.md"], WINDOWS, CHATS).map(({ id }) => id)).toEqual(["c1", "aaaaaaaaaaaa"]);
});

test("every word typed must be in the name, in any order", () => {
  expect(lookFor("invoices sep", WINDOWS, CHATS, 6)!.map(({ id }) => id)).toEqual(["c2"]);
  expect(lookFor("nothing", WINDOWS, CHATS, 6)).toEqual([]);
  expect(lookFor("  ", WINDOWS, CHATS, 6)).toBeNull();
});
