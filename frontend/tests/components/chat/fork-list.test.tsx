// The forks of a stretch of work as one list: who waits first, what a press does, and when it folds.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ForkList, namesOf } from "@/components/chat/fork-list";
import { ForksContext, WAITING, type Fork } from "@/components/chat/forks";
import type { Entry } from "@/lib/chat-stream";

type Tool = Extract<Entry, { kind: "tool" }>;

function fork(reason: string): Tool {
  return { kind: "tool", name: "fork", args: { reason } };
}

function list(forks: [string, Fork][], open: string | null = null) {
  const made = new Map<Entry, Fork>(forks.map(([reason, one]) => [fork(reason), one]));
  const asked: string[] = [];
  render(
    <ForksContext.Provider value={{ made, open, onToggle: (chat) => asked.push(chat) }}>
      <ForkList tools={[...made.keys()] as Tool[]} />
    </ForksContext.Provider>,
  );
  return asked;
}

const TASKS: [string, Fork] = ["Check tasks service", { chat: "t", state: WAITING, needs: "Needs a new credential" }];
const MAIL: [string, Fork] = ["Check mail service", { chat: "m", state: "running" }];
const NOTES: [string, Fork] = ["Check notes service", { chat: "n", state: "answered" }];

test("a fork's name is its reason without the words they all share", () => {
  expect(namesOf(["Check notes service, read-only", "Check bank service, read-only"])).toEqual(["notes", "bank"]);
  expect(namesOf(["Count the rain", "Read the news"])).toEqual(["Count the rain", "Read the news"]);
  expect(namesOf(["Look", "Look"])).toEqual(["Look", "Look"]);
  expect(namesOf(["Count the rain"])).toEqual(["Count the rain"]);
});

test("those that wait on you come first and say what they need, then those that run, then the ended", () => {
  list([NOTES, MAIL, TASKS]);
  expect(screen.getByRole("button", { name: /3 forked chats/ }).textContent).toContain("1 waits for you");
  const rows = within(screen.getByRole("region", { name: "Forked chats" })).getAllByRole("listitem");
  expect(rows.map((row) => row.textContent)).toEqual(["Waiting on the usertasksNeeds a new credential", "RunningmailRunning", "notes"]);
});

test("a press asks for that fork's chat, and the open one is pressed", () => {
  const asked = list([NOTES, MAIL], "m");
  expect(screen.getByRole("button", { name: /Check mail service/ }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: /Check notes service/, pressed: false }));
  expect(asked).toEqual(["n"]);
});

test("a refused fork says why on a press", () => {
  list([NOTES, ["Check bank service", { chat: null, state: "refused", why: "do the work here" }], MAIL]);
  fireEvent.click(screen.getByRole("button", { name: "Check bank service, Refused" }));
  expect(screen.getByText("do the work here")).toBeTruthy();
});

test("the list folds to its line once every fork has ended, and opens on a press", () => {
  list([NOTES, ["Check bank service", { chat: "b", state: "answered" }]]);
  const line = screen.getByRole("button", { name: /2 forked chats/, expanded: false });
  expect(line.textContent).toContain("All answered");
  expect(screen.queryByRole("listitem")).toBeNull();
  fireEvent.click(line);
  expect(screen.getAllByRole("listitem").length).toBe(2);
});

test("a fork made alone is its row, named by its whole reason, with no line over it", () => {
  list([NOTES]);
  expect(screen.getByRole("button", { name: "Check notes service, Answered" }).textContent).toBe("Check notes service");
  expect(screen.queryByText(/forked chat/)).toBeNull();
});
