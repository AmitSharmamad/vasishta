// The sign-in page: where to go back to, and set-up first while there is no admin.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { answer, json } from "../../fetch";
import LoginPage from "@/app/login/page";

async function page(next?: string) {
  return LoginPage({ searchParams: Promise.resolve({ next }) });
}

test("the sign-in returns to a page of this site, else a new chat", async () => {
  answer("/setup", json({ required: false, admin: "admin" }));
  expect((await page("/memories")).props).toEqual({ next: "/memories", unreachable: null });
  expect((await page("//evil.example")).props).toMatchObject({ next: "/chat/new" });
});

test("a server that does not answer is told on the form", async () => {
  expect((await page()).props).toMatchObject({ unreachable: "no answer for GET /setup" });
});

test("with no admin yet the visitor sets up first", async () => {
  answer("/setup", json({ required: true, admin: "admin" }));
  await expect(page()).rejects.toThrow("redirect /setup");
});
