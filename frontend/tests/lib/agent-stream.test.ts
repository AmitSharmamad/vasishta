// A chat's turns as the browser reads them: the stream's events, the chat's id, and every refusal as a StreamError.
import { expect, test } from "bun:test";
import { answer, asked, json } from "../fetch";
import {
  type AgentEvent,
  followChat,
  listProcesses,
  openChat,
  readChat,
  resumeChat,
  stopChat,
  tellChat,
  uploadFile,
} from "@/lib/agent-stream";

function stream(text: string, headers: Record<string, string> = {}): Response {
  return new Response(text, { headers: { "content-type": "text/event-stream", ...headers } });
}

const TURN = 'event: thinking\ndata: {"content":"hm"}\n\nevent: nonsense\ndata: {}\n\ndata: {"kind":"answer","content":"hi"}\n\n';

async function all(events: AsyncGenerator<AgentEvent>): Promise<AgentEvent[]> {
  const out: AgentEvent[] = [];
  for await (const event of events) out.push(event);
  return out;
}

test("a new chat posts the message and streams the turn's known events", async () => {
  answer("POST /api/agent/chats", stream(TURN, { "x-chat": "c1" }));
  const turn = openChat({ text: "hello" });
  expect(await all(turn.events)).toEqual([
    { kind: "thinking", content: "hm" },
    { kind: "answer", content: "hi" },
  ]);
  expect(await turn.id).toBe("c1");
  expect(asked[0]).toEqual({ url: "/api/agent/chats", method: "POST", body: '{"text":"hello"}' });
});

test("a refused turn throws its detail and fails the id", async () => {
  answer("POST /api/agent/chats/c%201", json({ detail: "busy" }, 409));
  const turn = resumeChat("c 1", { approve: true });
  const id = turn.id.catch((error: Error) => error.message);
  await expect(all(turn.events)).rejects.toMatchObject({ message: "busy", status: 409 });
  expect(await id).toBe("busy");
  answer("POST /api/agent/chats/c2", new Response("oops", { status: 500 }));
  const plain = resumeChat("c2", { text: "x" });
  plain.id.catch(() => {});
  await expect(all(plain.events)).rejects.toMatchObject({ message: "the agent replied HTTP 500" });
});

test("a server that cannot be reached, or a stop, ends the turn", async () => {
  answer("POST /api/agent/chats", () => {
    throw new TypeError("network");
  });
  const down = openChat({ text: "x" });
  down.id.catch(() => {});
  await expect(all(down.events)).rejects.toThrow("cannot reach the console's own server");
  answer("POST /api/agent/chats", () => {
    throw new DOMException("stopped", "AbortError");
  });
  const stopped = openChat({ text: "x" });
  stopped.id.catch(() => {});
  await expect(all(stopped.events)).rejects.toMatchObject({ name: "AbortError" });
});

test("a chat read back is its known events", async () => {
  answer("GET /api/agent/chats/c1", json([{ kind: "message", content: "hi" }, { kind: "mystery" }]));
  expect(await readChat("c1")).toEqual([{ kind: "message", content: "hi" }]);
  answer("GET /api/agent/chats/c2", json({ error: "gone" }, 404));
  await expect(readChat("c2")).rejects.toMatchObject({ message: "gone", status: 404 });
  answer("GET /api/agent/chats/c3", new Response("x", { status: 500 }));
  await expect(readChat("c3")).rejects.toMatchObject({ message: "HTTP 500" });
});

test("following a running turn streams it, and none runs on a refusal", async () => {
  answer("/api/agent/chats/c1/turn", stream(TURN));
  const turn = await followChat("c1", undefined, 5);
  expect(asked[0]!.url).toBe("/api/agent/chats/c1/turn?wait=5");
  expect(await turn!.id).toBe("c1");
  expect(await all(turn!.events)).toHaveLength(2);
  answer("/api/agent/chats/c2/turn", json({}, 404));
  expect(await followChat("c2")).toBeNull();
});

test("telling a running chat leaves its stream unread, and a refusal throws", async () => {
  answer("POST /api/agent/chats/c1", stream(TURN));
  await tellChat("c1", { text: "also" });
  answer("POST /api/agent/chats/c2", json({ detail: "no turn" }, 409));
  await expect(tellChat("c2", { text: "x" })).rejects.toMatchObject({ message: "no turn", status: 409 });
  answer("POST /api/agent/chats/c3", new Response("x", { status: 502 }));
  await expect(tellChat("c3", { text: "x" })).rejects.toMatchObject({ message: "the agent replied HTTP 502" });
});

test("stopping a chat posts to its stop", async () => {
  answer("POST /api/agent/chats/c1/stop", json({}));
  await stopChat("c1");
  expect(asked[0]).toMatchObject({ url: "/api/agent/chats/c1/stop", method: "POST" });
});

test("the running chats come as a list each time they change", async () => {
  answer("/api/agent/ps", stream('data: [{"chat":"a"}]\n\ndata: []\n\n'));
  const lists = [];
  for await (const list of listProcesses(new AbortController().signal)) lists.push(list);
  expect<unknown>(lists).toEqual([[{ chat: "a" }], []]);
  answer("/api/agent/ps", json({}, 401));
  await expect(listProcesses(new AbortController().signal).next()).rejects.toMatchObject({ status: 401 });
});

test("an upload names the file and reads back its facts", async () => {
  answer("POST /api/agent/files", json({ path: "/files/a.txt", bytes: 3 }));
  const file = new File(["abc"], "a b.txt", { type: "text/plain" });
  expect(await uploadFile(file)).toEqual({ path: "/files/a.txt", content_type: "text/plain", bytes: 3, name: "a b.txt" });
  expect(asked[0]!.url).toBe("/api/agent/files?name=a%20b.txt");
});

test("a refused upload says why", async () => {
  const file = new File(["abc"], "a.txt");
  answer("POST /api/agent/files", json({ detail: "too big" }, 413));
  await expect(uploadFile(file)).rejects.toMatchObject({ message: "too big", status: 413 });
  answer("POST /api/agent/files", json({ error: "no room" }, 507));
  await expect(uploadFile(file)).rejects.toMatchObject({ message: "no room" });
  answer("POST /api/agent/files", new Response("x", { status: 500 }));
  await expect(uploadFile(file)).rejects.toMatchObject({ message: "upload failed with HTTP 500" });
});
