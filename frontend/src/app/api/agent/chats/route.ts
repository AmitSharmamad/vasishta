// The chats, for the browser: the list, and a new chat's first turn piped
// back as the agent streams it, its id on the X-Chat header.
import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { CHATS_PER_PAGE, AgentError, listChats } from "@/lib/agent";
import { fail, pipeTurn } from "@/lib/agent-sse";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const offset = Math.max(Number(params.get("offset")) || 0, 0);
  const limit = Math.max(Number(params.get("limit")) || CHATS_PER_PAGE, 1);
  try {
    return NextResponse.json(await listChats(offset, limit));
  } catch (error) {
    const detail = error instanceof AgentError ? error.message : "the chats could not be listed";
    const status = error instanceof AgentError && error.status ? error.status : 502;
    return NextResponse.json({ error: detail }, { status });
  }
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, "expected a JSON body");
  }
  return pipeTurn("/chats", body, req.signal);
}
