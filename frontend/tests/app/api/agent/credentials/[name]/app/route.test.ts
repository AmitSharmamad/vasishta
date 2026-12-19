// Registering a vendor's app: the id and secret are both needed, then forwarded once.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { answer, asked, json } from "../../../../../../fetch";
import { PUT } from "@/app/api/agent/credentials/[name]/app/route";

const service = { params: Promise.resolve({ name: "gh" }) };

function put(body: string) {
  return PUT(new NextRequest("http://localhost:3000/api/agent/credentials/gh/app", { method: "PUT", body }), service);
}

test("an id and a secret are forwarded to the agent", async () => {
  answer("PUT /credentials/gh/app", json({ service: "gh", client_id: "id" }));
  expect(await (await put('{"client_id":" id ","client_secret":"shh"}')).json()).toEqual({ service: "gh", client_id: "id" });
  expect(asked[0]!.body).toBe('{"client_id":"id","client_secret":"shh"}');
});

test("a missing id or secret, or a body that is not JSON, is refused here", async () => {
  expect(await (await put('{"client_id":"id"}')).json()).toEqual({ error: "the client id and the client secret are required" });
  expect((await put("nope")).status).toBe(400);
  expect(asked).toEqual([]);
});

test("the agent's refusal is passed on", async () => {
  answer("PUT /credentials/gh/app", json({ detail: "not oauth" }, 409));
  const response = await put('{"client_id":"id","client_secret":"shh"}');
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ error: "not oauth" });
});
