// A file up from the browser to the agent's server, its facts back: the path
// is what a message then cites.
import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { agentBase, signedIn } from "@/lib/agent";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const name = req.nextUrl.searchParams.get("name")?.slice(0, 128) || "upload";
  const contentType = req.headers.get("content-type") || "application/octet-stream";
  const buf = await req.arrayBuffer().catch(() => null);
  if (!buf || buf.byteLength === 0) return NextResponse.json({ detail: "empty file" }, { status: 400 });
  let upstream: Response;
  try {
    upstream = await fetch(`${agentBase()}/files?name=${encodeURIComponent(name)}`, {
      method: "POST",
      headers: { "content-type": contentType, ...(await signedIn()) },
      body: buf,
      signal: req.signal,
    });
  } catch {
    return NextResponse.json({ detail: "cannot reach the agent — is it running?" }, { status: 502 });
  }
  const body = await upstream.arrayBuffer().catch(() => null);
  return new NextResponse(body, {
    status: upstream.status,
    headers: { "content-type": upstream.headers.get("content-type") ?? "application/json" },
  });
}
