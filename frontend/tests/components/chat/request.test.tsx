// A tool call's request drawn from its arguments alone, each in its channel's own idiom, with copy and replay.
import "@/components/os/apps";
import { afterEach, expect, spyOn, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  InputBand,
  KeyValues,
  MethodTag,
  Note,
  RequestCard,
  Segments,
  Terminal,
  Ticket,
  TimerLine,
  bashScriptOf,
  specsOf,
} from "@/components/chat/request";

afterEach(() => {
  delete document.documentElement.dataset.motion;
});

function card(name: string, args: unknown, curl?: string) {
  return render(<RequestCard name={name} args={args} curl={curl} />);
}

function band(label: string) {
  return screen.getByText(label, { selector: "span.font-medium" });
}

test("an install's specs are each a name and a file; anything else is dropped", () => {
  expect(specsOf([{ name: "github", file: "/files/gh.json" }, { name: "slack" }, { file: "x" }, "bad"])).toEqual([
    { name: "github", file: "/files/gh.json" },
    { name: "slack", file: "" },
  ]);
  expect(specsOf("nope")).toEqual([]);
});

test("a bash script comes from the script field, else nothing", () => {
  expect(bashScriptOf({ script: "ls" })).toBe("ls");
  expect(bashScriptOf(null)).toBe("");
});

test("a search shows its query, each scope and its limit, and copies the query", async () => {
  const writes = spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  card("search", { query: "list repos", services: ["github"], limit: 5 });
  expect(band("Query")).toBeTruthy();
  expect(screen.getByText("list repos")).toBeTruthy();
  expect(screen.getByText("limit 5")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Copy the query" }));
  await waitFor(() => expect(writes).toHaveBeenCalledWith("list repos"));
  writes.mockRestore();
});

test("a refused copy does not throw", async () => {
  const writes = spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("no"));
  card("python", { code: "print(1)" });
  fireEvent.click(screen.getByRole("button", { name: "Copy the code" }));
  await waitFor(() => expect(writes).toHaveBeenCalled());
  writes.mockRestore();
});

test("a fetch lists each operation under its service", () => {
  card("fetch", { service: "github", keys: ["repos/list", "orgs/list"] });
  expect(screen.getByText("2 asked")).toBeTruthy();
  expect(screen.getByText("orgs/list")).toBeTruthy();
});

test("an install, a check, an update and an uninstall name their services", () => {
  const install = card("install", { tool: "rest", specs: [{ name: "github", file: "/files/gh.json" }] });
  expect(band("Install")).toBeTruthy();
  expect(screen.getByText("rest · 1")).toBeTruthy();
  install.unmount();
  const check = card("install", { dry_run: true, tool: "rest", specs: [] });
  expect(band("Check")).toBeTruthy();
  check.unmount();
  const update = card("update", { tool: "rest", specs: [{ name: "slack" }] });
  expect(band("Update")).toBeTruthy();
  expect(screen.getByText("slack")).toBeTruthy();
  update.unmount();
  const checkUpdate = card("update", { dry_run: true, specs: [] });
  expect(band("Check")).toBeTruthy();
  checkUpdate.unmount();
  card("uninstall", { names: ["github", "slack"] });
  expect(band("Uninstall")).toBeTruthy();
  expect(screen.getByText("2")).toBeTruthy();
});

test("a toolkit call names the tools asked for", () => {
  card("Toolkit", { names: ["rest"] });
  expect(screen.getByText("1 asked")).toBeTruthy();
});

test("a REST call shows its request line with the path filled, its tabs and its curl", async () => {
  const writes = spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  card(
    "rest",
    {
      service: "github",
      method: "post",
      endpoint: "/repos/{owner}/issues",
      path_params: { owner: "ada" },
      query_params: { page: 2 },
      headers: { Accept: "json" },
      body: '{"title":"Bug"}',
    },
    "curl -X POST https://api.github.com",
  );
  expect(screen.getByText("POST")).toBeTruthy();
  expect(screen.getByTitle("owner").textContent).toBe("ada");
  expect(screen.getByText("?page=2")).toBeTruthy();
  expect(screen.getByText("2 params · 1 headers · a body")).toBeTruthy();
  expect(screen.getByText("path")).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", { name: /Headers/ }));
  expect(screen.getByText("Accept")).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", { name: "Body" }));
  expect(screen.getByText("title")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "curl" }));
  expect(screen.getByText("live credential")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Copy curl" }));
  await waitFor(() => expect(writes).toHaveBeenCalledWith("curl -X POST https://api.github.com"));
  writes.mockRestore();
});

test("a REST body that is not JSON shows as its text, and a bare call has no tabs", () => {
  const plain = card("web", { method: "PUT", endpoint: "/x", body: "raw text" });
  fireEvent.click(screen.getByRole("tab", { name: "Body" }));
  expect(screen.getByText("raw text")).toBeTruthy();
  plain.unmount();
  card("rest", { endpoint: "/user" });
  expect(screen.getByText("GET")).toBeTruthy();
  expect(screen.queryByRole("tablist")).toBeNull();
});

test("an old Postgres statement shows its source, lines and params", () => {
  card("Postgres", { statement: "select 1\nfrom t", source_id: "main", params: [5] });
  expect(screen.getByText("main")).toBeTruthy();
  expect(screen.getByText("$1")).toBeTruthy();
  expect(screen.getByText("2")).toBeTruthy();
});

test("an old Postgres statement with no source names the database", () => {
  card("Postgres", { statement: "select 1", params: { id: 3 } });
  expect(screen.getByText("database")).toBeTruthy();
  expect(screen.getByText("id")).toBeTruthy();
});

test("a python call and a bash call each show their code", () => {
  const python = card("python", { code: "print(1)" });
  expect(screen.getByText("python · sandbox · no network")).toBeTruthy();
  python.unmount();
  card("bash", { script: "ls\n  -la\n" });
  expect(screen.getByText("sh · sandbox · no network")).toBeTruthy();
  expect(screen.getByText("ls")).toBeTruthy();
  expect(screen.getByText("$")).toBeTruthy();
});

test("a web search shows its query and a web read its address", () => {
  const query = card("Web", { query: "bun runtime", k: 3 });
  expect(screen.getByText("bun runtime")).toBeTruthy();
  expect(screen.getByText("k 3")).toBeTruthy();
  query.unmount();
  const read = card("Web", { type: "fetch", link: "https://bun.sh/docs", view: "links" });
  expect(band("Address")).toBeTruthy();
  expect(screen.getByText("bun.sh")).toBeTruthy();
  expect(screen.getByText("/docs")).toBeTruthy();
  expect(screen.getByText("links")).toBeTruthy();
  read.unmount();
  card("Web", { link: "not a url" });
  expect(screen.getByText("not a url")).toBeTruthy();
});

test("a fold names its pointers and a read of nothing names the table", () => {
  const fold = card("fold", { first: "result#0123456789ab", last: "result#ba9876543210" });
  expect(band("Pointers")).toBeTruthy();
  fold.unmount();
  card("read", { offset: 20 });
  expect(band("Table")).toBeTruthy();
  expect(screen.getByText("from 20")).toBeTruthy();
  expect(screen.getByText("every result of this chat")).toBeTruthy();
});

test("a spawn shows its brief and the results it carries", () => {
  card("Spawn", { goal: "Find the bug", pointers: [{ hash: "#0123456789ab", description: "the log" }, "odd"] });
  expect(screen.getByText("Find the bug")).toBeTruthy();
  expect(screen.getByText("2 results — nothing else from this conversation")).toBeTruthy();
  expect(screen.getByText("the log")).toBeTruthy();
});

test("a spawn that carries nothing says so", () => {
  card("Spawn", { goal: "Go" });
  expect(screen.getByText("nothing from this conversation")).toBeTruthy();
});

test("the memory calls show the note, the query, the new version and what to forget", () => {
  const remember = card("remember", { kind: "procedure", body: "Deploy on Fridays" });
  expect(screen.getByText("procedure")).toBeTruthy();
  expect(screen.getByText("Deploy on Fridays")).toBeTruthy();
  remember.unmount();
  const recall = card("recall", { query: "deploys", k: 2 });
  expect(screen.getByText("deploys")).toBeTruthy();
  expect(screen.getByText("k 2")).toBeTruthy();
  recall.unmount();
  const revise = card("revise", { id: 9, body: "Deploy on Mondays" });
  expect(band("Memory #9")).toBeTruthy();
  expect(screen.getByText("the new version")).toBeTruthy();
  revise.unmount();
  const reviseNothing = card("revise", { id: 9 });
  expect(screen.getByText("the new version")).toBeTruthy();
  reviseNothing.unmount();
  card("forget", { id: 9 });
  expect(screen.getByText("to forget")).toBeTruthy();
});

test("the timer calls show the timer, the query and what to remove", () => {
  const set = card("schedule", { id: "t1", label: "standup", cron: "0 9 * * *", outcome: { kind: "notify", message: "Standup now" } });
  expect(band("Timer t1")).toBeTruthy();
  expect(screen.getByText("standup")).toBeTruthy();
  expect(screen.getByText("Standup now")).toBeTruthy();
  set.unmount();
  const fresh = card("schedule", { cron: "0 9 * * *" });
  expect(band("Timer")).toBeTruthy();
  fresh.unmount();
  const all = card("scheduled", {});
  expect(screen.getByText("every timer")).toBeTruthy();
  all.unmount();
  const some = card("scheduled", { query: "standup", count: 3 });
  expect(screen.getByText("count 3")).toBeTruthy();
  some.unmount();
  card("unschedule", { id: "t1" });
  expect(screen.getByText("to remove")).toBeTruthy();
});

test("the reminder calls show the ticket, the move and the cancel", () => {
  const remind = card("Remind", { fire_at: 1766221200, message: "Call Ada", channel: "slack" });
  expect(screen.getByText("on slack")).toBeTruthy();
  expect(screen.getByText("Call Ada")).toBeTruthy();
  remind.unmount();
  const move = card("Reschedule", { reminder_id: 4, fire_at: 0, message: "" });
  expect(band("Reminder #4")).toBeTruthy();
  expect(screen.getByText("moves to")).toBeTruthy();
  move.unmount();
  const cancel = card("Cancel", { reminder_id: 4 });
  expect(screen.getByText("to cancel")).toBeTruthy();
  cancel.unmount();
  const agenda = card("Timers", { limit: 5 });
  expect(screen.getByText("up to 5")).toBeTruthy();
  agenda.unmount();
  card("Timers", {});
  expect(screen.getByText("what is coming")).toBeTruthy();
});

test("the manual names its topic or the index", () => {
  const topic = card("Man", { topic: "fold", offset: 100 });
  expect(screen.getByText("fold")).toBeTruthy();
  expect(screen.getByText("from character 100")).toBeTruthy();
  topic.unmount();
  card("Man", {});
  expect(screen.getByText("the index of topics")).toBeTruthy();
});

test("a question shows its words and options", () => {
  card("Ask", { question: "Which colour?", kind: "single", options: ["red", "blue"] });
  expect(screen.getByText("Which colour?")).toBeTruthy();
  expect(screen.getByText("blue")).toBeTruthy();
});

test("a render call names its components", () => {
  const describe = card("Render", { action: "describe", types: ["chart"] });
  expect(screen.getByText("describe")).toBeTruthy();
  expect(screen.getByText("chart")).toBeTruthy();
  describe.unmount();
  card("Render", {});
  expect(screen.getByText("the catalog")).toBeTruthy();
});

test("a websocket call names its service, stream and inputs", () => {
  card("Websocket", { action: "open", output: "text", service: "discord", stream: "gateway", inputs: { channel: "support" } });
  expect(screen.getByText("open · text")).toBeTruthy();
  expect(screen.getByText("gateway")).toBeTruthy();
  expect(screen.getByText("support")).toBeTruthy();
});

test("a webhook call names its service, outcome and registration", () => {
  card("webhook", {
    service: "github",
    label: "new PRs",
    outcome: { kind: "agent", context: "Review it" },
    registration: { method: "POST", endpoint: "/hooks" },
  });
  expect(screen.getByText("new PRs")).toBeTruthy();
  expect(screen.getByText("POST /hooks")).toBeTruthy();
  expect(screen.getByText("Review it")).toBeTruthy();
});

test("an audio and a video call name the file and the moment", () => {
  const audio = card("Audio", { action: "seek", at: 12, name: "song.mp3" });
  expect(screen.getByText("seek · at 12 s")).toBeTruthy();
  expect(screen.getByText("song.mp3")).toBeTruthy();
  audio.unmount();
  card("Video", { action: "play", staged_file: "/files/clip.mp4" });
  expect(band("Video")).toBeTruthy();
  expect(screen.getByText("/files/clip.mp4")).toBeTruthy();
});

test("a gRPC call shows its method, message and headers", () => {
  card("grpc", { service: "orders", method: "Get", message: { id: 1 }, headers: { auth: "x" } });
  expect(screen.getByText("RPC")).toBeTruthy();
  expect(screen.getByText("Get")).toBeTruthy();
  expect(screen.getByText("a message")).toBeTruthy();
  expect(screen.getByText("auth")).toBeTruthy();
});

test("a gRPC stream counts its messages", () => {
  card("grpc", { service: "orders", method: "Put", message: [{ id: 1 }, { id: 2 }] });
  expect(screen.getByText("2 messages")).toBeTruthy();
});

test("a GraphQL call shows its operation, variables and headers", () => {
  card("graphql", { service: "countries", query: "{ countries { code } }", variables: { first: 2 }, headers: { auth: "x" } });
  expect(band("Variables")).toBeTruthy();
  expect(screen.getByText("1 headers")).toBeTruthy();
  expect(screen.getByText("header")).toBeTruthy();
});

test("a SQLite and a Postgres statement number their params their own way", () => {
  const sqlite = card("sqlite", { service: "local", statement: "select ?", params: ["a", 2] });
  expect(screen.getByText("?1")).toBeTruthy();
  expect(screen.getByText("?2")).toBeTruthy();
  sqlite.unmount();
  card("postgres", { service: "main", statement: "select $1", params: [{ a: 1 }] });
  expect(screen.getByText("$1")).toBeTruthy();
});

test("every SQL tool draws its statement, and its params in its own shape", () => {
  const mysql = card("mysql", { service: "crm", statement: "select ?", params: ["a"] });
  expect(screen.getByText("?1")).toBeTruthy();
  mysql.unmount();
  const clickhouse = card("clickhouse", { service: "metrics", statement: "select {env:String}", params: { env: "test" } });
  expect(screen.getByText("env")).toBeTruthy();
  clickhouse.unmount();
  card("bigquery", { service: "warehouse", statement: "select 1", params: [{ name: "id", type: "INT64", value: 7 }] });
  expect(screen.getByText("@id")).toBeTruthy();
  expect(screen.getByText("INT64")).toBeTruthy();
  expect(screen.getByText("7")).toBeTruthy();
});

test("an Elasticsearch call shows its request line, its query and its body", () => {
  card("elasticsearch", { service: "search", method: "POST", path: "/_bulk", query: { refresh: "true" }, body: [{ index: {} }, { title: "x" }] });
  expect(screen.getByText("/_bulk")).toBeTruthy();
  expect(screen.getByText("refresh")).toBeTruthy();
  expect(screen.getByText("2 lines")).toBeTruthy();
});

test("a Redis command shows its words, and an open shows what it opens", () => {
  const redis = card("redis", { service: "cache", command: ["DEL", "session:1"] });
  expect(screen.getByText("DEL session:1")).toBeTruthy();
  redis.unmount();
  card("open", { pointer: "app#store" });
  expect(band("Open")).toBeTruthy();
});

test("a MongoDB command shows its service and database", () => {
  card("mongodb", { service: "atlas", database: "shop", command: { find: "orders" } });
  expect(screen.getByText("shop")).toBeTruthy();
  expect(screen.getByText("atlas")).toBeTruthy();
});

test("a click replays on a sketch, at once when motion is off", async () => {
  document.documentElement.dataset.motion = "reduce";
  card("mouse", { action: "right_click", window: "window#abc", x: 100, y: 50, scroll_y: 3 });
  expect(screen.getByRole("img", { name: "right click at x 100, y 50" })).toBeTruthy();
  expect(screen.getByText("scroll 3")).toBeTruthy();
  await waitFor(() => expect(document.querySelector(".bg-popover")).toBeTruthy());
});

test("a double click and a scroll each replay their own way", async () => {
  document.documentElement.dataset.motion = "reduce";
  const double = card("mouse", { action: "double_click", window: "w", x: 10, y: 10 });
  await waitFor(() => expect(document.querySelectorAll("circle")).toHaveLength(2));
  double.unmount();
  card("mouse", { action: "scroll", window: "w", x: 10, y: 10 });
  await waitFor(() => expect(document.querySelector(".-translate-y-1\\/3")).toBeTruthy());
});

test("keys replay as keycaps with their faces, and Replay plays them again", () => {
  document.documentElement.dataset.motion = "reduce";
  card("keyboard", { keys: ["Control", "c"] });
  expect(screen.getByText("Ctrl")).toBeTruthy();
  expect(screen.getByText("c")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Replay" }));
  expect(screen.getByText("keys")).toBeTruthy();
});

test("typed text replays letter by letter once it comes into view", async () => {
  const real = globalThis.IntersectionObserver;
  globalThis.IntersectionObserver = class {
    constructor(private readonly callback: (entries: { isIntersecting: boolean }[]) => void) {}
    observe() {
      this.callback([{ isIntersecting: true }]);
    }
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
  try {
    card("keyboard", { text: "hi" });
    expect(screen.getByText("text")).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText("hi")).toHaveLength(2));
  } finally {
    globalThis.IntersectionObserver = real;
  }
});

test("forks, new chats, joins, stops, tells and ps each say what they do", () => {
  const fork = card("fork", { task: "Check logs", wait: false, pointers: ["result#0123456789ab"] });
  expect(band("Task")).toBeTruthy();
  expect(screen.getByText("runs on its own")).toBeTruthy();
  expect(screen.getByText("Check logs")).toBeTruthy();
  fork.unmount();
  const fresh = card("new", { brief: "Start over" });
  expect(band("Brief")).toBeTruthy();
  fresh.unmount();
  const join = card("join", { chats: ["chat#0123456789ab"], first: true, timeout: 30 });
  expect(screen.getByText("the first to end · at most 30 s")).toBeTruthy();
  join.unmount();
  const joinAll = card("join", { chats: [] });
  expect(screen.getByText("every one")).toBeTruthy();
  joinAll.unmount();
  const stop = card("stop", { chats: [] });
  expect(screen.getByText("with every chat they forked")).toBeTruthy();
  stop.unmount();
  const tell = card("tell", { chat: "chat#0123456789ab", text: "Hurry up" });
  expect(screen.getByText("Hurry up")).toBeTruthy();
  tell.unmount();
  card("ps", {});
  expect(screen.getByText("running now")).toBeTruthy();
});

test("an unknown tool shows its arguments, or none", () => {
  const some = card("mystery", { a: 1 });
  expect(band("Arguments")).toBeTruthy();
  some.unmount();
  card("mystery", {});
  expect(screen.getByText("none")).toBeTruthy();
});

test("a band shows its label, meta and aside, and nothing under it without children", () => {
  render(<InputBand label="Label" meta="meta" aside={<span>aside</span>} />);
  expect(screen.getByText("meta")).toBeTruthy();
  expect(screen.getByText("aside")).toBeTruthy();
  render(<Terminal>in a pane</Terminal>);
  expect(screen.getByText("in a pane")).toBeTruthy();
});

test("a timer line says the schedule in words beside the cron, and what a fire does", () => {
  const action = render(<TimerLine cron="0 9 * * *" outcome={{ kind: "action", code: "run()" }} />);
  expect(screen.getByText("0 9 * * *")).toBeTruthy();
  expect(screen.getByText("action")).toBeTruthy();
  action.unmount();
  const odd = render(<TimerLine cron="weird" outcome={{ kind: "agent", context: "Think" }} struck />);
  expect(screen.getByText("weird")).toBeTruthy();
  expect(screen.getByText("Think")).toBeTruthy();
  odd.unmount();
  render(<TimerLine cron="" outcome={{}} />);
  expect(screen.getByText("—")).toBeTruthy();
});

test("a ticket with no moment shows a dash, and a struck one is crossed out", () => {
  render(<Ticket at="soon" message="Later" struck />);
  expect(screen.getByText("—").className).toContain("line-through");
});

test("a note shows its kind, tags and body", () => {
  render(<Note kind="fact" tags={["work"]} body="Ada leads" struck />);
  expect(screen.getByText("#work")).toBeTruthy();
  expect(screen.getByText("Ada leads").className).toContain("line-through");
});

test("a method wears its own ink, and an odd one the quiet ink", () => {
  render(<MethodTag method="delete" />);
  expect(screen.getByText("DELETE").className).toContain("text-madder");
  render(<MethodTag method="brew" />);
  expect(screen.getByText("BREW").className).toContain("text-muted-foreground");
});

test("key values show where each rides", () => {
  render(<KeyValues rows={[["owner", "ada", "path"], ["page", "2"]]} />);
  expect(screen.getByText("path")).toBeTruthy();
  expect(screen.getByText("2")).toBeTruthy();
});

test("segments mark the one chosen and send a pick", () => {
  const picked: string[] = [];
  render(<Segments value="a" onChange={(v) => picked.push(v)} options={[{ value: "a", label: "A", meta: 3 }, { value: "b", label: "B" }]} />);
  expect(screen.getByRole("tab", { name: /A/ }).getAttribute("aria-selected")).toBe("true");
  fireEvent.click(screen.getByRole("tab", { name: "B" }));
  expect(picked).toEqual(["b"]);
});
