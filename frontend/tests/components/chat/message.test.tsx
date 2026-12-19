// Each transcript entry draws as its kind says, and the cards that wait on the user send back what was picked.
import { expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  AccessCard,
  AssistantAnswer,
  AskSentence,
  CallMark,
  EntryView,
  InjectedMemories,
  Pending,
  PermissionCard,
  QuestionCard,
  Thinking,
  displayToolName,
  gist,
} from "@/components/chat/message";
import type { AccessDecision, Answer, Attachment, Entry, InjectedMemory } from "@/lib/chat-stream";
import type { PermissionCall, PermissionDecision } from "@/lib/permission";

type QuestionEntry = Extract<Entry, { kind: "question" }>;
type PermissionEntry = Extract<Entry, { kind: "permission" }>;

function view(entry: Entry, onOpenFile: (file: Attachment) => void = () => {}) {
  return render(
    <EntryView
      entry={entry}
      isLast
      busy={false}
      onSignIn={() => {}}
      onAnswer={() => {}}
      onDecide={() => {}}
      onPermission={() => {}}
      onOpenFile={onOpenFile}
    />,
  );
}

function question(ask: QuestionEntry["ask"], options: string[] = [], answered?: Answer | null): QuestionEntry {
  return { kind: "question", question: "Which city?", ask, options, answered };
}

function askQuestion(entry: QuestionEntry, isLast = true, busy = false) {
  const answers: (Answer | null)[] = [];
  render(<QuestionCard entry={entry} isLast={isLast} busy={busy} onAnswer={(a) => answers.push(a)} />);
  return answers;
}

function permission(calls: PermissionCall[], decided?: PermissionDecision[]): PermissionEntry {
  return { kind: "permission", calls, decided };
}

function askPermission(entry: PermissionEntry) {
  const said: PermissionDecision[][] = [];
  render(<PermissionCard entry={entry} isLast busy={false} onDecide={(d) => said.push(d)} />);
  return said;
}

function memory(id: string, injected: boolean, extra: Partial<InjectedMemory> = {}): InjectedMemory {
  return { id, kind: "fact", body: `memory ${id}`, answer: injected ? "steers" : "held", injected, ...extra };
}

test("a user message shows its words and its attached files open on a click", () => {
  const opened: Attachment[] = [];
  const file: Attachment = { staged_file: "staged/report.pdf", content_type: "application/pdf", bytes: 10, name: "report.pdf" };
  view({ kind: "user", text: "read this", attachments: [file] }, (f) => opened.push(f));
  expect(screen.getByText("read this")).toBeTruthy();
  fireEvent.click(screen.getByTitle("Open report.pdf"));
  expect(opened).toEqual([file]);
});

test("a message the world wrote names the service, the event and the subscription", () => {
  view({
    kind: "user",
    text: "a push",
    source: { kind: "world", service: "github", event_type: "push", subscription: "repo-watch" },
  });
  expect(screen.getByText("github push · repo-watch")).toBeTruthy();
});

test("an error, a refused sign-in and a note each read as their own line", () => {
  view({ kind: "error", text: "the model failed" });
  expect(screen.getByText("the model failed")).toBeTruthy();
  view({ kind: "auth", text: "signed out" });
  expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/login");
  view({ kind: "note", text: "stopped by you" });
  expect(screen.getByText("stopped by you")).toBeTruthy();
});

test("an approval points to Notifications and names the traits", () => {
  view({ kind: "approval", tool: "rest", service: "github", traits: ["writes", "untrusted"] });
  expect(screen.getByText("on github waits for your approval (writes, untrusted)")).toBeTruthy();
  expect(screen.getByRole("link", { name: /Open Notifications/ }).getAttribute("href")).toBe("/admin/notifications");
});

test("a final answer carries its model and its token counts", () => {
  render(
    <AssistantAnswer
      entry={{
        kind: "answer",
        text: "Paris is the capital.",
        model: "openrouter:deepseek/deepseek-v4",
        usage: { input: 1200, output: 340, cached: 50 },
      }}
    />,
  );
  expect(screen.getByText("Paris is the capital.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Copy answer" })).toBeTruthy();
  expect(screen.getByTitle("Input tokens").textContent).toBe("in 1.2k");
  expect(screen.getByTitle("Output tokens").textContent).toBe("out 340");
  expect(screen.getByTitle("Cached tokens").textContent).toBe("cached 50");
});

test("a live answer has no footer yet", () => {
  render(<AssistantAnswer entry={{ kind: "answer", text: "Still writ", live: true }} />);
  expect(screen.queryByRole("button", { name: "Copy answer" })).toBeNull();
});

test("a folded thought shows its first line and how long it took, and opens on a click", () => {
  render(<Thinking entry={{ kind: "thinking", text: "## Plan\nlook it up", startedAt: 1000, endedAt: 4000 }} />);
  const row = screen.getByRole("button", { expanded: false });
  expect(row.textContent).toContain("Plan");
  expect(row.textContent).toContain("3.0s");
  fireEvent.click(row);
  expect(screen.getByRole("button", { expanded: true })).toBeTruthy();
  expect(screen.getByText("look it up")).toBeTruthy();
});

test("a streaming thought says Thinking", () => {
  render(<Thinking entry={{ kind: "thinking", text: "so far" }} streaming />);
  expect(screen.getByText("Thinking…")).toBeTruthy();
});

test("a step that thought nothing reads Thought and cannot open", () => {
  render(<Thinking entry={{ kind: "thinking", text: "" }} />);
  const row = screen.getByRole("button");
  expect(row.textContent).toContain("Thought");
  expect(row.getAttribute("aria-expanded")).toBeNull();
});

test("a thought's gist drops markdown marks and cuts a long line", () => {
  expect(gist("\n**Bold** `start`\nsecond")).toBe("Bold start");
  expect(gist("x".repeat(130))).toBe(`${"x".repeat(120)}…`);
  expect(gist("")).toBe("");
});

test("weighed memories count what went in and what was held back, and open to each", () => {
  const long = "a".repeat(300);
  render(
    <InjectedMemories
      entry={{
        kind: "memories",
        memories: [
          memory("aaa111", true, { nearness: 0.876, shown: 3, named: 1, last_used: "today", used: true, strength: 0.91 }),
          memory("bbb222", false, { body: long }),
        ],
      }}
    />,
  );
  const row = screen.getByRole("button", { expanded: false });
  expect(row.textContent).toContain("in context");
  expect(row.textContent).toContain("1 memory held back");
  fireEvent.click(row);
  expect(screen.getByText("#aaa111")).toBeTruthy();
  expect(screen.getByText("rings a bell")).toBeTruthy();
  expect(screen.getByText("0.88 near · shown 3 · named 1 · last used today · named on this reply")).toBeTruthy();
  expect(screen.getByText("Held back")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Show all" }));
  expect(screen.getByRole("button", { name: "Show less" })).toBeTruthy();
});

test("a step with no memory shown says so", () => {
  render(<InjectedMemories entry={{ kind: "memories", memories: [] }} />);
  expect(screen.getByText("No memory in context")).toBeTruthy();
});

test("pending says Thinking", () => {
  render(<Pending />);
  expect(screen.getByText("Thinking")).toBeTruthy();
});

test("a yes-or-no question sends true on Yes", () => {
  const answers = askQuestion(question("boolean"));
  fireEvent.click(screen.getByRole("button", { name: "Yes" }));
  expect(answers).toEqual([true]);
});

test("a single-choice question sends the option clicked", () => {
  const answers = askQuestion(question("single", ["Paris", "Rome"]));
  fireEvent.click(screen.getByRole("button", { name: "Rome" }));
  expect(answers).toEqual(["Rome"]);
});

test("a multiple-choice question sends the ticked options", () => {
  const answers = askQuestion(question("multi", ["Paris", "Rome"]));
  fireEvent.click(screen.getAllByRole("checkbox")[1]);
  fireEvent.click(screen.getByRole("button", { name: "Send 1 selected" }));
  expect(answers).toEqual([["Rome"]]);
});

test("a text question sends the typed line on Enter, and Cancel sends nothing back", () => {
  const answers = askQuestion(question("text"));
  const field = screen.getByPlaceholderText("Your answer");
  fireEvent.change(field, { target: { value: "  Lyon  " } });
  fireEvent.keyDown(field, { key: "Enter" });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(answers).toEqual(["Lyon", null]);
});

test("an option question also takes an answer in the user's own words", () => {
  const answers = askQuestion(question("single", ["Paris"]));
  fireEvent.change(screen.getByPlaceholderText("Type an answer"), { target: { value: "Oslo" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(answers).toEqual(["Oslo"]);
});

test("a busy question sends nothing", () => {
  const answers = askQuestion(question("boolean"), true, true);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(answers).toEqual([]);
});

test("an answered question settles into the question and the reply", () => {
  askQuestion(question("multi", ["a", "b"], ["a", "b"]));
  expect(screen.getByText("a, b")).toBeTruthy();
});

test("a cancelled or abandoned question says why it has no reply", () => {
  askQuestion(question("boolean", [], null));
  expect(screen.getByText("Cancelled — the agent moved on")).toBeTruthy();
  askQuestion(question("boolean"), false);
  expect(screen.getByText("Left unanswered")).toBeTruthy();
});

test("a settled yes-or-no answer reads No", () => {
  askQuestion(question("boolean", [], false));
  expect(screen.getByText("No")).toBeTruthy();
});

test("the access card names each folder and sends the decision", () => {
  const said: AccessDecision[] = [];
  render(
    <AccessCard
      entry={{ kind: "access", tool: "bash", paths: ["/Users/me/docs", "/tmp/x"], mounts: ["/host/docs"], script: "ls -la\nwc -l" }}
      isLast
      busy={false}
      onDecide={(d) => said.push(d)}
    />,
  );
  expect(screen.getByText("wants to read 2 folders on this machine")).toBeTruthy();
  expect(screen.getByText("read-only, as /host/docs")).toBeTruthy();
  expect(screen.getByText("for ls -la")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Always allow" }));
  fireEvent.click(screen.getByRole("button", { name: "Allow once" }));
  fireEvent.click(screen.getByRole("button", { name: "Don't allow" }));
  expect(said).toEqual(["always", "once", "reject"]);
});

test("a decided access card settles into what was said", () => {
  render(
    <AccessCard
      entry={{ kind: "access", tool: "bash", paths: ["/a"], mounts: [], script: "", decided: "once" }}
      isLast
      busy={false}
      onDecide={() => {}}
    />,
  );
  expect(screen.getByText("Allowed this once")).toBeTruthy();
  expect(screen.getByText("/a")).toBeTruthy();
});

test("one held call asks in its own words and approves on its own button", () => {
  const said = askPermission(permission([{ tool: "schedule", args: { cron: "0 9 * * *", prompt: "brief" } }]));
  fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  fireEvent.click(screen.getByRole("button", { name: "Don't schedule" }));
  expect(said).toEqual([["approve"], ["reject"]]);
});

test("several held calls take one word for all of them", () => {
  const said = askPermission(
    permission([
      { tool: "rest", args: { service: "github", method: "GET", endpoint: "/user" }, review: "reads the user" },
      { tool: "python", args: { code: "print(1)" } },
    ]),
  );
  expect(screen.getByText("wants to run 2 tool calls")).toBeTruthy();
  expect(screen.getByText("reads the user")).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: /Details/ })[0]);
  expect(screen.getAllByRole("button", { expanded: true }).length).toBe(1);
  fireEvent.click(screen.getByRole("button", { name: "Do all 2" }));
  fireEvent.click(screen.getByRole("button", { name: "Don't do any" }));
  expect(said).toEqual([
    ["approve", "approve"],
    ["reject", "reject"],
  ]);
});

test("a call that changes the whole machine waits in the dialog", () => {
  askPermission(permission([{ tool: "web", args: { engine: "x" }, reaches: true }]));
  expect(screen.getByText("Waiting for you in the dialog")).toBeTruthy();
});

test("an install names its services and says what allowing it does", () => {
  const said = askPermission(
    permission([
      {
        tool: "install",
        args: { tool: "rest", specs: [{ name: "spotify", file: "staged/abc.yaml" }], packages: ["staged/x/notes.agent"] },
        review: "two things",
      },
    ]),
  );
  expect(screen.getByText("spotify, notes.agent")).toBeTruthy();
  expect(screen.getByText("REST API · from a staged spec")).toBeTruthy();
  expect(screen.getByText("two things")).toBeTruthy();
  expect(screen.getByText(/Their apps go in Apps/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Install" }));
  expect(said).toEqual([["approve"]]);
});

test("a dry-run install of a command line tool says nothing is installed", () => {
  askPermission(permission([{ tool: "install", args: { tool: "cli", name: "jq", dry_run: true } }]));
  expect(screen.getByText(/wants to check/)).toBeTruthy();
  expect(screen.getByText(/A dry run/)).toBeTruthy();
});

test("a command line install says its commands run in the sandbox", () => {
  askPermission(permission([{ tool: "install", args: { tool: "cli", name: "jq" } }]));
  expect(screen.getByText(/downloaded once/)).toBeTruthy();
});

test("an uninstall names what goes and asks with a destructive button", () => {
  const said = askPermission(permission([{ tool: "uninstall", args: { names: ["spotify"] } }]));
  expect(screen.getByText("A service")).toBeTruthy();
  expect(screen.getByText(/Reinstall to bring it back/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Keep" }));
  expect(said).toEqual([["reject"]]);
});

test("an update names its services and keeps the sign-in", () => {
  askPermission(permission([{ tool: "update", args: { tool: "rest", specs: [{ name: "github" }, { name: "gitlab" }] } }]));
  expect(screen.getByText("github, gitlab")).toBeTruthy();
  expect(screen.getByText(/their operations change/)).toBeTruthy();
});

test("a dry-run update says nothing is written", () => {
  askPermission(permission([{ tool: "update", args: { specs: [{ name: "github" }], dry_run: true } }]));
  expect(screen.getByText(/counts what would change/)).toBeTruthy();
});

test("a settled install that was allowed links to its service", () => {
  askPermission(permission([{ tool: "install", args: { tool: "rest", specs: [{ name: "spotify" }] } }], ["approve"]));
  expect(screen.getByText("You allowed installing spotify")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open spotify" })).toBeTruthy();
});

test("settled calls say what was allowed or refused", () => {
  askPermission(permission([{ tool: "install", args: { name: "jq", dry_run: true } }], ["reject"]));
  expect(screen.getByText("You didn't check jq")).toBeTruthy();
  askPermission(permission([{ tool: "uninstall", args: { names: ["a"] } }], ["approve"]));
  expect(screen.getByText("You allowed uninstalling a")).toBeTruthy();
  askPermission(permission([{ tool: "uninstall", args: { names: ["b"] } }], ["reject"]));
  expect(screen.getByText("You didn't uninstall b")).toBeTruthy();
  askPermission(permission([{ tool: "update", args: { specs: [{ name: "c" }] } }], ["approve"]));
  expect(screen.getByText("You allowed updating c")).toBeTruthy();
  askPermission(permission([{ tool: "update", args: { specs: [{ name: "d" }], dry_run: true } }], ["reject"]));
  expect(screen.getByText("You didn't check d")).toBeTruthy();
});

test("a settled single call says the sentence, several say the count, none says undecided", () => {
  askPermission(permission([{ tool: "python", args: { code: "print(1)" } }], ["reject"]));
  expect(screen.getByText(/^You rejected: /)).toBeTruthy();
  askPermission(permission([{ tool: "python", args: {} }], ["approve"]));
  expect(screen.getByText(/^You allowed: /)).toBeTruthy();
  askPermission(
    permission(
      [
        { tool: "python", args: {} },
        { tool: "bash", args: {} },
      ],
      ["approve", "reject"],
    ),
  );
  expect(screen.getByText("You allowed 1 of 2 calls")).toBeTruthy();
  expect(screen.getByText("python, bash")).toBeTruthy();
  askPermission(permission([{ tool: "python", args: {} }], []));
  expect(screen.getByText("Left undecided")).toBeTruthy();
});

test("a call's mark is its service's, else its tool's glyph", () => {
  const { container: service } = render(<CallMark tool="rest" args={{ service: "github" }} />);
  const { container: tool } = render(<CallMark tool="python" args={null} />);
  expect(service.innerHTML).not.toBe(tool.innerHTML);
});

test("the ask sentence starts with wants to", () => {
  render(
    <p data-testid="said">
      <AskSentence tool="python" args={{ code: "print(1)" }} />
    </p>,
  );
  expect(screen.getByTestId("said").textContent?.startsWith("wants to ")).toBe(true);
});

test("a tool's display name is its own name", () => {
  expect(displayToolName("rest")).toBe("rest");
});
