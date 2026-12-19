// A file up from the browser to the agent's server, and its facts back.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { answer, asked, json } from "../../../../fetch";
import { POST } from "@/app/api/agent/files/route";

function upload(body: string, name = "a b.txt") {
  return POST(
    new NextRequest(`http://localhost:3000/api/agent/files?name=${encodeURIComponent(name)}`, {
      method: "POST",
      body,
      headers: { "content-type": "text/plain" },
    }),
  );
}

test("the file goes up under its name and the agent's answer comes back as it is", async () => {
  answer("POST /files", json({ path: "/files/x" }, 201));
  const response = await upload("abc");
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({ path: "/files/x" });
  expect(asked[0]!.url).toEndWith("/files?name=a%20b.txt");
});

test("an empty file is refused, and an agent that cannot be reached says so", async () => {
  expect((await upload("")).status).toBe(400);
  answer("POST /files", () => {
    throw new Error("down");
  });
  expect((await upload("abc")).status).toBe(502);
});
