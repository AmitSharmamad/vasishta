// The timeline's days, and what joins two chats.
import { expect, test } from "bun:test";
import { daysAgo, daysOf, joinsOf, usersOf } from "@/themes/earth/days";

const NOW = new Date(2026, 11, 23, 10);
const chat = (id: string, day: number, hour = 9) => ({ id, name: id, at: new Date(2026, 11, day, hour).toISOString(), started: "" });
const CHATS = [chat("today", 23), chat("late", 22, 23), chat("old", 18)];

test("a chat's day is counted from midnight, not from hours ago", () => {
  expect([daysAgo(chat("a", 23, 1).at, NOW), daysAgo(chat("b", 22, 23).at, NOW), daysAgo(chat("c", 21).at, NOW)]).toEqual([0, 1, 2]);
});

test("the days stand from the oldest to today", () => {
  expect(daysOf(CHATS, NOW).map(({ name, chats }) => [name, chats.map(({ id }) => id)])).toEqual([["Earlier", ["old"]], ["Yesterday", ["late"]], ["Today", ["today"]]]);
});

test("a day shows its six newest chats", () => {
  const many = Array.from({ length: 9 }, (_, n) => chat(`c${n}`, 23));
  expect(daysOf(many, NOW)[2]!.chats).toHaveLength(6);
});

test("chats of different days are joined by carrying on, or by one memory both used; each pair once", () => {
  const seen = [{ memory: "m", chat: "old", shown: 1, used: 1 }, { memory: "m", chat: "late", shown: 1, used: 2 }, { memory: "m", chat: "today", shown: 1, used: 0 }];
  const links = [{ source: "today", target: "late", kind: "continued" as const }, { source: "late", target: "today", kind: "mentioned" as const }, { source: "today", target: "gone", kind: "mentioned" as const }];
  expect(joinsOf(daysOf(CHATS, NOW), { links, seen })).toHaveLength(2);
});

test("a service's users are the chats that called it, each with what it called there", () => {
  const cited = [{ chat: "today", service: "slack", key: "GET /a" }, { chat: "old", service: "github", key: "GET /b" }];
  expect(usersOf("slack", CHATS, cited).map(({ chat: { id }, keys }) => [id, keys])).toEqual([["today", ["GET /a"]]]);
});
