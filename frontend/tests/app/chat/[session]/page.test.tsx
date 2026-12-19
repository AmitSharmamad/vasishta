// A chat's own page: the chat checked first, then the console with the models and the prompt.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { isValidElement } from "react";
import { render, screen } from "@testing-library/react";
import { answer, json } from "../../../fetch";
import ChatPage from "@/app/chat/[session]/page";
import { Console } from "@/components/chat/console";

async function page(session = "c1") {
  return ChatPage({ params: Promise.resolve({ session }) });
}

test("a known chat opens the console with the models and the prompt", async () => {
  answer("/chats/c1", json([]));
  answer("/settings", json({ model: "m", models: ["m"], window_tokens: 5 }));
  answer("/instructions", new Response("Be calm."));
  const element = await page();
  expect(isValidElement(element) && element.type === Console).toBe(true);
  expect(element.props).toEqual({ chat: "c1", models: { startup: "m", switchable: ["m"], window: 5 }, prompt: "Be calm." });
});

test("without settings the console still opens", async () => {
  answer("/chats/c1", json([]));
  expect((await page()).props).toEqual({ chat: "c1", models: null, prompt: null });
});

test("a chat the server does not know goes to a new chat", async () => {
  answer("/chats/old", json({ detail: "gone" }, 404));
  await expect(page("old")).rejects.toThrow("redirect /chat/new");
});

test("a server that does not answer says so", async () => {
  answer("/chats/c1", json({ detail: "the agent is down" }, 503));
  render(await page());
  expect(screen.getByText("the agent is down")).toBeTruthy();
});
