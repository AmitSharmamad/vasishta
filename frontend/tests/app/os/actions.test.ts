// The desktop's calls to the server: each answers what it was asked, and nothing when the server is away.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { answer, json } from "../../fetch";
import { find, keepPackage, show, standing, today, unread } from "@/app/os/actions";

function away(path: string) {
  answer(path, () => {
    throw new Error("down");
  });
}

test("a window's page is found by its address", async () => {
  expect(await show("/terminal")).toEqual({ title: "Terminal", app: { kind: "terminal" } });
});

test("the spotlight finds services and operations, nothing for blank words or an absent server", async () => {
  expect(await find("  ")).toEqual({ services: [], hits: [] });
  answer("/services", json({ services: [{ name: "gh" }] }));
  answer("/search", json({ hits: [{ id: "h" }] }));
  expect<unknown>(await find(" git ")).toEqual({ services: [{ name: "gh" }], hits: [{ id: "h" }] });
  away("/search");
  expect(await find("git")).toEqual({ services: [], hits: [] });
});

test("today is the latest notifications and the live timers", async () => {
  const notes = Array.from({ length: 10 }, (_, n) => ({ id: String(n) }));
  answer("/notifications/all", json(notes));
  answer("/timers", json([{ id: "a", state: "live" }, { id: "b", state: "stopped" }]));
  const day = await today();
  expect(day.notes).toHaveLength(8);
  expect(day.timers).toEqual([{ id: "a", state: "live" }] as typeof day.timers);
  away("/timers");
  expect(await today()).toEqual({ notes: [], timers: [] });
});

test("the services' standing and the unread notifications, empty when the server is away", async () => {
  expect(await standing()).toEqual({ ready: 0, needs: [] });
  away("/notifications");
  expect(await unread()).toEqual([]);
  answer("/notifications", json([{ id: "n" }]));
  expect(await unread()).toEqual([{ id: "n" }] as Awaited<ReturnType<typeof unread>>);
});

test("a marketplace package is kept in the sandbox by the server, or says why not", async () => {
  answer("POST /marketplace/zz-market/file", json({ path: "/files/zz.agent" }));
  expect(await keepPackage("zz-market")).toEqual({ path: "/files/zz.agent" });
  answer("POST /marketplace/zz-market/file", json({ message: "not in the catalog" }, 404));
  expect(await keepPackage("zz-market")).toEqual({ message: "not in the catalog" });
  answer("POST /marketplace/zz-market/file", new Response("x", { status: 500 }));
  expect(await keepPackage("zz-market")).toEqual({ message: "the agent replied HTTP 500" });
  away("POST /marketplace/zz-market/file");
  expect(await keepPackage("zz-market")).toEqual({ message: "cannot reach the agent — is it running?" });
});
