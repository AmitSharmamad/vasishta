// The set-up page: shown until the admin is made, then it sends the visitor to sign in.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { answer, json } from "../../fetch";
import SetupPage from "@/app/setup/page";

test("while set-up is needed the flow knows the admin's name", async () => {
  answer("/setup", json({ required: true, admin: "root" }));
  expect((await SetupPage()).props).toEqual({ unreachable: null, admin: "root" });
});

test("a server that does not answer is told on the flow", async () => {
  expect((await SetupPage()).props).toMatchObject({ unreachable: "no answer for GET /setup", admin: "" });
});

test("once the admin is made the visitor signs in", async () => {
  answer("/setup", json({ required: false, admin: "root" }));
  await expect(SetupPage()).rejects.toThrow("redirect /login");
});
