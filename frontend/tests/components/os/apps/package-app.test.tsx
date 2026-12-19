// A package's app runs in a sandboxed frame and talks to its window by messages: the file goes in, its own service's calls are made, anything else is refused.
import "@/components/os/apps";
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { act, render, screen, waitFor } from "@testing-library/react";
import { PackageApp } from "@/components/os/apps/package-app";
import { answer, asked, json } from "../../../fetch";
import { router } from "../../../next";

type Posted = { message: Record<string, unknown>; transfer: unknown };

let posted: Posted[];
let opened: string[];
let restores: (() => void)[];

beforeEach(() => {
  posted = [];
  opened = [];
  const open = spyOn(window, "open").mockImplementation((url) => {
    opened.push(String(url));
    return null;
  });
  restores = [() => open.mockRestore()];
});

afterEach(() => {
  for (const restore of restores) restore();
});

/** The package's page inside its frame: the test page loads no frames, so a stand-in window records what it is told. */
function page(): Window {
  const frame = screen.getByTitle("raga") as HTMLIFrameElement;
  const inside = {
    postMessage: (message: Record<string, unknown>, _origin: string, transfer?: unknown) => {
      posted.push({ message, transfer });
    },
  } as unknown as Window;
  Object.defineProperty(frame, "contentWindow", { configurable: true, value: inside });
  return inside;
}

/** The page says something to its window. */
async function pageSays(from: Window, data: unknown) {
  await act(async () => {
    window.dispatchEvent(new MessageEvent("message", { data, source: from }));
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

function call(id: number, body: object | string, path = "/api/agent/tools/rest", method = "POST") {
  return { kind: "call", id, path, method, body: typeof body === "string" ? body : JSON.stringify(body) };
}

test("the frame loads the package's entry file", () => {
  render(<PackageApp name="raga" entry="index.html" file={null} />);
  expect(screen.getByTitle("raga").getAttribute("src")).toBe("/api/agent/apps/raga/index.html");
});

test("once the page is ready it is told the mode and handed the file as bytes", async () => {
  answer("/api/agent/files/song.json", new Response("{}"));
  render(<PackageApp name="raga" entry="index.html" file={{ path: "/sandbox/song.json", name: "song.json", content_type: "application/json" }} />);
  const inside = page();
  await pageSays(inside, { kind: "ready" });
  expect(posted[0]?.message).toEqual({ kind: "mode", mode: "dark" });
  expect(posted[1]?.message.kind).toBe("open");
  expect(posted[1]?.message.name).toBe("song.json");
  expect(posted[1]?.message.type).toBe("application/json");
});

test("a call on the package's own service is made and answered", async () => {
  answer("POST /api/agent/tools/rest", json({ status: 200, body: [] }));
  render(<PackageApp name="raga" entry="index.html" file={null} />);
  const inside = page();
  await pageSays(inside, call(1, { service: "raga", method: "GET" }));
  expect(asked.map((one) => one.url)).toEqual(["/api/agent/tools/rest"]);
  expect(posted).toEqual([{ message: { kind: "answer", id: 1, status: 200, body: JSON.stringify({ status: 200, body: [] }) }, transfer: undefined }]);
});

test("calls on another service, another tool, a GET or a body that is not JSON are refused", async () => {
  render(<PackageApp name="raga" entry="index.html" file={null} />);
  const inside = page();
  await pageSays(inside, call(1, { service: "github" }));
  await pageSays(inside, call(2, { service: "raga" }, "/api/agent/tools/bash"));
  await pageSays(inside, { kind: "call", id: 3, path: "/api/agent/tools/rest" });
  await pageSays(inside, call(4, "{broken"));
  const said = posted.map((one) => JSON.parse(String(one.message.body)).message);
  expect(said).toEqual([
    "a package's app calls only its own service, raga",
    "a package's app calls only the rest, grpc and graphql tools",
    "a package's app calls only the rest, grpc and graphql tools",
    "the call is not JSON",
  ]);
  expect(asked).toEqual([]);
});

test("a call the agent cannot take says it cannot be reached", async () => {
  answer("POST /api/agent/tools/rest", () => Promise.reject(new Error("down")));
  render(<PackageApp name="raga" entry="index.html" file={null} />);
  const inside = page();
  await pageSays(inside, call(1, { service: "raga" }));
  expect(posted[0]?.message.status).toBe(502);
});

test("a desktop address opens in its window, a web one in a tab, anything else nowhere", async () => {
  render(<PackageApp name="raga" entry="index.html" file={null} />);
  const inside = page();
  await pageSays(inside, { kind: "go", href: "/applications?open=raga" });
  await pageSays(inside, { kind: "go", href: "https://example.com" });
  await pageSays(inside, { kind: "go", href: "//evil.test" });
  await pageSays(inside, { kind: "go", href: "javascript:alert(1)" });
  expect(router.pushed).toEqual(["/applications?open=raga"]);
  expect(opened).toEqual(["https://example.com"]);
});

test("messages from anywhere but the package's page are ignored", async () => {
  render(<PackageApp name="raga" entry="index.html" file={null} />);
  page();
  await pageSays(window, { kind: "go", href: "/applications" });
  expect(router.pushed).toEqual([]);
});

test("a file opened later into a running page goes in at once", async () => {
  answer("/api/agent/files/b.json", new Response("[]"));
  const { rerender } = render(<PackageApp name="raga" entry="index.html" file={null} />);
  const inside = page();
  await pageSays(inside, { kind: "ready" });
  rerender(<PackageApp name="raga" entry="index.html" file={{ path: "/sandbox/b.json", name: "b.json", content_type: "application/json" }} />);
  await waitFor(() => expect(posted.some((one) => one.message.name === "b.json")).toBe(true));
});
