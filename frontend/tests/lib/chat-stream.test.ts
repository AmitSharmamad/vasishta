// The chat's events read off the wire, and every call's arguments turned into the words a row shows.
import { afterEach, expect, test } from "bun:test";
import { report } from "@/atty/windows";
import {
  addUsage,
  argsOf,
  argsSummary,
  askKindOf,
  callOf,
  type Entry,
  envelopeOf,
  fileVersionOf,
  fmtTokens,
  foldsOf,
  hasUsage,
  hashOf,
  hashOfId,
  hiddenBy,
  isSessionId,
  latestOf,
  mediaCommandOf,
  modelFace,
  NO_USAGE,
  ownArgs,
  pairsOf,
  parseSse,
  pointerOf,
  pointersIn,
  refsOf,
  restRequest,
  resultMarkdown,
  searchQueryOf,
  sentenceOf,
  sizeOf,
  stillRunning,
  StreamError,
  stringsOf,
  targetsOf,
  usageLine,
  usageOf,
  worldSourceOf,
} from "@/lib/chat-stream";

afterEach(() => {
  report([]);
});

function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

async function eventsOf(chunks: string[]) {
  const events = [];
  for await (const event of parseSse(streamOf(chunks))) events.push(event);
  return events;
}

function sentence(name: string, args: unknown, running: boolean | "ask" = false): string {
  const { verb, rest } = sentenceOf(name, args, running);
  const words = rest.map((part) => part.text).join("");
  return `${verb} ${words}`.trim();
}

test("events split across chunks are read whole, and broken ones are skipped", async () => {
  const events = await eventsOf([
    'event: answer\ndata: {"text":',
    '"hi"}\n\n',
    "data: {\"plain\":1}\n\n",
    "event: empty\n\n",
    "event: broken\ndata: {nope\n\n",
  ]);
  expect(events).toEqual([
    { event: "answer", data: { text: "hi" } },
    { event: "message", data: { plain: 1 } },
  ]);
});

test("a world source is read only when it says it is one", () => {
  expect(worldSourceOf(null)).toBeUndefined();
  expect(worldSourceOf("world")).toBeUndefined();
  expect(worldSourceOf({ kind: "user" })).toBeUndefined();
  expect(worldSourceOf({ kind: "world", service: "github" })).toEqual({
    kind: "world",
    service: "github",
    subscription: "",
    event_type: "",
  });
});

test("token counts add up and read as a short line", () => {
  const step = usageOf({ input_tokens: 1200, output_tokens: "30", cached_tokens: 5 });
  expect(step).toEqual({ input: 1200, output: 30, cached: 5 });
  expect(usageOf(null)).toEqual(NO_USAGE);
  expect(addUsage(step, step)).toEqual({ input: 2400, output: 60, cached: 10 });
  expect(hasUsage(NO_USAGE)).toBe(false);
  expect(hasUsage(step)).toBe(true);
  expect(usageLine(step)).toBe("↑1.2k ↓30 · ⚡5");
  expect(usageLine({ input: 1, output: 2, cached: 0 })).toBe("↑1 ↓2");
});

test("token counts are abbreviated by size", () => {
  expect(fmtTokens(840)).toBe("840");
  expect(fmtTokens(1500)).toBe("1.5k");
  expect(fmtTokens(12_345)).toBe("12k");
  expect(fmtTokens(2_000_000)).toBe("2.0M");
});

test("a media command needs a file and a known action", () => {
  expect(mediaCommandOf({ action: "jump", staged_file: "a.mp3" })).toBeNull();
  expect(mediaCommandOf({ action: "play" })).toBeNull();
  expect(mediaCommandOf({ action: "seek", tool: "audio", at: 12, staged_file: "files/song.mp3", duplex: true })).toEqual({
    tool: "audio",
    action: "seek",
    at: 12,
    staged_file: "files/song.mp3",
    name: "song.mp3",
    content_type: "",
    bytes: 0,
    duplex: true,
  });
  expect(mediaCommandOf({ action: "play", staged_file: "v.mp4", name: "Clip" })?.tool).toBe("video");
});

test("a file version needs the new file and the one it replaces", () => {
  expect(fileVersionOf({ staged_file: "b.csv" })).toBeNull();
  expect(fileVersionOf({ staged_file: "out/b.csv", version_of: "a.csv", bytes: 9 })).toEqual({
    staged_file: "out/b.csv",
    version_of: "a.csv",
    content_type: "",
    bytes: 9,
    name: "b.csv",
  });
});

test("the latest version of a file follows each rewrite and keeps the known name", () => {
  const file = { staged_file: "a", content_type: "text/csv", bytes: 1, name: "data.csv" };
  const versions = [
    { staged_file: "b", version_of: "a", content_type: "text/csv", bytes: 2, name: "b" },
    { staged_file: "c", version_of: "b", content_type: "text/csv", bytes: 3, name: "c" },
  ];
  expect(latestOf(file, versions)).toEqual({ ...versions[1], name: "data.csv" });
  expect(latestOf(file, [])).toBe(file);
});

test("an ask kind outside the four becomes text", () => {
  expect(askKindOf("multi")).toBe("multi");
  expect(askKindOf("slider")).toBe("text");
});

test("a chat id is letters, digits, dashes and underscores", () => {
  expect(isSessionId("abc-123_x")).toBe(true);
  expect(isSessionId("a b")).toBe(false);
  expect(isSessionId(5)).toBe(false);
});

test("a model spec splits into its provider and bare name", () => {
  expect(modelFace("openrouter:deepseek/deepseek-v4")).toEqual({ provider: "openrouter", label: "deepseek-v4" });
  expect(modelFace("local")).toEqual({ provider: "", label: "local" });
});

test("a stream error keeps its status, zero when unknown", () => {
  expect(new StreamError("down").status).toBe(0);
  const error = new StreamError("gone", 410);
  expect(error.status).toBe(410);
  expect(error.name).toBe("StreamError");
});

test("arguments read without the reason and citations, JSON inside strings unpacked", () => {
  const args = { reason: "why", citations: ["x"], body: '{"per_page":1}', list: ["[1,2]", "{bad"] };
  expect(ownArgs(args)).toEqual({ body: '{"per_page":1}', list: ["[1,2]", "{bad"] });
  expect(argsSummary(args)).toBe('body: {"per_page":1}, list: [[1,2],"{bad"]');
  expect(argsSummary(undefined)).toBe("");
  expect(argsSummary([1])).toBe("[1]");
  expect(argsSummary({ nested: { inner: "[3]" } })).toBe('nested: {"inner":[3]}');
});

test("a call reads as its name with JSON arguments, on one line or indented", () => {
  expect(callOf("rest", { a: 1 })).toBe('rest({"a":1})');
  expect(callOf("rest", { a: 1 }, true)).toBe('rest({\n  "a": 1\n})');
  expect(callOf("ps", undefined)).toBe("ps()");
});

test("citations come back trimmed, lowercased and once each", () => {
  expect(refsOf({ citations: [" Result#ABC ", "result#abc", 4] })).toEqual(["result#abc"]);
  expect(refsOf({})).toEqual([]);
});

test("the pointers a kernel call acts on depend on the call", () => {
  expect(targetsOf("read", { pointer: " Result#A " })).toEqual(["result#a"]);
  expect(targetsOf("fold", { first: "a", last: "a" })).toEqual(["a"]);
  expect(targetsOf("unfold", { block: "fold#b" })).toEqual(["fold#b"]);
  expect(targetsOf("fold", { first: 3, last: "  " })).toEqual([]);
  expect(targetsOf("search", { pointer: "x" })).toEqual([]);
});

test("a result's pointer line is read only when its kind and hash are real", () => {
  expect(pointerOf("[result#0123456789ab]\nbody")).toEqual({ hash: "0123456789ab", kind: "result", body: "body" });
  expect(pointerOf("[result#0123456789ab]")).toEqual({ hash: "0123456789ab", kind: "result", body: "" });
  expect(pointerOf("[robot#0123456789ab]\nx").hash).toBeNull();
  expect(pointerOf("plain").body).toBe("plain");
});

test("a result that says it is still running is told apart", () => {
  expect(stillRunning('[result#0123456789ab]\n{"running":true,"id":1}')).toBe(true);
  expect(stillRunning('{"ok":true}')).toBe(false);
});

test("hashes come from ids and from pointers", () => {
  expect(hashOfId("0123-4567-89ab-cdef")).toBe("0123456789ab");
  expect(hashOf(" Result#ABC ")).toBe("abc");
  expect(hashOf("abc")).toBe("abc");
});

test("pointers written whole in text are split out as chips", () => {
  expect(pointersIn("see result#0123456789ab and memory#aaaaaaaaaaaa.")).toEqual([
    "see ",
    { pointer: "result#0123456789ab" },
    " and ",
    { pointer: "memory#aaaaaaaaaaaa" },
    ".",
  ]);
  expect(pointersIn("result#0123456789abc stays text")).toEqual(["result#0123456789abc stays text"]);
  expect(pointersIn("robot#0123456789ab")).toEqual(["robot#0123456789ab"]);
});

function tool(name: string, result: string): Entry {
  return { kind: "tool", name, args: {}, result };
}

test("folds in force are the folds made and not since undone", () => {
  const entries: Entry[] = [
    { kind: "tool", name: "fold", args: {} },
    tool("fold", '[fold#aaaaaaaaaaaa]\n{"first":"a","last":"c","reason":"done"}'),
    tool("fold", '[fold#bbbbbbbbbbbb]\n{"first":"d","last":"e"}'),
    tool("unfold", '{"block":"bbbbbbbbbbbb"}'),
    tool("unfold", '{"block":"nothing"}'),
    tool("fold", "not json"),
    { kind: "note", text: "x" },
  ];
  expect(foldsOf(entries)).toEqual([{ first: "a", last: "c", block: "aaaaaaaaaaaa", reason: "done" }]);
});

test("each hidden result answers to the outermost fold over it", () => {
  const inner = { first: "a", last: "b", block: "f1", reason: "" };
  const outer = { first: "f1", last: "c", block: "f2", reason: "" };
  const lost = { first: "x", last: "b", block: "f3", reason: "" };
  const hidden = hiddenBy(["a", "b", "f1", "c", "d"], [inner, outer, lost]);
  expect(hidden.get("a")).toBe(outer);
  expect(hidden.get("c")).toBe(outer);
  expect(hidden.has("d")).toBe(false);
});

test("a result becomes markdown: rules kept, JSON fenced, lines kept apart", () => {
  const result = 'title\nsnippet\n---\n{"a":1}\n---\ndoc\n[1, 2]\ntail\n---\n{broken';
  expect(resultMarkdown(result)).toBe(
    [
      "title  \nsnippet",
      '```json\n{\n  "a": 1\n}\n```',
      "doc\n\n```json\n[\n  1,\n  2\n]\n```\n\ntail",
      "{broken",
    ].join("\n\n---\n\n"),
  );
});

test("arguments that are not a record read as empty, a list keeps only its strings", () => {
  expect(argsOf([1])).toEqual({});
  expect(argsOf(null)).toEqual({});
  expect(stringsOf("one")).toEqual(["one"]);
  expect(stringsOf(["a", 2, "b"])).toEqual(["a", "b"]);
  expect(stringsOf(3)).toEqual([]);
});

test("the row's sentence names what each tool did", () => {
  expect(sentence("search", { services: ["github"], query: "bugs" })).toBe("Searched github for “bugs”");
  expect(sentence("search", { query: "q" }, true)).toBe("Searching for “q”");
  expect(sentence("fetch", { service: "docs", keys: ["a"] })).toBe("Read 1 doc from docs, a");
  expect(sentence("fetch", { service: "docs", keys: ["a", "b"] })).toBe("Read 2 docs from docs, a and b");
  expect(sentence("fetch", { service: "d", keys: ["a", "b", "c", "e"] })).toBe("Read 4 docs from d, a, b and 2 more");
  expect(sentence("rest", { service: "gh", method: "get", endpoint: "/user" }, "ask")).toBe("Call gh GET /user");
  expect(sentence("python", { code: "import os\nprint(1)" })).toBe("Python import os");
  expect(sentence("bash", { script: "ls   -la" }, "ask")).toBe("Run ls -la");
});

test("installs, updates and removals name their services", () => {
  expect(sentence("install", { specs: [{ name: "slack" }], packages: ["/tmp/pkg.zip"], tool: "rest" })).toBe(
    "Installed slack and pkg.zip as rest",
  );
  expect(sentence("install", { dry_run: true }, true)).toBe("Checking");
  expect(sentence("update", { specs: [{ name: "slack" }], tool: "rest" })).toBe("Updated slack as rest");
  expect(sentence("update", { dry_run: true })).toBe("Checked");
  expect(sentence("uninstall", { names: ["a"] }, true)).toBe("Uninstalling a");
});

test("kernel and memory calls read in plain words", () => {
  expect(sentence("fold", {})).toBe("Folded");
  expect(sentence("unfold", {}, "ask")).toBe("Unfold");
  expect(sentence("read", {})).toBe("Read the table of results");
  expect(sentence("read", { pointer: "result#a" })).toBe("Read");
  expect(sentence("remember", { body: "tea\nmore" })).toBe("Remembered a fact, tea");
  expect(sentence("remember", { kind: "procedure", body: "x" })).toBe("Remembered a procedure, x");
  expect(sentence("recall", { query: "tea" })).toBe("Recalled memories for “tea”");
  expect(sentence("revise", { id: "a1" })).toBe("Revised memory #a1");
  expect(sentence("forget", { id: "a1" }, true)).toBe("Forgetting memory #a1");
  expect(sentence("webhook", { service: "gh", label: "pushes", outcome: { kind: "agent" } })).toBe(
    "Listening to gh as pushes, agent",
  );
  expect(sentence("webhook", { service: "gh", label: "pushes" })).toBe("Listening to gh as pushes");
  expect(sentence("mystery", { a: 1 })).toBe("Called mystery a: 1");
});

test("open, the request tools and the database tools each say what they will do", () => {
  expect(sentence("open", { pointer: "app#store" }, "ask")).toBe("Open app#store");
  expect(sentence("grpc", { service: "bank", method: "linden.Bank/CreatePayment" }, "ask")).toBe("Call bank linden.Bank/CreatePayment");
  expect(sentence("graphql", { service: "tasks", query: "mutation {\n  x\n}" }, "ask")).toBe("Call tasks mutation {");
  expect(sentence("elasticsearch", { service: "search", method: "post", path: "/_bulk" }, "ask")).toBe("Call search POST /_bulk");
  expect(sentence("mysql", { service: "crm", statement: "UPDATE leads\nSET x = 1" }, "ask")).toBe("Run on crm UPDATE leads");
  expect(sentence("postgres", { service: "shop", statement: "select 1" })).toBe("Ran on shop select 1");
  expect(sentence("mongodb", { service: "crm", command: { insert: "customers", documents: [] } }, true)).toBe("Running on crm insert customers");
  expect(sentence("redis", { service: "cache", command: ["DEL", "session:1"] }, "ask")).toBe("Run on cache DEL session:1");
});

test("mouse and keyboard calls name the window by its title while it is open", () => {
  report([{ id: "aaaaaaaaaaaa", app: "notes", shows: null, title: "Notes", state: "front", opened_by: "user" }]);
  expect(sentence("mouse", { action: "double_click", window: "window#aaaaaaaaaaaa" })).toBe("Double-clicked in Notes");
  expect(sentence("mouse", { action: "hover", window: "window#bbbbbbbbbbbb" }, true)).toBe("Pointing in a window");
  expect(sentence("keyboard", { keys: ["ctrl", "s"], window: "window#aaaaaaaaaaaa" })).toBe("Pressed ctrl s in Notes");
  expect(sentence("keyboard", { text: "hello\nworld", window: "x" }, "ask")).toBe("Type “hello” in a window");
});

test("a mapping argument becomes display pairs", () => {
  expect(pairsOf({ tag: ["a", "b"], deep: { x: 1 }, n: 2, none: null })).toEqual([
    ["tag", "a"],
    ["tag", "b"],
    ["deep", '{"x":1}'],
    ["n", "2"],
    ["none", ""],
  ]);
});

test("a REST call reads as a request with its placeholders filled", () => {
  const request = restRequest({
    service: "gh",
    endpoint: "/repos/{owner}/{repo}",
    path_params: { owner: "amit" },
    query_params: { page: 2 },
    headers: { accept: "json" },
    body: '{"a":1}',
  });
  expect(request).toEqual({
    method: "GET",
    service: "gh",
    endpoint: "/repos/{owner}/{repo}",
    path: "/repos/amit/{repo}",
    query: "page=2",
    url: "/repos/amit/{repo}?page=2",
    pathParams: [["owner", "amit"]],
    queryParams: [["page", "2"]],
    headers: [["accept", "json"]],
    body: { a: 1 },
  });
  expect(restRequest({ endpoint: "/x", body: null }).url).toBe("/x");
  expect(restRequest({}).body).toBeUndefined();
});

test("a search call reads as its query, services and limit", () => {
  expect(searchQueryOf({ query: "q", services: "gh", limit: 5 })).toEqual({ query: "q", services: ["gh"], limit: "5" });
});

test("a failure is read off the result's shape", () => {
  expect(envelopeOf('{"refusal":"denied"}')).toEqual({ ok: false, error: "denied" });
  expect(envelopeOf('{"status":404,"elapsed_ms":3}')).toEqual({ ok: false, error: "HTTP 404" });
  expect(envelopeOf('{"status":200,"elapsed_ms":3}')).toEqual({ ok: true, error: "" });
  expect(envelopeOf('{"exit_code":2}')).toEqual({ ok: false, error: "exit:2" });
  expect(envelopeOf("{nope}")).toEqual({ ok: true, error: "" });
  expect(envelopeOf("plain")).toEqual({ ok: true, error: "" });
});

test("a size reads in bytes or kilobytes", () => {
  expect(sizeOf(512)).toBe("512 B");
  expect(sizeOf(2048)).toBe("2.0 KB");
});
