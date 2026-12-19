// The chats door goes to a new chat.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import ChatDoor from "@/app/chat/page";

test("the door sends the browser to a new chat", async () => {
  await expect(ChatDoor()).rejects.toThrow("redirect /chat/new");
});
