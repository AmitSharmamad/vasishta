// The bell's unread notifications, read from the browser.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { answer, json } from "../../../../fetch";
import { GET } from "@/app/api/agent/notifications/route";

test("the unread notifications come back as they are", async () => {
  answer("GET /notifications", json([{ id: "n1" }]));
  expect(await (await GET()).json()).toEqual([{ id: "n1" }]);
});

test("a refusal keeps the agent's status", async () => {
  answer("GET /notifications", json({ detail: "signed out" }, 401));
  const response = await GET();
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: "signed out" });
});
