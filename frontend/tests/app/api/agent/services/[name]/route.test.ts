// One service for the browser: only where it stands, and its uninstall.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { answer, json } from "../../../../../fetch";
import { DELETE, GET } from "@/app/api/agent/services/[name]/route";

const service = { params: Promise.resolve({ name: "gh" }) };
const request = () => new NextRequest("http://localhost:3000/api/agent/services/gh");

test("a service reads as its standing and gate, never its spec", async () => {
  answer("GET /services/gh", json({ name: "gh", auth: "oauth", registered: true, credential: "held", expires_at: null, spec: "secret" }));
  expect(await (await GET(request(), service)).json()).toEqual({
    name: "gh",
    gate: "ready",
    auth: "oauth",
    registered: true,
    credential: "held",
    expires_at: null,
  });
});

test("an uninstall names what went, and a refusal keeps its status", async () => {
  answer("DELETE /services/gh", json({ removed: "gh" }));
  expect(await (await DELETE(request(), service)).json()).toEqual({ removed: "gh" });
  answer("GET /services/gh", json({ detail: "unknown" }, 404));
  expect((await GET(request(), service)).status).toBe(404);
  answer("DELETE /services/gh", () => {
    throw new Error("down");
  });
  expect((await DELETE(request(), service)).status).toBe(502);
});
