// Memories as files: narrowed by place and words, ordered, previewed with their use, read in Text Editor, and forgotten.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { FilesBrowser } from "@/components/os/apps/files";
import type { MemoryRow } from "@/lib/agent";
import { answer, asked, json } from "../../../fetch";
import { router, routerState } from "../../../next";

function memory(over: Partial<MemoryRow>): MemoryRow {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    user_id: "u",
    kind: "fact",
    body: "Likes tea",
    pinned: false,
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    shown: 4,
    used: 2,
    last_used_at: null,
    ...over,
  };
}

const MEMORIES = [
  memory({}),
  memory({ id: "m-2", kind: "procedure", body: "Book trains early", used: 9, updated_at: "2026-11-01T00:00:00Z", last_used_at: "2026-12-10T00:00:00Z" }),
  memory({ id: "m-3", body: "Always answer briefly", pinned: true, used: 0, updated_at: "2026-12-15T00:00:00Z" }),
];

function names(): string[] {
  return screen.getAllByRole("button", { pressed: false }).map((button) => button.textContent ?? "");
}

function readHref(id: string): string {
  return `/text-editor?view=Memory&item=${encodeURIComponent(JSON.stringify({ id }))}`;
}

test("memories show most used first, marked fact or procedure", () => {
  render(<FilesBrowser memories={MEMORIES} />);
  expect(names()).toEqual(["PROCBook trains early", "FACTLikes tea", "FACTAlways answer briefly"]);
});

test("Newest and A to Z reorder them", () => {
  routerState.search = "sort=new";
  const { unmount } = render(<FilesBrowser memories={MEMORIES} />);
  expect(names()[0]).toBe("FACTAlways answer briefly");
  unmount();
  routerState.search = "sort=az";
  render(<FilesBrowser memories={MEMORIES} />);
  expect(names()[0]).toBe("FACTAlways answer briefly");
  expect(names()[1]).toBe("PROCBook trains early");
});

test("a place narrows to its kind, or to the pinned rule", () => {
  routerState.search = "place=procedure";
  const { unmount } = render(<FilesBrowser memories={MEMORIES} />);
  expect(names()).toEqual(["PROCBook trains early"]);
  unmount();
  routerState.search = "place=pinned";
  render(<FilesBrowser memories={MEMORIES} />);
  expect(names()).toEqual(["FACTAlways answer briefly"]);
});

test("words that match nothing say so, and no memories say what will show", () => {
  routerState.search = "q=zebra";
  const { unmount } = render(<FilesBrowser memories={MEMORIES} />);
  expect(screen.getByText("No memory matches")).toBeTruthy();
  unmount();
  routerState.search = "";
  render(<FilesBrowser memories={[]} />);
  expect(screen.getByText("Nothing here yet")).toBeTruthy();
});

test("a click previews a memory's use and pointer, and Open reads it in Text Editor", () => {
  render(<FilesBrowser memories={MEMORIES} />);
  fireEvent.click(screen.getByRole("button", { name: "Likes tea" }));
  const preview = screen.getByRole("complementary", { name: "Preview" });
  expect(within(preview).getByText("2 times")).toBeTruthy();
  expect(within(preview).getByText("4 times")).toBeTruthy();
  expect(within(preview).getByText("Never")).toBeTruthy();
  expect(within(preview).getByText("memory#000000000000")).toBeTruthy();
  fireEvent.click(within(preview).getByRole("button", { name: "Open in Text Editor" }));
  fireEvent.doubleClick(screen.getByRole("button", { name: "Book trains early" }));
  expect(router.pushed).toEqual([readHref(MEMORIES[0]!.id), readHref("m-2")]);
});

test("Forget deletes the memory and closes its preview", async () => {
  answer("DELETE /api/agent/memories/m-2", json({ id: "m-2" }));
  render(<FilesBrowser memories={MEMORIES} />);
  fireEvent.click(screen.getByRole("button", { name: "Book trains early" }));
  expect(screen.getByText("Procedure")).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Forget" }));
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  expect(screen.queryByRole("complementary", { name: "Preview" })).toBeNull();
  expect(asked.map((call) => `${call.method} ${call.url}`)).toEqual(["DELETE /api/agent/memories/m-2"]);
});

test("a memory the server will not forget stays shown", async () => {
  render(<FilesBrowser memories={MEMORIES} />);
  fireEvent.click(screen.getByRole("button", { name: "Book trains early" }));
  const forget = screen.getByRole("button", { name: "Forget" }) as HTMLButtonElement;
  fireEvent.click(forget);
  await waitFor(() => expect(forget.disabled).toBe(false));
  expect(screen.getByRole("complementary", { name: "Preview" })).toBeTruthy();
});

test("the list view shows kind, use and last use; a double click reads the memory", () => {
  routerState.search = "view=list";
  render(<FilesBrowser memories={MEMORIES} />);
  expect(screen.getAllByText("Never").length).toBe(2);
  fireEvent.doubleClick(screen.getByText("Book trains early").closest("tr")!);
  expect(router.pushed).toEqual([readHref("m-2")]);
});

test("a memory's menu shows its day on the Timeline", async () => {
  render(<FilesBrowser memories={MEMORIES} />);
  await act(async () => {
    fireEvent.contextMenu(screen.getByRole("button", { name: "Likes tea" }));
  });
  fireEvent.click(screen.getByRole("menuitem", { name: "Show in Timeline" }));
  expect(router.pushed).toEqual(["/journey?day=2026-12-01"]);
});
