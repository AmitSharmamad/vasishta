// How a service is proven on its api path, read and set from the browser, never with a secret.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { answer, asked, json } from "../../../../../../fetch";
import { GET, PUT } from "@/app/api/agent/services/[name]/auth/route";

const service = { params: Promise.resolve({ name: "gh" }) };
const url = "http://localhost:3000/api/agent/services/gh/auth";

function put(body: string) {
  return PUT(new NextRequest(url, { method: "PUT", body }), service);
}

test("the scheme reads back without its client secret", async () => {
  answer("GET /services/gh/auth/api", json({ config: { type: "oauth", client_id: "id", client_secret: "shh" } }));
  expect(await (await GET(new NextRequest(url), service)).json()).toEqual({ type: "oauth", client_id: "id" });
});

test("no scheme is a 404, a refusal keeps its status", async () => {
  answer("GET /services/gh/auth/api", json({}, 404));
  expect((await GET(new NextRequest(url), service)).status).toBe(404);
  answer("GET /services/gh/auth/api", json({ detail: "no" }, 403));
  expect(await (await GET(new NextRequest(url), service)).json()).toEqual({ error: "no" });
});

test("a scheme, or the service it is proven as, is set", async () => {
  answer("PUT /services/gh/auth/api", json({ config: { type: "key" } }));
  expect(await (await put('{"type":"key"}')).json()).toEqual({ service: "gh", type: "key" });
  await put('{"service":"github"}');
  expect(asked.map((one) => one.body)).toEqual(['{"type":"key"}', '{"service":"github"}']);
});

test("neither a type nor a service, or no JSON, is refused here", async () => {
  expect((await put("{}")).status).toBe(400);
  expect((await put("nope")).status).toBe(400);
  answer("PUT /services/gh/auth/api", () => {
    throw new Error("down");
  });
  expect((await put('{"type":"key"}')).status).toBe(502);
});
