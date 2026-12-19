// The chats for the browser: a page of the list, and a new chat's first turn piped as it streams.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { answer, asked, json } from "../../../../fetch";
import { GET, POST } from "@/app/api/agent/chats/route";

test("the list asks for the page in the address, a bad number read as the first page", async () => {
  answer("/chats", json({ chats: [] }));
  await GET(new NextRequest("http://localhost:3000/api/agent/chats?offset=20&limit=5"));
  await GET(new NextRequest("http://localhost:3000/api/agent/chats?offset=-3&limit=nope"));
  expect(asked.map((one) => new URL(one.url).search)).toEqual(["?offset=20&limit=5", "?limit=10"]);
});

test("a refused list answers the agent's words and status", async () => {
  answer("/chats", json({ detail: "signed out" }, 401));
  const response = await GET(new NextRequest("http://localhost:3000/api/agent/chats"));
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: "signed out" });
});

test("a new chat pipes the agent's stream back with the chat's id", async () => {
  answer("POST /chats", new Response("data: {}\n\n", { headers: { "x-chat": "c1" } }));
  const response = await POST(new NextRequest("http://localhost:3000/api/agent/chats", { method: "POST", body: '{"text":"hi"}' }));
  expect(response.headers.get("x-chat")).toBe("c1");
  expect(response.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
  expect(await response.text()).toBe("data: {}\n\n");
  expect(asked[0]!.body).toBe('{"text":"hi"}');
});

test("a body that is not JSON is refused before the agent is asked", async () => {
  const response = await POST(new NextRequest("http://localhost:3000/api/agent/chats", { method: "POST", body: "nope" }));
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ detail: "expected a JSON body" });
  expect(asked).toEqual([]);
});
