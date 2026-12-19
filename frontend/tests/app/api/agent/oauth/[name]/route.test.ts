// The browser half of a sign-in: on to the vendor, or back to the service's panel with the reason.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { answer, json } from "../../../../../fetch";
import { GET } from "@/app/api/agent/oauth/[name]/route";

const service = { params: Promise.resolve({ name: "gh" }) };
const request = () => new NextRequest("http://localhost:3000/api/agent/oauth/gh");

test("a sign-in that starts goes on to the vendor", async () => {
  answer("/oauth/gh", new Response(null, { status: 302, headers: { location: "https://vendor/auth" } }));
  const response = await GET(request(), service);
  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toBe("https://vendor/auth");
});

test("a refused sign-in goes back to the panel with the reason", async () => {
  answer("/oauth/gh", json({ message: "no app" }, 400));
  const response = await GET(request(), service);
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("http://localhost:3000/applications?open=gh&error=no+app");
});

test("an agent that cannot be reached sends the browser back with that", async () => {
  answer("/oauth/gh", () => {
    throw new Error("down");
  });
  const response = await GET(request(), service);
  expect(new URL(response.headers.get("location")!).searchParams.get("error")).toBe("cannot reach the agent — is it running?");
});
