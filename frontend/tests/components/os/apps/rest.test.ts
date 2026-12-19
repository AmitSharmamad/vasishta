// An app calls the agent's tools directly: an answer, a refusal, a wait for approval, or a server that is away each come back plainly.
import { expect, test } from "bun:test";
import { rest, tool } from "@/components/os/apps/rest";
import { answer, asked, json } from "../../../fetch";

test("a tool call posts its fields and comes back with the answer", async () => {
  answer("POST /api/agent/tools/bash", json({ stdout: "hi" }));
  expect(await tool("bash", { command: "echo hi" })).toEqual({ ok: true, status: 200, out: { stdout: "hi" } });
  expect(asked[0]?.body).toBe(JSON.stringify({ command: "echo hi" }));
});

test("a refusal comes back with its word and message, or its word alone", async () => {
  answer("POST /api/agent/tools/rest", json({ refusal: "auth_missing", message: "connect it first" }));
  expect(await tool("rest", {})).toEqual({ ok: false, refusal: "auth_missing", message: "connect it first" });
  answer("POST /api/agent/tools/rest", json({ refusal: "auth_missing" }));
  expect(await tool("rest", {})).toEqual({ ok: false, refusal: "auth_missing", message: "auth_missing" });
});

test("a call held for approval says it waits", async () => {
  answer("POST /api/agent/tools/rest", json({ pending: "p1" }, 202));
  expect(await tool("rest", {})).toEqual({ ok: false, refusal: "pending", message: "rest waits for your approval." });
});

test("a failed call says its detail, or its status", async () => {
  answer("POST /api/agent/tools/rest", json({ detail: "bad field" }, 422));
  expect(await tool("rest", {})).toEqual({ ok: false, message: "bad field" });
  answer("POST /api/agent/tools/rest", json({}, 500));
  expect(await tool("rest", {})).toEqual({ ok: false, message: "The call failed (HTTP 500)." });
  answer("POST /api/agent/tools/rest", new Response("not json", { status: 502 }));
  expect(await tool("rest", {})).toEqual({ ok: false, message: "The call failed (HTTP 502)." });
});

test("a server that does not answer says so", async () => {
  answer("POST /api/agent/tools/rest", () => Promise.reject(new Error("down")));
  expect(await tool("rest", {})).toEqual({ ok: false, message: "The agent's server didn't answer." });
});

test("a rest call sends the service, method, endpoint and parts, and comes back with the body", async () => {
  answer("POST /api/agent/tools/rest", json({ status: 200, body: [{ id: 1 }] }));
  const got = await rest<{ id: number }[]>("shop", "list orders", "GET", "/orders/{id}", { path: { id: "7" }, query: { page: "2" }, body: { a: 1 } });
  expect(got).toEqual({ ok: true, status: 200, body: [{ id: 1 }] });
  expect(JSON.parse(asked[0]?.body ?? "{}")).toEqual({
    reason: "list orders",
    service: "shop",
    method: "GET",
    endpoint: "/orders/{id}",
    path_params: { id: "7" },
    query_params: { page: "2" },
    body: { a: 1 },
  });
});

test("a rest call with no parts sends empty ones and no body", async () => {
  answer("POST /api/agent/tools/rest", json({ body: null }));
  expect(await rest("shop", "ping", "GET", "/ping")).toEqual({ ok: true, status: 0, body: null });
  expect(JSON.parse(asked[0]?.body ?? "{}")).toEqual({ reason: "ping", service: "shop", method: "GET", endpoint: "/ping", path_params: {}, query_params: {} });
});

test("a service's error status comes back with its message when it gives one", async () => {
  answer("POST /api/agent/tools/rest", json({ status: 404, body: { message: "no such order" } }));
  expect(await rest("shop", "get", "GET", "/o")).toEqual({ ok: false, status: 404, body: { message: "no such order" }, message: "shop answered 404: no such order" });
  answer("POST /api/agent/tools/rest", json({ status: 500, body: null }));
  expect(await rest("shop", "get", "GET", "/o")).toEqual({ ok: false, status: 500, body: null, message: "shop answered 500" });
});

test("a refused rest call carries the refusal, and a file answer is not data", async () => {
  answer("POST /api/agent/tools/rest", json({ refusal: "unknown_service", message: "no shop" }));
  expect(await rest("shop", "get", "GET", "/o")).toEqual({ ok: false, refusal: "unknown_service", message: "no shop" });
  answer("POST /api/agent/tools/rest", json({ status: 200, body: null, file: { path: "/sandbox/out.bin" } }));
  expect(await rest("shop", "get", "GET", "/o")).toEqual({ ok: false, status: 200, message: "shop answered with a file (/sandbox/out.bin), not data" });
});
