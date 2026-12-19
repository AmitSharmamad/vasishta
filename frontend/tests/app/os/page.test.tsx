// The desktop page: the chat the address names checked first, then the desktop with what it opens with.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { isValidElement, type ReactElement } from "react";
import { answer, json } from "../../fetch";
import DesktopPage from "@/app/os/page";
import { Desktop } from "@/components/os/desktop";
import { LoginScreen } from "@/components/os/lock";

async function desktop(search: Record<string, string | string[]> = {}): Promise<ReactElement<Record<string, unknown>>> {
  const element = await DesktopPage({ searchParams: Promise.resolve(search) });
  if (!isValidElement<Record<string, unknown>>(element)) throw new Error("not an element");
  return element;
}

test("the desktop opens with the models, the prompt, the chats and the unread count", async () => {
  answer("/settings", json({ model: "m", models: ["m"], window_tokens: 10 }));
  answer("/instructions", new Response("Be calm."));
  answer("/chats", json({ chats: [{ id: "c" }] }));
  answer("/notifications", json([{ id: "n1" }, { id: "n2" }]));
  const element = await desktop();
  expect(element.type).toBe(Desktop);
  expect(element.props).toEqual({ chat: null, chats: [{ id: "c" }], unread: 2, models: { startup: "m", switchable: ["m"], window: 10 }, prompt: "Be calm." });
});

test("a server that does not answer still opens the desktop, empty", async () => {
  answer("/chats/c1", json([]));
  const element = await desktop({ chat: ["c1", "c2"] });
  expect(element.props).toMatchObject({ chat: "c1", chats: [], unread: 0, models: null });
});

test("a signed-out session gets the login screen", async () => {
  answer("/chats/c1", json({ detail: "signed out" }, 401));
  expect((await desktop({ chat: "c1" })).type).toBe(LoginScreen);
  answer("/settings", json({ detail: "signed out" }, 401));
  expect((await desktop()).type).toBe(LoginScreen);
});

test("a chat the server no longer knows goes back to the bare desktop", async () => {
  answer("/chats/old", json({ detail: "gone" }, 404));
  await expect(desktop({ chat: "old" })).rejects.toThrow("redirect /os");
});
