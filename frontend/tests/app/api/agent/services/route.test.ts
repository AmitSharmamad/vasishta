// The installed services for the browser, as names, gates and whether each can be shared.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { answer, asked, json } from "../../../../fetch";
import { GET } from "@/app/api/agent/services/route";

test("each service reads as its name, gate and whether it can be shared", async () => {
  answer(
    "/services",
    json({
      services: [
        { name: "gh", auth: "oauth", registered: true, credential: "missing" },
        { name: "wiki", auth: null, registered: false, credential: "missing" },
      ],
    }),
  );
  expect(await (await GET()).json()).toEqual([
    { name: "gh", gate: "authenticate", shareable: true },
    { name: "wiki", gate: "open", shareable: false },
  ]);
  expect(new URL(asked[0]!.url).search).toBe("?limit=200");
});

test("a refusal keeps the agent's status", async () => {
  answer("/services", json({ detail: "signed out" }, 401));
  expect((await GET()).status).toBe(401);
});
