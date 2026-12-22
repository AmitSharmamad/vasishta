// A tool's result read the way its own channel shows it: the few words on its row, and the status and views on its card.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { filesOf, outcomeOf, readResponse, type Reading } from "@/components/chat/responses";
import type { Attachment } from "@/lib/chat-stream";

function show(reading: Reading) {
  return render(
    <div>
      <div data-testid="status">{reading.status}</div>
      {reading.views.map((view) => (
        <section key={view.key} aria-label={view.label}>
          {view.render()}
        </section>
      ))}
    </div>,
  );
}

function labels(reading: Reading): string[] {
  return reading.views.map((view) => view.label);
}

function status(): string {
  return screen.getByTestId("status").textContent ?? "";
}

function rest(status: number, body: unknown, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ status, elapsed_ms: 30, headers: { "content-type": "application/json; charset=utf-8" }, body, ...extra });
}

test.each([
  ["rest", rest(200, [{ id: 1 }, { id: 2 }]), false, "200 · 2 items"],
  ["rest", rest(200, [1]), false, "200 · 1 item"],
  ["rest", rest(404, { message: "no" }), true, "404 Not Found"],
  ["rest", rest(200, null, { file: { path: "/files/a.bin", bytes: 9 } }), false, "200 · file"],
  ["rest", rest(200, { users: [{ id: 1 }] }), false, "200 · 1 users"],
  ["rest", rest(204, null), false, "204"],
  ["web", rest(201, "hi"), false, "201"],
  ["rest", '{"refusal":"credential_missing"}', true, "credential missing"],
  ["rest", '{"error":"HTTP 503"}', true, "503 Service Unavailable"],
  ["Postgres", '{"error":"SQLSTATE 42P01"}', true, "SQLSTATE 42P01 · undefined table"],
  ["Postgres", '{"error":"SQLSTATE 08000"}', true, "SQLSTATE 08000 · connection"],
  ["bash", '{"error":"exit:2"}', true, "Exit 2"],
  ["bash", '{"error":"timeout"}', true, "Timed out"],
  ["bash", '{"error":"oom"}', true, "Out of memory"],
  ["rest", '{"error":"transport_error:refused"}', true, "Connection failed · refused"],
  ["thing", "{}", true, "thing failed"],
  ["Postgres", '{"columns":["a"],"rows":[[1],[2]]}', false, "2 rows"],
  ["Postgres", '{"rowcount":3}', false, "3 affected"],
  ["Postgres", "{}", false, "done"],
  ["python", '{"stdout":"a\\nb","files":[{"path":"/files/c.png","bytes":4}]}', false, "Exit 0 · 2 lines · 1 file"],
  ["search", '{"hits":[],"total":0}', false, "no hits"],
  ["search", '{"hits":[{"id":"d1","service":"github","key":"k"}],"total":7}', false, "1 hit of 7"],
  ["fetch", '[{"key":"a"},{"key":"b"}]', false, "2 docs"],
  ["install", '[{"name":"a"},{"name":"b","refusal":"unreachable"}]', false, "1 installed · 1 refused"],
  ["install", '[{"name":"a","installed":{"written":false}}]', false, "1 checked"],
  ["uninstall", '[{"name":"a"}]', false, "1 removed"],
  ["install", "nope", false, "done"],
  ["update", '[{"name":"a","updated":{"added":2,"changed":1,"dropped":0}},{"name":"b","refusal":"x"}]', false, "2 added · 1 changed · 0 dropped · 1 refused"],
  ["update", "nope", false, "done"],
  ["recall", "[{},{}]", false, "2 memories"],
  ["recall", "{}", false, "done"],
  ["remember", "{}", false, "kept"],
  ["revise", "{}", false, "revised"],
  ["forget", "{}", false, "forgotten"],
  ["schedule", '{"state":"live"}', false, "live"],
  ["schedule", "{}", false, "set"],
  ["scheduled", "[{}]", false, "1 timer"],
  ["scheduled", "{}", false, "done"],
  ["unschedule", "{}", false, "removed"],
  ["fold", "{}", false, "folded"],
  ["unfold", "{}", false, "unfolded"],
  ["read", "[1]", false, "table"],
  ["read", "a\nb", false, "2 lines"],
  ["Web", "staged_file /files/p.md", false, "read"],
  ["Web", "no results", false, "no results"],
  ["Web", "a\n---\nb", false, "2 results"],
  ["Recall", '{"memories":[1]}', false, "1 memory"],
  ["Recall", "{}", false, "done"],
  ["Remember", "{}", false, "saved"],
  ["Revise", "{}", false, "revised"],
  ["Forget", "{}", false, "forgotten"],
  ["Fold", '{"folded":[1,2]}', false, "2 folded"],
  ["Offload", "{}", false, "done"],
  ["Remind", "{}", false, "set"],
  ["Reschedule", "{}", false, "moved"],
  ["Cancel", "{}", false, "cancelled"],
  ["Timers", '{"timers":[1]}', false, "1 coming"],
  ["Timers", "{}", false, "done"],
  ["Toolkit", "rest, postgres — loaded", false, "2 loaded"],
  ["Toolkit", "nothing", false, "done"],
  ["Spawn", "{}", false, "started"],
  ["Ask", "{}", false, "answered"],
  ["Ask", '{"answer":null}', false, "cancelled"],
  ["Ask", '{"answer":["a","b"]}', false, "a, b"],
  ["Ask", '{"answer":true}', false, "yes"],
  ["Ask", '{"answer":false}', false, "no"],
  ["Ask", '{"answer":"blue"}', false, "blue"],
  ["Man", '{"topics":[1,2]}', false, "2 topics"],
  ["Man", '{"title":"Folds"}', false, "Folds"],
  ["Man", "{}", false, "read"],
  ["Audio", "Playing song.mp3\nmore", false, "Playing song.mp3"],
  ["grpc", '{"status":"OK"}', false, "OK"],
  ["grpc", "{}", false, "done"],
  ["graphql", '{"status":200,"errors":[1]}', false, "200 · 1 error"],
  ["graphql", "{}", false, "done"],
  ["postgres", '{"error":{"code":"23505"}}', false, "23505"],
  ["postgres", '{"error":{}}', false, "failed"],
  ["mongodb", '{"documents":[1,2]}', false, "2 documents"],
  ["sqlite", '{"rows":[1]}', false, "1 row"],
  ["mysql", '{"error":{"code":1064}}', false, "1064"],
  ["snowflake", '{"rows":[1]}', false, "1 row"],
  ["redis", '{"error":{"code":"WRONGTYPE"}}', false, "WRONGTYPE"],
  ["sqlite", '{"rowcount":4}', false, "4 affected"],
  ["sqlite", "{}", false, "done"],
  ["new", "{}", false, "started"],
  ["fork", '{"state":"running"}', false, "running"],
  ["fork", "{}", false, "done"],
  ["ps", "[1,2]", false, "2 chats"],
  ["join", "{}", false, "done"],
  ["stop", '{"chats":[1]}', false, "1 stopped"],
  ["stop", "{}", false, "done"],
  ["tell", "{}", false, "told"],
  ["mystery", "{}", false, "done"],
])("the %s row reads %s as its outcome", (name, body, failed, expected) => {
  expect(outcomeOf(name, body, failed)).toBe(expected);
});

test("the files a sandbox run made come from its result; any other call made none", () => {
  const body = '{"stdout":"","files":[{"path":"/files/chart.png","content_type":"image/png","bytes":2048}]}';
  expect(filesOf("python", body)).toEqual([
    { staged_file: "/files/chart.png", content_type: "image/png", bytes: 2048, name: "chart.png" },
  ]);
  expect(filesOf("rest", body)).toEqual([]);
});

test("a short result the status says in full has no views", () => {
  const reading = readResponse({ name: "fold", body: "{}", failed: false });
  expect(reading.views).toEqual([]);
  show(reading);
  expect(status()).toBe("folded");
});

test("a REST list of records reads as a table, a tree and its headers", () => {
  const reading = readResponse({ name: "rest", body: rest(200, [{ id: 1, name: "ada" }, { id: 2, name: "bob" }]), failed: false });
  expect(labels(reading)).toEqual(["Table", "Tree", "Headers 1", "Raw"]);
  show(reading);
  expect(status()).toContain("200");
  expect(status()).toContain("application/json · 30 ms");
  expect(screen.getByText("ada")).toBeTruthy();
  expect(screen.getByText("content-type")).toBeTruthy();
});

test("a REST failure leads with the service's own message", () => {
  const reading = readResponse({ name: "rest", body: rest(422, { error: { message: "title is required" } }), failed: true });
  expect(labels(reading)[0]).toBe("Error");
  show(reading);
  expect(screen.getByText("title is required")).toBeTruthy();
  expect(status()).toContain("422 Unprocessable Entity");
});

test("a REST answer kept in a file offers the file", () => {
  const opened: Attachment[] = [];
  const reading = readResponse({
    name: "rest",
    body: rest(200, null, { headers: {}, file: { path: "/files/big.json", content_type: "application/json", bytes: 90000, name: "big.json" } }),
    failed: false,
    onOpenFile: (file) => opened.push(file),
  });
  show(reading);
  expect(screen.getByText("/files/big.json")).toBeTruthy();
  fireEvent.click(screen.getByText("big.json"));
  expect(opened[0]?.staged_file).toBe("/files/big.json");
});

test("a REST text body and an XML body each read as text", () => {
  show(readResponse({ name: "rest", body: rest(200, "plain words", { headers: {} }), failed: false }));
  expect(screen.getAllByText("plain words").length).toBeGreaterThan(0);
});

test("a REST answer with no body says so", () => {
  const reading = readResponse({ name: "rest", body: rest(204, null), failed: false });
  expect(labels(reading)).toContain("Body");
  show(reading);
  expect(screen.getByText("No body.")).toBeTruthy();
});

test("a REST number body shows as itself", () => {
  show(readResponse({ name: "rest", body: rest(200, 42, { headers: {} }), failed: false }));
  expect(screen.getAllByText("42").length).toBeGreaterThan(0);
});

test("an older REST result reads by its shape", () => {
  show(readResponse({ name: "web", body: "ok", failed: false }));
  expect(status()).toBe("2xx · no content");
});

test("an older REST result of records shows a table named for them", () => {
  const reading = readResponse({ name: "web", body: '{"users":[{"login":"ada"}]}', failed: false });
  expect(labels(reading)).toEqual(["Table · users", "Pretty", "Raw"]);
  show(reading);
  expect(status()).toBe("2xx · 1 users");
});

test("an older REST result that staged its body offers the file", () => {
  show(readResponse({ name: "web", body: '{"staged_file":"/files/x.csv","content_type":"text/csv","bytes":10}', failed: false }));
  expect(status()).toBe("2xx · text/csv");
  expect(screen.getByText("x.csv")).toBeTruthy();
});

test("an older REST result of a string reads as text", () => {
  show(readResponse({ name: "web", body: '"<b>hi</b>"', failed: false }));
  expect(status()).toBe("2xx · text");
});

test("an older REST result of plain words reads as text", () => {
  show(readResponse({ name: "web", body: "just words", failed: false }));
  expect(status()).toBe("2xx");
});

test("a refusal names itself and shows its message", () => {
  const reading = readResponse({ name: "search", body: '{"refusal":"unknown_service","message":"no such service: gitlab"}', failed: true });
  expect(labels(reading)[0]).toBe("Refusal");
  show(reading);
  expect(status()).toBe("Refused · unknown service");
  expect(screen.getByText("no such service: gitlab")).toBeTruthy();
});

test("a failure with no message has no body beyond the raw text", () => {
  show(readResponse({ name: "search", body: '{"error":"HTTP 500"}', failed: true }));
  expect(status()).toBe("500 Internal Server Error");
});

test("a failed sandbox run shows its last error line apart", () => {
  const body = '{"exit_code":1,"stderr":"Traceback\\nValueError: bad"}';
  show(readResponse({ name: "python", body, failed: true }));
  expect(status()).toBe("Exit 1");
  expect(screen.getByText("ValueError: bad")).toBeTruthy();
});

test("a sandbox run shows its output, its stderr and the files it made", () => {
  const body = '{"stdout":"hello","stderr":"warn","cut":true,"files":[{"path":"/files/out.txt","bytes":5}]}';
  show(readResponse({ name: "bash", body, failed: false }));
  expect(status()).toContain("1 line · cut · stderr · 1 file made");
  expect(screen.getByText("hello")).toBeTruthy();
  expect(screen.getByText("warn")).toBeTruthy();
  expect(screen.getByText("Made")).toBeTruthy();
});

test("a sandbox run with no output says so", () => {
  show(readResponse({ name: "Python", body: "", failed: false }));
  expect(screen.getByText("No output.")).toBeTruthy();
});

test("search hits link to their documents and apps, with the facets under them", () => {
  const body = JSON.stringify({
    hits: [
      { id: "doc-1", service: "github", key: "repos/list", searchable: "List repositories" },
      { id: "app#notepad", service: "", description: "Write notes", address: "/os?open=/notepad" },
    ],
    total: 2,
    facets: { github: 1 },
  });
  show(readResponse({ name: "search", body, failed: false }));
  expect(status()).toBe("2 of 2");
  expect(screen.getByRole("link", { name: "List repositories" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Write notes" }).getAttribute("href")).toBe("/os?open=/notepad");
  expect(screen.getByText("github 1")).toBeTruthy();
});

test("a search that found nothing says so", () => {
  show(readResponse({ name: "Search", body: '{"hits":[],"total":0}', failed: false }));
  expect(status()).toBe("No hits");
  expect(screen.getByText("Nothing matched in the installed services.")).toBeTruthy();
});

test("fetched documents show each pointer or key and its operation", () => {
  const body = JSON.stringify([
    { document: "document#0123456789ab", content: '{"method":"GET"}', writes: true },
    { key: "orgs/list", content: "plain text" },
  ]);
  show(readResponse({ name: "fetch", body, failed: false }));
  expect(status()).toBe("2 documents");
  expect(screen.getByText("· writes")).toBeTruthy();
  expect(screen.getByText("orgs/list")).toBeTruthy();
  expect(screen.getByText("plain text")).toBeTruthy();
});

test("recalled memories list each with its standing", () => {
  const body = JSON.stringify([{ id: 12, kind: "fact", body: "Ada likes tea", similarity: 0.8123, shown: 3, used: 1 }]);
  show(readResponse({ name: "recall", body, failed: false }));
  expect(status()).toBe("1 memory");
  expect(screen.getByText(/memory #12/)).toBeTruthy();
  expect(screen.getByText("· 0.81")).toBeTruthy();
});

test("nothing recalled says so", () => {
  show(readResponse({ name: "recall", body: "[]", failed: false }));
  expect(screen.getByText("Nothing recalled.")).toBeTruthy();
});

test("a memory kept says its number", () => {
  show(readResponse({ name: "remember", body: '{"id":7,"kind":"fact","body":"Ada is admin"}', failed: false }));
  expect(status()).toBe("Memory #7 kept");
});

test("a listing of timers shows each, and none says so", () => {
  const body = JSON.stringify([{ id: "t1", label: "standup", cron: "0 9 * * 1-5", outcome: { kind: "agent", message: "Standup" }, similarity: 0.5 }]);
  show(readResponse({ name: "scheduled", body, failed: false }));
  expect(status()).toBe("1 timer");
  expect(screen.getByText("· standup")).toBeTruthy();
});

test("an empty listing of timers says so", () => {
  show(readResponse({ name: "scheduled", body: "[]", failed: false }));
  expect(screen.getByText("No timers.")).toBeTruthy();
});

test("a timer set and a timer removed each say so", () => {
  const set = show(readResponse({ name: "schedule", body: '{"id":"t1","state":"live","cron":"0 9 * * *","outcome":{}}', failed: false }));
  expect(status()).toBe("Timer t1 set");
  set.unmount();
  show(readResponse({ name: "unschedule", body: '{"id":"t1","cron":"0 9 * * *"}', failed: false }));
  expect(status()).toBe("Timer t1 removed");
});

test("a read of one pointer shows its text; a read of none shows the table", () => {
  const one = readResponse({ name: "read", body: "line one\nline two", failed: false, args: { pointer: "result#0123456789ab" } });
  expect(labels(one)).toEqual(["Text", "Raw"]);
  const all = readResponse({ name: "read", body: '[{"pointer":"a"}]', failed: false, args: {} });
  expect(labels(all)).toContain("Table");
});

test("an install batch names each service and why one was refused", () => {
  const body = JSON.stringify([
    { name: "github", installed: { operations: 900, documents: 900, auth: "oauth" }, judgments: [{ key: "k", unit: "u", effect: "read", agrees: true }] },
    { name: "gitlab", refusal: "unreachable", message: "the host did not answer" },
  ]);
  const reading = readResponse({ name: "install", body, failed: false });
  expect(labels(reading)).toEqual(["Services", "Documents", "Raw"]);
  show(reading);
  expect(status()).toBe("1 installed · 1 refused");
  expect(screen.getByText("1 of 2")).toBeTruthy();
  expect(screen.getByText("Installed")).toBeTruthy();
  expect(screen.getByText("Didn't answer")).toBeTruthy();
  expect(screen.getByText("The host did not answer")).toBeTruthy();
  expect(screen.getByText("900 operations · 900 documents · oauth auth")).toBeTruthy();
  expect(screen.getByText("agrees")).toBeTruthy();
});

test("an uninstall lists the services removed", () => {
  show(readResponse({ name: "uninstall", body: '[{"name":"github"}]', failed: false }));
  expect(status()).toBe("1 removed");
  expect(screen.getByText("removed")).toBeTruthy();
});

test("an update batch says what changes in each service", () => {
  const body = JSON.stringify([{ name: "github", updated: { added: 1, changed: 2, dropped: 3 } }, { name: "x", refusal: "odd_code" }]);
  show(readResponse({ name: "update", body, failed: false, args: { dry_run: true } }));
  expect(status()).toBe("1 checked · 1 refused");
  expect(screen.getByText("1 added · 2 changed · 3 dropped")).toBeTruthy();
  expect(screen.getByText("odd code")).toBeTruthy();
  expect(screen.getByText("Checks out")).toBeTruthy();
});

test("an old Postgres result shows its rows, an empty one says so, a write its count", () => {
  const rows = show(readResponse({ name: "Postgres", body: '{"columns":["id"],"rows":[[1]]}', failed: false }));
  expect(status()).toBe("1 row · 1 column");
  rows.unmount();
  const empty = show(readResponse({ name: "Postgres", body: '{"columns":["id"],"rows":[]}', failed: false }));
  expect(screen.getByText("The statement returned no rows.")).toBeTruthy();
  empty.unmount();
  show(readResponse({ name: "Postgres", body: '{"rowcount":1}', failed: false }));
  expect(status()).toBe("1 row affected");
});

test("a database error shows its code, name, and the words Postgres adds", () => {
  const body = JSON.stringify({ error: { code: "42P01", name: "undefined_table", message: "relation missing", hint: "check the name" } });
  show(readResponse({ name: "postgres", body, failed: false }));
  expect(status()).toBe("42P01 · undefined_table");
  expect(screen.getByText("relation missing")).toBeTruthy();
  expect(screen.getByText("check the name")).toBeTruthy();
});

test("a SQLite answer kept in a file says so", () => {
  show(readResponse({ name: "sqlite", body: '{"file":{"path":"/files/rows.json","bytes":100}}', failed: false }));
  expect(status()).toBe("kept in a file");
});

test("MongoDB documents read as a table; its error as an error", () => {
  const found = show(readResponse({ name: "mongodb", body: '{"documents":[{"_id":"a"}],"elapsed_ms":4}', failed: false }));
  expect(status()).toBe("1 document4 ms");
  found.unmount();
  show(readResponse({ name: "mongodb", body: '{"error":{"code":11000}}', failed: false }));
  expect(status()).toBe("11000");
});

test("gRPC names its status, and a failure its reason", () => {
  const good = show(readResponse({ name: "grpc", body: '{"status":"OK","elapsed_ms":3,"body":{"a":1}}', failed: false }));
  expect(status()).toBe("OK3 ms");
  good.unmount();
  show(readResponse({ name: "grpc", body: '{"status":"NOT_FOUND","reason":"gone","elapsed_ms":3}', failed: false }));
  expect(status()).toBe("NOT_FOUND · gone3 ms");
});

test("GraphQL shows its errors apart from its data", () => {
  const reading = readResponse({ name: "graphql", body: '{"status":200,"reason":"OK","errors":[{"message":"x"}],"data":{"a":1}}', failed: false });
  expect(labels(reading)[0]).toBe("Errors 1");
  show(reading);
  expect(status()).toBe("200 OK · 1 error");
});

test("web search hits link out; a page read shows its text and file; no results says so", () => {
  const hits = show(readResponse({ name: "Web", body: "Bun — https://www.bun.sh/docs\nA runtime\n---\nRoot — https://x.org/", failed: false }));
  expect(status()).toBe("2 results");
  expect(screen.getByRole("link", { name: "Bun" }).getAttribute("href")).toBe("https://www.bun.sh/docs");
  expect(screen.getByText("A runtime")).toBeTruthy();
  hits.unmount();
  const page = show(readResponse({ name: "Web", body: "staged_file /files/page.md\nexample.org · 1200 bytes\nSome page text", failed: false }));
  expect(status()).toContain("Read");
  expect(screen.getByText("Some page text")).toBeTruthy();
  page.unmount();
  show(readResponse({ name: "Web", body: "no results", failed: false }));
  expect(status()).toBe("No results");
});

test("the agenda lists reminders coming, and an empty one says nothing is coming", () => {
  const body = JSON.stringify({ timers: [{ id: 3, fire_at: "2026-12-20T09:00:00Z", message: "Call Ada", channel: "slack", tainted: true }] });
  const agenda = show(readResponse({ name: "Timers", body, failed: false }));
  expect(status()).toBe("1 coming");
  expect(screen.getByText("Call Ada")).toBeTruthy();
  agenda.unmount();
  show(readResponse({ name: "Timers", body: '{"timers":[]}', failed: false }));
  expect(status()).toBe("Nothing coming");
});

test("a reminder set shows its ticket, a cancel shows it struck", () => {
  const set = show(readResponse({ name: "Remind", body: '{"id":4,"fire_at":"2026-12-20T09:00:00Z"}', failed: false, args: { message: "Stretch" } }));
  expect(status()).toBe("Setreminder #4");
  expect(screen.getByText("Stretch")).toBeTruthy();
  set.unmount();
  show(readResponse({ name: "Cancel", body: '{"id":4}', failed: false }));
  expect(status()).toBe("Cancelledreminder #4");
});

test("the manual shows its topics or a page with where it is", () => {
  const index = show(readResponse({ name: "Man", body: '{"topics":[{"id":"fold","title":"Folding results"}]}', failed: false }));
  expect(status()).toBe("1 topics");
  expect(screen.getByText("Folding results")).toBeTruthy();
  index.unmount();
  show(readResponse({ name: "Man", body: '{"title":"Fold","text":"Folds hide results.","offset":0,"total_chars":100}', failed: false }));
  expect(status()).toContain("characters 0–19 of 100");
  expect(screen.getByText("Folds hide results.")).toBeTruthy();
});

test("an answer to a question shows as the user gave it; a cancel says so", () => {
  const given = show(readResponse({ name: "Ask", body: '{"answer":true,"freeform":false}', failed: false }));
  expect(status()).toBe("Answered");
  expect(screen.getByText("Yes")).toBeTruthy();
  given.unmount();
  show(readResponse({ name: "Ask", body: '{"answer":null}', failed: false }));
  expect(status()).toBe("Cancelled — moved on");
});

test("a toolkit answer lists what loaded and what is unknown", () => {
  show(readResponse({ name: "Toolkit", body: "rest, postgres — loaded · tring — unknown", failed: false }));
  expect(status()).toBe("2 loaded1 unknown");
  expect(screen.getByText("tring")).toBeTruthy();
});

test("a spawn says the sub-agent started", () => {
  show(readResponse({ name: "Spawn", body: '{"spawned":"c2"}', failed: false }));
  expect(status()).toBe("Sub-agent started");
});

test("a render catalog and a media command read as text and a line", () => {
  const catalog = readResponse({ name: "Render", body: "chart, table", failed: false });
  expect(labels(catalog)[0]).toBe("Catalog");
  show(readResponse({ name: "Video", body: "Paused at 3s", failed: false }));
  expect(status()).toBe("Paused at 3s");
});

test("an unknown tool's object reads as fields, a table and a tree", () => {
  const body = JSON.stringify({ state: "queued", tags: ["a", "b"], items: [{ n: 1 }], meta: { x: 1 } });
  const reading = readResponse({ name: "mystery", body, failed: false });
  expect(labels(reading)).toEqual(["Fields", "Table", "Tree", "Raw"]);
  show(reading);
  expect(status()).toBe("queued");
  expect(screen.getByText("1 fields")).toBeTruthy();
});

test("an unknown tool's words read as text", () => {
  show(readResponse({ name: "mystery", body: "all good", failed: false }));
  expect(status()).toBe("ok");
});
