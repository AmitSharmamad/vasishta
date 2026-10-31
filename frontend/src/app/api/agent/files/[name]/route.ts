// A kept file down to the browser, by the name the agent's server gave it. A
// player's range request goes through and its length and range come back, so
// audio and video know their duration and seek.
import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { agentBase, signedIn } from "@/lib/agent";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ name: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const { name } = await params;
  let upstream: Response;
  try {
    upstream = await fetch(`${agentBase()}/files/${encodeURIComponent(name)}`, {
      headers: { ...(await signedIn()), ...(req.headers.has("range") ? { range: req.headers.get("range")! } : {}) },
      signal: req.signal,
    });
  } catch {
    return NextResponse.json({ detail: "cannot reach the agent — is it running?" }, { status: 502 });
  }
  if (!upstream.ok) return NextResponse.json({ detail: `the agent replied HTTP ${upstream.status}` }, { status: upstream.status });
  const headers = new Headers({
    "content-type": upstream.headers.get("content-type") ?? "application/octet-stream",
    "content-disposition": `inline; filename="${name.replaceAll('"', "")}"`,
  });
  for (const key of ["content-length", "content-range", "accept-ranges"]) {
    const value = upstream.headers.get(key);
    if (value) headers.set(key, value);
  }
  return new NextResponse(upstream.body, { status: upstream.status, headers });
}
