// What the chat waits on you for, as a dialog in plain words, and as a question in the corner; the answer goes back for every call.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PermissionCall, PermissionDecision } from "@/lib/permission";
import type { Pause } from "@/lib/pauses";
import { PauseCorner, PauseWindow } from "@/components/os/pause-window";
import { packagesChanged } from "@/components/os/packages";
import { answer, json } from "../../fetch";

function pauseOf(calls: PermissionCall[], decided: PermissionDecision[][] = []): Pause {
  return { chat: "abc", shownIn: "abc", key: "k1", entry: { kind: "permission", calls }, decide: (decisions) => decided.push(decisions) };
}

function dialog(calls: PermissionCall[]) {
  const decided: PermissionDecision[][] = [];
  const hidden: string[] = [];
  render(<PauseWindow pause={pauseOf(calls, decided)} onHide={() => hidden.push("hide")} />);
  return { decided, hidden };
}

test("one install asks to install the service by name, and Install approves it", () => {
  const { decided } = dialog([{ tool: "install", args: { specs: [{ name: "github" }], reason: "To read your issues" } }]);
  expect(screen.getByRole("heading", { name: "Install github?" })).toBeTruthy();
  expect(screen.getByText("Vasishta can use it once installed. You can remove it later in Services.")).toBeTruthy();
  expect(screen.getByText("To read your issues")).toBeTruthy();
  expect(screen.getByRole("listitem").textContent).toEndWith("github");
  fireEvent.click(screen.getByRole("button", { name: "Install" }));
  expect(decided).toEqual([["approve"]]);
});

test("services and packages together are counted, and Don't install refuses", () => {
  const { decided } = dialog([{ tool: "install", args: { specs: [{ name: "github" }, { name: "slack" }], packages: ["/files/raga.agent"] } }]);
  expect(screen.getByRole("heading", { name: "Install 2 services and 1 package?" })).toBeTruthy();
  expect(screen.getByText(/in Apps and Services/)).toBeTruthy();
  expect(screen.getByText("raga.agent")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Don't install" }));
  expect(decided).toEqual([["reject"]]);
});

test("an update says only the operations change", () => {
  dialog([{ tool: "update", args: { specs: [{ name: "github" }] } }]);
  expect(screen.getByRole("heading", { name: "Update github?" })).toBeTruthy();
  expect(screen.getByText(/Only its operations change/)).toBeTruthy();
});

test("an update of several counts them", () => {
  dialog([{ tool: "update", args: { specs: [{ name: "github" }, { name: "slack" }] } }]);
  expect(screen.getByRole("heading", { name: "Update 2 services?" })).toBeTruthy();
  expect(screen.getByText(/Only their operations change/)).toBeTruthy();
});

test("an uninstall tells a package from a service by the packages installed", async () => {
  const row = { name: "raga", origin: "package", description: "", opens: [], default_for: [], control: null, version: null, entry: "index.html", updated_at: "" };
  answer("GET /api/agent/apps", json([row]));
  packagesChanged();
  const { decided } = dialog([{ tool: "uninstall", args: { names: ["raga", "github"] } }]);
  await waitFor(() => expect(screen.getByRole("heading", { name: "Uninstall 1 service and 1 package?" })).toBeTruthy());
  expect(screen.getByText(/Their apps leave Apps/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Uninstall" }));
  expect(decided).toEqual([["approve"]]);
  answer("GET /api/agent/apps", json([]));
  packagesChanged();
});

test("an uninstall of one service names it", () => {
  dialog([{ tool: "uninstall", args: { names: ["github"] } }]);
  expect(screen.getByRole("heading", { name: "Uninstall github?" })).toBeTruthy();
  expect(screen.getByText("Everything Vasishta kept for it goes too.")).toBeTruthy();
});

test("a timer says when it runs and what each fire does", () => {
  dialog([{ tool: "schedule", args: { label: "Tea", cron: "0 9 * * *", outcome: { kind: "notify", message: "Tea time" } } }]);
  expect(screen.getByRole("heading", { name: "Set the timer “Tea”?" })).toBeTruthy();
  expect(screen.getByText("Daily at 09:00 (UTC)")).toBeTruthy();
  expect(screen.getByText("You get a notification: “Tea time”")).toBeTruthy();
});

test("changing a timer with an agent outcome comes back to the chat; an odd schedule is just set", () => {
  dialog([{ tool: "schedule", args: { id: "t1", label: "Tea", cron: "odd", outcome: { kind: "agent", context: "brew" } } }]);
  expect(screen.getByRole("heading", { name: "Change the timer “Tea”?" })).toBeTruthy();
  expect(screen.getByText("On a set schedule")).toBeTruthy();
  expect(screen.getByText("It comes back to this chat, and Vasishta works from this: “brew”")).toBeTruthy();
});

test("stopping a timer names it once the timers are read", async () => {
  const timer = { id: "abcd-ef01-2345", user_id: "u", label: "Tea", state: "live", config: { cron: "0 9 * * *", outcome: { kind: "notify" } }, created_at: "", similarity: null };
  answer("GET /api/agent/timers", json([timer]));
  dialog([{ tool: "unschedule", args: { id: "timer#abcdef012345" } }]);
  expect(await screen.findByRole("heading", { name: "Stop the timer “Tea”?" })).toBeTruthy();
  expect(screen.getByText("Daily at 09:00 (UTC)")).toBeTruthy();
});

test("stopping a timer not found says a timer", () => {
  dialog([{ tool: "unschedule", args: { id: "timer#zzz" } }]);
  expect(screen.getByRole("heading", { name: "Stop a timer?" })).toBeTruthy();
});

test("a webhook, a web search switch and any other tool say what they do", () => {
  dialog([{ tool: "webhook", args: { service: "github", label: "new issues", outcome: { kind: "action" } } }]);
  expect(screen.getByRole("heading", { name: "Hear from github: “new issues”?" })).toBeTruthy();
  expect(screen.getByText("Vasishta runs its own steps")).toBeTruthy();
});

test("a web search switch names the new service", () => {
  dialog([{ tool: "web", args: { service: "brave" } }]);
  expect(screen.getByRole("heading", { name: "Switch web search to brave?" })).toBeTruthy();
});

test("a tool with no words of its own asks to allow it", () => {
  dialog([{ tool: "sing", args: null }]);
  expect(screen.getByRole("heading", { name: "Allow sing?" })).toBeTruthy();
});

test("several calls are one question, answered together", () => {
  const { decided, hidden } = dialog([
    { tool: "install", args: { specs: [{ name: "github" }] } },
    { tool: "web", args: { service: "brave" } },
  ]);
  expect(screen.getByRole("heading", { name: "Do these 2 things?" })).toBeTruthy();
  expect(screen.getByTitle("Install github")).toBeTruthy();
  expect(screen.getByTitle("Switch web search to brave")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Don't do any" }));
  fireEvent.click(screen.getByRole("button", { name: "Do all 2" }));
  fireEvent.click(screen.getByRole("button", { name: "Hide" }));
  expect(decided).toEqual([["reject", "reject"], ["approve", "approve"]]);
  expect(hidden).toEqual(["hide"]);
});

test("the corner asks one call with its two buttons, Show and Hide", () => {
  const decided: PermissionDecision[][] = [];
  const said: string[] = [];
  const pause = pauseOf([{ tool: "uninstall", args: { names: ["github"], reason: "Not used" } }], decided);
  render(<PauseCorner pause={pause} onShow={() => said.push("show")} onHide={() => said.push("hide")} />);
  expect(screen.getByRole("region", { name: "Vasishta is waiting for you" })).toBeTruthy();
  expect(screen.getByText("Not used")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Show" }));
  fireEvent.click(screen.getByRole("button", { name: "Hide" }));
  fireEvent.click(screen.getByRole("button", { name: "Uninstall" }));
  fireEvent.click(screen.getByRole("button", { name: "Keep" }));
  expect(said).toEqual(["show", "hide"]);
  expect(decided).toEqual([["approve"], ["reject"]]);
});

test("the corner with several calls answers them all, with no Show where it already is", () => {
  const decided: PermissionDecision[][] = [];
  const pause = pauseOf([{ tool: "web", args: { service: "brave" } }, { tool: "web", args: { service: "kagi" } }], decided);
  render(<PauseCorner pause={pause} onShow={null} onHide={() => {}} />);
  expect(screen.getByText("wants to run 2 tool calls")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Show" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Do all 2" }));
  expect(decided).toEqual([["approve", "approve"]]);
});
