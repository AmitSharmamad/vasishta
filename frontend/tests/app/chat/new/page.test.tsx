// A new chat's page: the console with no chat yet, the draft from the address in its box.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { answer, json } from "../../../fetch";
import NewChatDoor from "@/app/chat/new/page";

test("the draft fills the box and the models come from the server", async () => {
  answer("/settings", json({ model: "m", models: [], window_tokens: 5 }));
  answer("/instructions", new Response("Be calm."));
  const element = await NewChatDoor({ searchParams: Promise.resolve({ draft: ["hello", "again"] }) });
  expect(element.props).toEqual({ chat: null, models: { startup: "m", switchable: [], window: 5 }, prompt: "Be calm.", initialDraft: "hello" });
});

test("with no draft and no server the box is empty and there are no models", async () => {
  const element = await NewChatDoor({ searchParams: Promise.resolve({}) });
  expect(element.props).toMatchObject({ models: null, prompt: null, initialDraft: "" });
});
