// Stopping a timer from its row: its label and state come back.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { answer, json } from "../../../../../../fetch";
import { POST } from "@/app/api/agent/timers/[id]/stop/route";

const timer = { params: Promise.resolve({ id: "t1" }) };
const request = () => new NextRequest("http://localhost:3000/api/agent/timers/t1/stop", { method: "POST" });

test("a stopped timer answers its label and state", async () => {
  answer("POST /timers/t1/stop", json({ label: "Daily", state: "stopped", config: {} }));
  expect(await (await POST(request(), timer)).json()).toEqual({ label: "Daily", state: "stopped" });
});

test("an agent that cannot be reached answers 502", async () => {
  answer("POST /timers/t1/stop", () => {
    throw new Error("down");
  });
  expect((await POST(request(), timer)).status).toBe(502);
});
