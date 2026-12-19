// Removing a timer from its row.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { answer, json } from "../../../../../fetch";
import { DELETE } from "@/app/api/agent/timers/[id]/route";

const timer = { params: Promise.resolve({ id: "t1" }) };
const request = () => new NextRequest("http://localhost:3000/api/agent/timers/t1", { method: "DELETE" });

test("a removed timer is named back, a refusal keeps its status", async () => {
  answer("DELETE /timers/t1", json({ removed: "t1" }));
  expect(await (await DELETE(request(), timer)).json()).toEqual({ removed: "t1" });
  answer("DELETE /timers/t1", json({ detail: "gone" }, 404));
  expect(await (await DELETE(request(), timer)).json()).toEqual({ error: "gone" });
});
