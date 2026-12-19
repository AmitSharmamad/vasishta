// A service's credential set and removed from the browser: the secret goes once and is never echoed.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { answer, asked, json } from "../../../../../fetch";
import { DELETE, PUT } from "@/app/api/agent/credentials/[name]/route";

const service = { params: Promise.resolve({ name: "gh" }) };
const url = "http://localhost:3000/api/agent/credentials/gh";

function put(body: string) {
  return PUT(new NextRequest(url, { method: "PUT", body }), service);
}

test("a secret is stored and only the service and expiry come back", async () => {
  answer("PUT /credentials/gh", json({ service: "gh", expires_at: "2027-01-01", updated_at: "now" }));
  expect(await (await put('{"value":"shh","expires_at":"2027-01-01"}')).json()).toEqual({ service: "gh", expires_at: "2027-01-01" });
  await put('{"value":"shh","expires_at":""}');
  expect(asked.map((one) => one.body)).toEqual(['{"value":"shh","expires_at":"2027-01-01"}', '{"value":"shh"}']);
});

test("no secret, or no JSON, is refused here", async () => {
  expect(await (await put("{}")).json()).toEqual({ error: "the secret is required" });
  expect((await put("nope")).status).toBe(400);
});

test("a store that fails says why", async () => {
  answer("PUT /credentials/gh", () => {
    throw new Error("down");
  });
  const response = await put('{"value":"shh"}');
  expect(response.status).toBe(502);
  expect(await response.json()).toEqual({ error: "cannot reach the agent — is it running?" });
});

test("removing says whether a credential was there", async () => {
  answer("DELETE /credentials/gh", json({}));
  expect(await (await DELETE(new NextRequest(url), service)).json()).toEqual({ service: "gh", removed: true });
  answer("DELETE /credentials/gh", json({ detail: "locked" }, 423));
  const refused = await DELETE(new NextRequest(url), service);
  expect(refused.status).toBe(423);
});
