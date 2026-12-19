// Stopping a webhook from its row: its label and state come back, never its secret.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { answer, json } from "../../../../../../fetch";
import { POST } from "@/app/api/agent/webhooks/[id]/stop/route";

const webhook = { params: Promise.resolve({ id: "w1" }) };
const request = () => new NextRequest("http://localhost:3000/api/agent/webhooks/w1/stop", { method: "POST" });

test("a stopped webhook answers its label and state", async () => {
  answer("POST /webhooks/w1/stop", json({ label: "Pushes", state: "stopped", config: { secret: "x" } }));
  expect(await (await POST(request(), webhook)).json()).toEqual({ label: "Pushes", state: "stopped" });
});

test("a refusal keeps the agent's status", async () => {
  answer("POST /webhooks/w1/stop", json({ detail: "not yours" }, 403));
  expect((await POST(request(), webhook)).status).toBe(403);
});
