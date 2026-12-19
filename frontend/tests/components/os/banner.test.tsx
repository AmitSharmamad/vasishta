// The banner: a notification arriving while you work slides in (Open, Dismiss); and whether the chat waits on you or works.
import { afterEach, beforeEach, expect, spyOn, test, type Mock } from "bun:test";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { useRef } from "react";
import type { NotificationRow } from "@/lib/agent";
import { Banner, WorkingPill, useWaiting } from "@/components/os/banner";
import { answer, json } from "../../fetch";

function note(id: string, extra: Partial<NotificationRow> = {}): NotificationRow {
  return { id, event_id: `e${id}`, message: `message ${id}`, read_at: null, received_at: "2026-12-19T10:00:00Z", timer_id: null, chat: null, ...extra };
}

/** The banner's polls, run by hand instead of every twenty seconds. */
const polls: (() => void)[] = [];
let every: Mock<typeof setInterval>;

beforeEach(() => {
  const real = globalThis.setInterval;
  every = spyOn(globalThis, "setInterval").mockImplementation(((fn: () => void, ms?: number) => {
    if (ms !== 20_000) return real(fn, ms);
    polls.push(fn);
    return 0 as unknown as ReturnType<typeof setInterval>;
  }) as typeof setInterval);
});

afterEach(() => {
  every.mockRestore();
  polls.length = 0;
});

async function poll() {
  await act(async () => {
    polls.at(-1)!();
    await new Promise((done) => setTimeout(done, 10));
  });
}

test("what was unread when the desktop opened is not raised; a new one is, and Open goes to its chat", async () => {
  answer("GET /notifications", json([note("1")]));
  const opened: string[] = [];
  render(<Banner onOpen={(href) => opened.push(href)} />);
  await poll();
  expect(screen.queryByRole("status")).toBeNull();
  answer("GET /notifications", json([note("2", { chat: "abc" }), note("1")]));
  await poll();
  expect(screen.getByRole("status").textContent).toContain("message 2");
  fireEvent.click(screen.getByRole("button", { name: "Open" }));
  expect(opened).toEqual(["/chat/abc"]);
  expect(screen.queryByRole("status")).toBeNull();
});

test("a timer's notification is the Clock's, and Open goes to that timer", async () => {
  answer("GET /notifications", json([]));
  const opened: string[] = [];
  render(<Banner onOpen={(href) => opened.push(href)} />);
  await poll();
  answer("GET /notifications", json([note("3", { timer_id: "t1" })]));
  await poll();
  expect(screen.getByText("Clock")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Open" }));
  expect(opened).toEqual(["/clock/t1"]);
});

test("Dismiss folds the banner away; another notification opens Notifications", async () => {
  answer("GET /notifications", json([]));
  const opened: string[] = [];
  render(<Banner onOpen={(href) => opened.push(href)} />);
  await poll();
  answer("GET /notifications", json([note("4")]));
  await poll();
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(screen.queryByRole("status")).toBeNull();
  answer("GET /notifications", json([note("5"), note("4")]));
  await poll();
  fireEvent.click(screen.getByRole("button", { name: "Open" }));
  expect(opened).toEqual(["/admin/notifications"]);
});

function Ground({ children }: { children: (ground: React.RefObject<HTMLDivElement | null>) => React.ReactNode }) {
  const ground = useRef<HTMLDivElement>(null);
  return <div ref={ground}>{children(ground)}</div>;
}

test("the working pill shows while a turn runs on the ground, and a click shows the chat", async () => {
  const shown: string[] = [];
  render(
    <Ground>
      {(ground) => (
        <>
          <span data-turn="running" />
          <WorkingPill ground={ground} onShow={() => shown.push("chat")} />
        </>
      )}
    </Ground>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Working" }));
  expect(shown).toEqual(["chat"]);
});

test("with no turn running there is no pill", () => {
  render(<Ground>{(ground) => <WorkingPill ground={ground} onShow={() => {}} />}</Ground>);
  expect(screen.queryByRole("button", { name: "Working" })).toBeNull();
});

test("the live wait card under the ground is found, and lost once answered", async () => {
  const root = document.createElement("div");
  const card = document.createElement("div");
  card.className = "gate-arrive";
  root.append(card);
  document.body.append(root);
  const { result } = renderHook(() => useWaiting({ current: root }));
  expect(result.current).toBe(card);
  await act(async () => {
    card.className = "";
    await new Promise((done) => setTimeout(done, 0));
  });
  expect(result.current).toBeNull();
  root.remove();
});
