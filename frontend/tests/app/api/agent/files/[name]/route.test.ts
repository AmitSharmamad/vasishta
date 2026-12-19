// A kept file down to the browser: its type, its name, and a player's range passed through.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { answer, json } from "../../../../../fetch";
import { GET } from "@/app/api/agent/files/[name]/route";

const file = { params: Promise.resolve({ name: 'song".mp3' }) };
const url = "http://localhost:3000/api/agent/files/song.mp3";

test("the file comes back with its type, length and range, named inline", async () => {
  answer(
    '/files/song%22.mp3',
    new Response("abc", { status: 206, headers: { "content-type": "audio/mpeg", "content-range": "bytes 0-2/3", "accept-ranges": "bytes" } }),
  );
  const response = await GET(new NextRequest(url, { headers: { range: "bytes=0-2" } }), file);
  expect(response.status).toBe(206);
  expect(response.headers.get("content-type")).toBe("audio/mpeg");
  expect(response.headers.get("content-disposition")).toBe('inline; filename="song.mp3"');
  expect(response.headers.get("content-range")).toBe("bytes 0-2/3");
  expect(await response.text()).toBe("abc");
});

test("a missing file or an agent that cannot be reached says so", async () => {
  answer("/files/song%22.mp3", json({}, 404));
  expect(await (await GET(new NextRequest(url), file)).json()).toEqual({ detail: "the agent replied HTTP 404" });
  answer("/files/song%22.mp3", () => {
    throw new Error("down");
  });
  expect((await GET(new NextRequest(url), file)).status).toBe(502);
});
