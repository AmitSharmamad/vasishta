// The request guard: every page but the desktop goes to the desktop, and a cross-site write to the api is refused.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

async function where(path: string): Promise<string | null> {
  const response = await proxy(new NextRequest(`http://localhost:3000${path}`));
  return response.headers.get("location");
}

test("the desktop, set-up and the api pass", async () => {
  expect(await where("/os")).toBeNull();
  expect(await where("/os/anything")).toBeNull();
  expect(await where("/setup")).toBeNull();
  expect(await where("/api/agent/chats")).toBeNull();
});

test("the front doors and the chats go to the desktop, a chat as its chat", async () => {
  expect(await where("/")).toBe("http://localhost:3000/os");
  expect(await where("/login")).toBe("http://localhost:3000/os");
  expect(await where("/chat/new")).toBe("http://localhost:3000/os");
  expect(await where("/chat/a%20b")).toBe("http://localhost:3000/os?chat=a%20b");
});

test("any other page opens as the desktop's window for it", async () => {
  expect(await where("/memories?q=tea")).toBe("http://localhost:3000/os?open=%2Fmemories%3Fq%3Dtea");
  expect(await where("/chat/c1/review")).toBe("http://localhost:3000/os?open=%2Fchat%2Fc1%2Freview");
});

test("a write to the api from another site is refused, from this site it passes", async () => {
  const from = (site: string) => {
    const request = new NextRequest("http://localhost:3000/api/agent/chats", { method: "POST" });
    // The test page's Request drops this header when it is given up front.
    request.headers.set("sec-fetch-site", site);
    return proxy(request);
  };
  const refused = await from("cross-site");
  expect(refused.status).toBe(403);
  expect(await refused.json()).toEqual({ detail: "cross-site request refused" });
  expect((await from("same-origin")).status).toBe(200);
});
