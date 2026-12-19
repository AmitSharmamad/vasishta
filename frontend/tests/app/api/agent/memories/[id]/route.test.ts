// Forgetting a memory from its row: the agent's answer, or why it could not.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { answer, json } from "../../../../../fetch";
import { DELETE } from "@/app/api/agent/memories/[id]/route";

const memory = { params: Promise.resolve({ id: "m1" }) };
const request = () => new NextRequest("http://localhost:3000/api/agent/memories/m1", { method: "DELETE" });

test("a memory forgotten is named back", async () => {
  answer("DELETE /memories/m1", json({ id: "m1" }));
  expect(await (await DELETE(request(), memory)).json()).toEqual({ id: "m1" });
});

test("a refusal keeps the agent's status", async () => {
  answer("DELETE /memories/m1", json({ detail: "gone" }, 404));
  const response = await DELETE(request(), memory);
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "gone" });
});
