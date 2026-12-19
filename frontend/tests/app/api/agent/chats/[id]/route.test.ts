// One chat for the browser: read back as events, or its next turn piped as it streams.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { answer, json } from "../../../../../fetch";
import { GET, POST } from "@/app/api/agent/chats/[id]/route";

const chat = { params: Promise.resolve({ id: "c1" }) };
const url = "http://localhost:3000/api/agent/chats/c1";

test("a chat reads back as its events", async () => {
  answer("GET /chats/c1", json([{ kind: "message", content: "hi" }]));
  expect(await (await GET(new NextRequest(url), chat)).json()).toEqual([{ kind: "message", content: "hi" }]);
});

test("a chat that cannot be read says why, 502 when the agent gave no status", async () => {
  answer("GET /chats/c1", json({ detail: "not yours" }, 403));
  const refused = await GET(new NextRequest(url), chat);
  expect(refused.status).toBe(403);
  expect(await refused.json()).toEqual({ error: "not yours" });
  answer("GET /chats/c1", () => {
    throw new Error("down");
  });
  expect((await GET(new NextRequest(url), chat)).status).toBe(502);
});

test("the next turn is piped, and a refusal comes back as its message", async () => {
  answer("POST /chats/c1", json({ refusal: "busy", message: "a turn is running" }, 409));
  const refused = await POST(new NextRequest(url, { method: "POST", body: '{"text":"x"}' }), chat);
  expect(refused.status).toBe(409);
  expect(await refused.json()).toEqual({ detail: "a turn is running" });
  answer("POST /chats/c1", new Response("not json", { status: 500 }));
  expect(await (await POST(new NextRequest(url, { method: "POST", body: "{}" }), chat)).json()).toEqual({
    detail: "the agent replied HTTP 500",
  });
  answer("POST /chats/c1", () => {
    throw new Error("down");
  });
  expect((await POST(new NextRequest(url, { method: "POST", body: "{}" }), chat)).status).toBe(502);
  answer("POST /chats/c1", new Response("data: {}\n\n"));
  const piped = await POST(new NextRequest(url, { method: "POST", body: "{}" }), chat);
  expect(piped.headers.get("x-chat")).toBeNull();
  expect(await piped.text()).toBe("data: {}\n\n");
});

test("a body that is not JSON is refused", async () => {
  expect((await POST(new NextRequest(url, { method: "POST", body: "{" }), chat)).status).toBe(400);
});
