// The memories page: what the agent keeps, filtered by words and kind through the address.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { answer, json } from "../../fetch";
import { resolved } from "../server";
import MemoriesPage from "@/app/memories/page";

function memory(id: string, kind: "fact" | "procedure", body: string) {
  return { id, user_id: "u", kind, body, pinned: false, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", shown: 1, used: 0, last_used_at: null };
}

async function page(search: Record<string, string> = {}) {
  render(await resolved(<MemoriesPage searchParams={Promise.resolve(search)} />));
}

test("the memories show, narrowed to a kind", async () => {
  answer("/memories", json([memory("a", "fact", "Tea is green"), memory("b", "procedure", "Brew for three minutes")]));
  await page({ kind: "fact" });
  expect(screen.getAllByText("Tea is green").length).toBeGreaterThan(0);
  expect(screen.queryByText("Brew for three minutes")).toBeNull();
});

test("words that match nothing say so, with a way back", async () => {
  answer("/memories", json([memory("a", "fact", "Tea is green")]));
  await page({ q: "coffee" });
  expect(screen.getByText("No memories match “coffee”")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Clear filter" }).getAttribute("href")).toBe("/memories");
});

test("a kind with nothing in it says so", async () => {
  answer("/memories", json([memory("a", "fact", "Tea is green")]));
  await page({ kind: "procedure" });
  expect(screen.getByText("No procedures yet")).toBeTruthy();
});

test("no memories at all says what fills the page", async () => {
  answer("/memories", json([]));
  await page();
  expect(screen.getByText("No memories yet")).toBeTruthy();
});

test("a server that does not answer shows the error", async () => {
  answer("/memories", json({ detail: "signed out" }, 401));
  await page();
  expect(screen.getByText("Couldn’t load your memories.")).toBeTruthy();
  expect(screen.getByText("signed out")).toBeTruthy();
});
