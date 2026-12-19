// Marking a notification read from the browser.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { answer, json } from "../../../../../../fetch";
import { POST } from "@/app/api/agent/notifications/[id]/read/route";

const notification = { params: Promise.resolve({ id: "n1" }) };
const request = () => new NextRequest("http://localhost:3000/api/agent/notifications/n1/read", { method: "POST" });

test("a notification marked read comes back as it stands", async () => {
  answer("POST /notifications/n1/read", json({ id: "n1", read_at: "now" }));
  expect(await (await POST(request(), notification)).json()).toEqual({ id: "n1", read_at: "now" });
});

test("an agent that cannot be reached answers 502", async () => {
  answer("POST /notifications/n1/read", () => {
    throw new Error("down");
  });
  expect((await POST(request(), notification)).status).toBe(502);
});
