// The chat console: events folded into entries, a chat read back as it opens, and a turn sent, followed, told, decided and stopped.
import "@/components/os/apps";
import { afterEach, expect, test } from "bun:test";
import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Console, EmbeddedChat, PaneChat, chatAt, fold, settle } from "@/components/chat/console";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { AgentEvent } from "@/lib/agent-stream";
import type { Entry } from "@/lib/chat-stream";
import { forgetTranscript, NEW, transcriptOf } from "@/lib/transcript";
import { answer, asked, json } from "../../fetch";
import { routerState } from "../../next";

const MODELS = { startup: "openrouter:deepseek/deepseek-v4", switchable: [], window: 128000 };

const opened: string[] = [];

afterEach(() => {
  for (const chat of opened.splice(0)) forgetTranscript(chat);
  forgetTranscript(NEW);
});

function chatNamed(chat: string): string {
  opened.push(chat);
  return chat;
}

function frames(events: AgentEvent[]): string {
  return events.map((event) => `event: ${event.kind}\ndata: ${JSON.stringify(event)}\n\n`).join("");
}

function sse(events: AgentEvent[], chat: string): Response {
  return new Response(frames(events), { headers: { "content-type": "text/event-stream", "x-chat": chat } });
}

/** A turn's stream the test writes to, frame by frame, and ends when it says. */
function liveTurn(chat: string) {
  const encoder = new TextEncoder();
  let writer: ReadableStreamDefaultController<Uint8Array> | null = null;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      writer = controller;
    },
  });
  return {
    response: new Response(body, { headers: { "content-type": "text/event-stream", "x-chat": chat } }),
    send(event: AgentEvent) {
      writer?.enqueue(encoder.encode(frames([event])));
    },
    end() {
      writer?.close();
    },
  };
}

/** The running chats' stream: no chat runs, and the stream stays open. */
function nothingRunning() {
  answer("GET /api/agent/ps", () => new Response(new ReadableStream({ start() {} }), { headers: { "content-type": "text/event-stream" } }));
}

function mount(node: ReactNode) {
  return render(<TooltipProvider>{node}</TooltipProvider>);
}

function talk() {
  const list = document.querySelector("ol");
  if (!list) throw new Error("no transcript");
  return within(list as HTMLElement);
}

function typeAndSend(text: string) {
  const box = screen.getByRole("textbox", { name: "Message" });
  fireEvent.change(box, { target: { value: text } });
  fireEvent.keyDown(box, { key: "Enter" });
}

function bodiesSentTo(path: string): unknown[] {
  return asked.filter((call) => call.method === "POST" && call.url === path).map((call) => JSON.parse(call.body ?? "null"));
}

test("a chat address names its chat; the new chat names none; other pages are off the chat", () => {
  expect(chatAt("/chat/new")).toBeNull();
  expect(chatAt("/chat/a%20b")).toBe("a b");
  expect(chatAt("/os")).toBeUndefined();
});

test("the user's words keep their pointer apart from the text", () => {
  expect(fold([], { kind: "message", content: "[user#0123456789ab]\nHello" })).toEqual([
    { kind: "user", text: "Hello", pointer: "0123456789ab" },
  ]);
});

test("thinking and text stream into one block each, and the next block settles the last", () => {
  let entries: Entry[] = [];
  entries = fold(entries, { kind: "thinking", content: "Let " });
  entries = fold(entries, { kind: "thinking", content: "me see" });
  entries = fold(entries, { kind: "text", content: "Hi " });
  entries = fold(entries, { kind: "text", content: "there" });
  expect(entries).toHaveLength(2);
  expect(entries[0]).toMatchObject({ kind: "thinking", text: "Let me see" });
  expect(entries[0]?.kind === "thinking" && entries[0].endedAt).toBeGreaterThan(0);
  expect(entries[1]).toEqual({ kind: "answer", text: "Hi there", live: true });
});

test("the saved answer takes the live one's place with its pointer, or stands alone", () => {
  const live: Entry[] = [{ kind: "answer", text: "Hi", live: true }];
  expect(fold(live, { kind: "answer", content: "[answer#0123456789ab]\nHi there" })).toEqual([
    { kind: "answer", text: "Hi there", live: false, pointer: "0123456789ab" },
  ]);
  expect(fold([], { kind: "answer", content: "Done" })).toEqual([{ kind: "answer", text: "Done", pointer: undefined }]);
  expect(fold([], { kind: "answer", content: "  " })).toEqual([]);
});

test("usage lands on this turn's answer, never on one before the user's words", () => {
  const usage: AgentEvent = { kind: "usage", input: 10, output: 5, cached: 2 };
  const answered: Entry[] = [{ kind: "user", text: "Q" }, { kind: "answer", text: "A" }];
  expect(fold(answered, usage)[1]).toEqual({ kind: "answer", text: "A", usage: { input: 10, output: 5, cached: 2 } });
  const asked: Entry[] = [{ kind: "answer", text: "A" }, { kind: "user", text: "Q" }];
  expect(fold(asked, usage)).toBe(asked);
});

test("a call opens a row and its result lands on it; a stray result gets a row of its own", () => {
  let entries = fold([], { kind: "tool_call", id: "c1", name: "rest", call: { endpoint: "/user" } });
  expect(entries[0]).toMatchObject({ kind: "tool", callId: "c1", name: "rest", args: { endpoint: "/user" } });
  entries = fold(entries, { kind: "tool_result", id: "c1", name: "rest", result: "ok" });
  expect(entries[0]).toMatchObject({ result: "ok" });
  expect(entries[0]?.kind === "tool" && entries[0].endedAt).toBeGreaterThan(0);
  entries = fold(entries, { kind: "tool_result", id: "c9", name: "bash", result: "late" });
  expect(entries[1]).toMatchObject({ kind: "tool", callId: "c9", args: undefined, result: "late" });
});

test("a call answered at once that it runs takes its real result later", () => {
  let entries = fold([], { kind: "tool_call", id: "c1", name: "bash", call: {} });
  entries = fold(entries, { kind: "tool_result", id: "c1", name: "bash", result: '{"running":true}' });
  expect(entries[0]?.kind === "tool" && entries[0].endedAt).toBeUndefined();
  entries = fold(entries, { kind: "tool_result", id: "c1", name: "bash", result: '{"stdout":"done"}' });
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({ result: '{"stdout":"done"}' });
});

test("an install batch's row keeps each service's latest word", () => {
  let entries = fold([], { kind: "tool_call", id: "c1", name: "install", call: {} });
  entries = fold(entries, { kind: "installing", name: "github", state: "started", index: 0, total: 1 });
  entries = fold(entries, { kind: "installing", name: "github", state: "installed", index: 0, total: 1, documents: 9 });
  const row = entries[0];
  if (row?.kind !== "tool") throw new Error("no install row");
  expect(row.installing?.map((step) => [step.name, step.state, step.documents])).toEqual([["github", "installed", 9]]);
  const none: Entry[] = [];
  expect(fold(none, { kind: "uninstalling", name: "x", state: "removed", index: 0, total: 1 })).toBe(none);
});

test("held calls under one step gather on one card; a new step opens another", () => {
  const ask = (name: string): AgentEvent => ({ kind: "ask", name, call: { id: 1 }, description: "", reaches: false });
  let entries = fold([], ask("schedule"));
  entries = fold(entries, ask("webhook"));
  expect(entries).toHaveLength(1);
  expect(entries[0]?.kind === "permission" && entries[0].calls.map((c) => c.tool)).toEqual(["schedule", "webhook"]);
});

test("the other events each become their own entry", () => {
  const memories = fold([], { kind: "shown_memories", memories: [] });
  expect(memories).toEqual([{ kind: "memories", memories: [] }]);
  expect(fold([], { kind: "error", message: "boom" })).toEqual([{ kind: "error", text: "boom" }]);
  expect(fold([], { kind: "signin", service: "github", refusal: "credential_missing", message: "m" })).toEqual([
    { kind: "signin", service: "github", refusal: "credential_missing", message: "m" },
  ]);
  expect(fold([], { kind: "opening", chat: "c0", brief: "b", pointers: [] })).toEqual([
    { kind: "opening", chat: "c0", brief: "b", pointers: [] },
  ]);
  expect(fold([], { kind: "continued", chat: "c2", brief: "b", pointers: [], text: null })).toEqual([{ kind: "continued", chat: "c2" }]);
});

test("settling closes the live answer and the open thought", () => {
  const settled = settle([
    { kind: "answer", text: "a", live: true },
    { kind: "thinking", text: "t" },
    { kind: "note", text: "n" },
  ]);
  expect(settled[0]).toEqual({ kind: "answer", text: "a", live: false });
  expect(settled[1]?.kind === "thinking" && settled[1].endedAt).toBeGreaterThan(0);
  expect(settled[2]).toEqual({ kind: "note", text: "n" });
});

test("a new chat sends its first message, streams the answer and takes the chat's name", async () => {
  nothingRunning();
  const chat = chatNamed("chat-new-1");
  answer("POST /api/agent/chats", () => sse([{ kind: "text", content: "Hi " }, { kind: "text", content: "Ada" }, { kind: "usage", input: 12, output: 3, cached: 0 }, { kind: "answer", content: "Hi Ada" }], chat));
  const named: string[] = [];
  mount(<EmbeddedChat chat={null} models={MODELS} prompt="You are Vasishta." onChat={(id) => named.push(id)} />);
  typeAndSend("Hello");
  await screen.findByText("Hi Ada");
  expect(talk().getByText("Hello")).toBeTruthy();
  await waitFor(() => expect(named).toEqual([chat]));
  expect(bodiesSentTo("/api/agent/chats")).toEqual([{ text: "Hello", files: [], model: null }]);
  await waitFor(() => expect(transcriptOf(chat).usage).toEqual({ input: 12, output: 3, cached: 0 }));
});

test("a kept chat is read back as it opens", async () => {
  nothingRunning();
  const chat = chatNamed("chat-kept-1");
  answer(`GET /api/agent/chats/${chat}`, json([
    { kind: "message", content: "What orgs am I in?" },
    { kind: "tool_call", id: "c1", name: "rest", call: { service: "github", endpoint: "/user/orgs" } },
    { kind: "tool_result", id: "c1", name: "rest", result: '{"status":200,"elapsed_ms":4,"body":[]}' },
    { kind: "usage", input: 100, output: 10, cached: 0 },
    { kind: "answer", content: "None." },
  ]));
  mount(<EmbeddedChat chat={chat} models={MODELS} prompt={null} onChat={() => {}} />);
  await screen.findByText("None.");
  expect(talk().getByText("What orgs am I in?")).toBeTruthy();
  expect(transcriptOf(chat).window).toBe(110);
});

test("a chat that cannot be read says why", async () => {
  nothingRunning();
  const chat = chatNamed("chat-broken-1");
  answer(`GET /api/agent/chats/${chat}`, json({ detail: "the agent is down" }, 502));
  mount(<EmbeddedChat chat={chat} models={MODELS} prompt={null} onChat={() => {}} />);
  await screen.findByText("the agent is down");
});

test("a turn still running as the chat opens is followed, then the chat is read again", async () => {
  nothingRunning();
  const chat = chatNamed("chat-follow-1");
  let reads = 0;
  answer(`GET /api/agent/chats/${chat}`, () => {
    reads += 1;
    return json(reads === 1 ? [{ kind: "message", content: "Go" }] : [{ kind: "message", content: "Go" }, { kind: "answer", content: "Gone." }]);
  });
  answer(`GET /api/agent/chats/${chat}/turn`, () => sse([{ kind: "text", content: "Going" }], chat));
  mount(<EmbeddedChat chat={chat} models={MODELS} prompt={null} onChat={() => {}} />);
  await screen.findByText("Gone.");
  expect(reads).toBe(2);
});

test("a refused turn with 409 leaves a note; another failure leaves an error", async () => {
  nothingRunning();
  const chat = chatNamed("chat-refused-1");
  answer(`GET /api/agent/chats/${chat}`, json([{ kind: "message", content: "First" }, { kind: "answer", content: "Ok." }]));
  answer(`POST /api/agent/chats/${chat}`, json({ detail: "a turn is already running" }, 409));
  mount(<EmbeddedChat chat={chat} models={MODELS} prompt={null} onChat={() => {}} />);
  await screen.findByText("Ok.");
  typeAndSend("Again");
  await screen.findByText("a turn is already running");
  answer(`POST /api/agent/chats/${chat}`, json({ detail: "the model failed" }, 500));
  typeAndSend("Once more");
  await screen.findByText("the model failed");
});

test("words typed while a sign-in is held close it, and Not now answers it as not run", async () => {
  nothingRunning();
  const chat = chatNamed("chat-signin-1");
  answer(`GET /api/agent/chats/${chat}`, json([
    { kind: "message", content: "Star my repo" },
    { kind: "signin", service: "github", refusal: "credential_missing", message: "no token" },
  ]));
  answer(`POST /api/agent/chats/${chat}`, () => sse([{ kind: "answer", content: "Skipped it." }], chat));
  mount(<EmbeddedChat chat={chat} models={MODELS} prompt={null} onChat={() => {}} />);
  fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
  await screen.findByText("Skipped it.");
  expect(bodiesSentTo(`/api/agent/chats/${chat}`)).toEqual([{ approve: false, model: null }]);
  expect(screen.getByText("not connected")).toBeTruthy();
});

test("held calls are answered with one word for all", async () => {
  nothingRunning();
  const chat = chatNamed("chat-permission-1");
  answer(`GET /api/agent/chats/${chat}`, json([
    { kind: "message", content: "Remind me daily" },
    { kind: "ask", name: "schedule", call: { cron: "0 9 * * *", label: "daily" }, description: "", reaches: false },
  ]));
  answer(`POST /api/agent/chats/${chat}`, () => sse([{ kind: "answer", content: "Scheduled." }], chat));
  mount(<EmbeddedChat chat={chat} models={MODELS} prompt={null} onChat={() => {}} />);
  fireEvent.click(await screen.findByRole("button", { name: "Schedule" }));
  await screen.findByText("Scheduled.");
  expect(bodiesSentTo(`/api/agent/chats/${chat}`)).toEqual([{ approve: true, model: null }]);
});

test("a message sent while the turn runs waits for the next step, and Stop asks the turn to end", async () => {
  nothingRunning();
  const chat = chatNamed("chat-live-1");
  const turn = liveTurn(chat);
  answer(`GET /api/agent/chats/${chat}`, json([{ kind: "message", content: "Start" }, { kind: "answer", content: "Started." }]));
  answer(`POST /api/agent/chats/${chat}`, () => {
    const sent = asked.filter((call) => call.method === "POST" && call.url === `/api/agent/chats/${chat}`).length;
    return sent === 1 ? turn.response : json({});
  });
  answer(`POST /api/agent/chats/${chat}/stop`, json({}));
  mount(<EmbeddedChat chat={chat} models={MODELS} prompt={null} onChat={() => {}} />);
  await screen.findByText("Started.");
  typeAndSend("Count to ten");
  await act(async () => {
    turn.send({ kind: "text", content: "One" });
    await new Promise((done) => setTimeout(done, 30));
  });
  await screen.findByText("One");
  typeAndSend("Faster");
  await screen.findByText("Waiting for the next step");
  await act(async () => {
    turn.send({ kind: "message", content: "Faster" });
    await new Promise((done) => setTimeout(done, 30));
  });
  await waitFor(() => expect(screen.queryByText("Waiting for the next step")).toBeNull());
  fireEvent.click(screen.getByRole("button", { name: "Stop the turn" }));
  await waitFor(() => expect(asked.some((call) => call.url === `/api/agent/chats/${chat}/stop`)).toBe(true));
  await act(async () => {
    turn.end();
    await new Promise((done) => setTimeout(done, 30));
  });
  await waitFor(() => expect(screen.queryByRole("button", { name: "Stop the turn" })).toBeNull());
});

test("files picked go up one by one and ride the next message, and one can be taken off", async () => {
  nothingRunning();
  answer("POST /api/agent/files", json({ path: "/files/notes.txt", content_type: "text/plain", bytes: 12, name: "notes.txt" }));
  mount(<EmbeddedChat chat={null} models={MODELS} prompt={null} onChat={() => {}} />);
  const input = screen.getByLabelText("Attach files");
  const file = new File(["hello world!"], "notes.txt", { type: "text/plain" });
  Object.defineProperty(input, "files", { value: [file] });
  fireEvent.change(input);
  const remove = await screen.findByRole("button", { name: "Remove notes.txt" });
  fireEvent.click(remove);
  await waitFor(() => expect(screen.queryByRole("button", { name: "Remove notes.txt" })).toBeNull());
});

test("an upload that fails says why", async () => {
  nothingRunning();
  answer("POST /api/agent/files", json({ detail: "too large" }, 413));
  mount(<EmbeddedChat chat={null} models={MODELS} prompt={null} onChat={() => {}} />);
  const input = screen.getByLabelText("Attach files");
  Object.defineProperty(input, "files", { value: [new File(["x"], "big.bin")] });
  fireEvent.change(input);
  await screen.findByText("too large");
});

test("the work moving to another chat opens it there with what it carried", async () => {
  nothingRunning();
  const from = chatNamed("chat-from-1");
  const to = chatNamed("chat-to-1");
  answer(`GET /api/agent/chats/${from}`, json([{ kind: "message", content: "Long task" }, { kind: "answer", content: "Working." }]));
  answer(`POST /api/agent/chats/${from}`, () =>
    sse([{ kind: "continued", chat: to, brief: "Carry on with the report", pointers: [], text: "Go on" }, { kind: "answer", content: "Carried on." }], from),
  );
  const named: string[] = [];
  mount(<EmbeddedChat chat={from} models={MODELS} prompt={null} onChat={(id) => named.push(id)} />);
  await screen.findByText("Working.");
  typeAndSend("Go on");
  await screen.findByText("Carry on with the report");
  expect(named).toEqual([to]);
  await waitFor(() => expect(transcriptOf(to).entries.some((e) => e.kind === "answer")).toBe(true));
});

test("a forked chat in a pane takes no input", async () => {
  nothingRunning();
  const chat = chatNamed("chat-pane-1");
  answer(`GET /api/agent/chats/${chat}`, json([{ kind: "message", content: "Forked from chat#a at answer#b.\n\nSub task" }, { kind: "answer", content: "Sub done." }]));
  mount(<PaneChat chat={chat} over={null} />);
  await screen.findByText("Sub done.");
  expect(screen.getByRole("button", { name: "Sub task", expanded: false })).toBeTruthy();
  expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();
});

test("nothing opens beside a chat until asked: a press on a fork opens its chat, one pane at a time, and closes it", async () => {
  nothingRunning();
  const chat = chatNamed("chat-over-1");
  const forked = chatNamed("chat-under-1");
  answer(
    `GET /api/agent/chats/${chat}`,
    json([
      { kind: "message", content: "Count the rain" },
      { kind: "tool_call", id: "c1", name: "fork", call: { reason: "Count it apart", task: "count" } },
      { kind: "tool_result", id: "c1", name: "fork", result: JSON.stringify({ chat: `chat#${forked}`, state: "answered", answer: "Three." }) },
      { kind: "answer", content: "It rained three times." },
    ]),
  );
  answer(`GET /api/agent/chats/${forked}`, json([{ kind: "message", content: "Forked from chat#a at answer#b.\n\ncount" }, { kind: "answer", content: "Three." }]));
  mount(<EmbeddedChat chat={chat} models={MODELS} prompt={null} onChat={() => {}} />);
  await screen.findByText("It rained three times.");
  const pane = (name: string) => screen.queryByRole("region", { name });
  expect(pane("Count it apart")).toBeNull();
  expect(pane("Tool of Thoughts")).toBeNull();

  const row = screen.getByRole("button", { name: /Count it apart/ });
  fireEvent.click(row);
  await screen.findByText("Three.");
  expect(pane("Count it apart")).toBeTruthy();
  fireEvent.click(row);
  expect(pane("Count it apart")).toBeNull();

  fireEvent.click(row);
  fireEvent.click(screen.getByRole("button", { name: "Tool of Thoughts" }));
  expect(pane("Count it apart")).toBeNull();
  expect(pane("Tool of Thoughts")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Close Tool of Thoughts" }));
  expect(pane("Tool of Thoughts")).toBeNull();
});

test("no fork that waits on you opens by itself; once you answer the open one, the next takes its place", async () => {
  let runningNow: (chats: string[]) => void = () => {};
  answer("GET /api/agent/ps", () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        runningNow = (chats) => {
          const rows = chats.map((chat) => ({ chat: `chat#${chat}`, here: false, parent: null, children: [], asked: "", calls: [], model: null }));
          controller.enqueue(new TextEncoder().encode(`event: ps\ndata: ${JSON.stringify(rows)}\n\n`));
        };
      },
    });
    return new Response(body, { headers: { "content-type": "text/event-stream" } });
  });
  const chat = chatNamed("chat-over-2");
  const [sheets, bank, notes] = ["chat-sheets", "chat-bank", "chat-notes"].map(chatNamed);
  const forked = (id: string, reason: string): AgentEvent[] => [
    { kind: "tool_call", id, name: "fork", call: { reason, task: reason } },
    { kind: "tool_result", id, name: "fork", result: JSON.stringify({ chat: `chat#${id}`, state: "running" }) },
  ];
  answer(
    `GET /api/agent/chats/${chat}`,
    json([{ kind: "message", content: "Check them" }, ...forked(sheets, "Check sheets"), ...forked(bank, "Check bank"), ...forked(notes, "Check notes"), { kind: "answer", content: "All started." }]),
  );
  const held = [{ kind: "message", content: "Check it" }, { kind: "ask", name: "rest", call: {}, description: "Read the rows" }];
  answer(`GET /api/agent/chats/${sheets}`, json(held));
  answer(`GET /api/agent/chats/${bank}`, json(held));
  answer(`GET /api/agent/chats/${notes}`, json([{ kind: "message", content: "Check it" }]));
  const resumed = liveTurn(sheets);
  answer(`POST /api/agent/chats/${sheets}`, () => resumed.response);
  mount(<EmbeddedChat chat={chat} models={MODELS} prompt={null} onChat={() => {}} />);

  const pane = (name: string) => screen.queryByRole("region", { name });
  const row = await screen.findByRole("button", { name: /Check sheets.*Waiting on the user/, pressed: false });
  expect(screen.getByText("2 wait for you")).toBeTruthy();
  expect(pane("Check sheets")).toBeNull();

  fireEvent.click(row);
  fireEvent.click(await within(pane("Check sheets")!).findByRole("button", { name: "Call" }));
  await waitFor(() => expect(asked.some((one) => one.method === "POST" && one.url.endsWith(sheets))).toBe(true));
  act(() => runningNow([sheets]));
  await waitFor(() => expect(pane("Check bank")).toBeTruthy());
  expect(pane("Check sheets")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Close Check bank" }));
  expect(pane("Check bank")).toBeNull();
});

test("the page console reads the chat its address names", async () => {
  nothingRunning();
  const chat = chatNamed("chat-page-1");
  routerState.pathname = `/chat/${chat}`;
  answer(`GET /api/agent/chats/${chat}`, json([{ kind: "message", content: "Page chat" }, { kind: "answer", content: "From the page." }]));
  mount(<Console chat={null} models={MODELS} prompt={null} />);
  await screen.findByText("From the page.");
  expect(screen.getByRole("heading", { name: "Page chat" })).toBeTruthy();
});
