// One chat, for the browser: read back as events, or its next turn — a
// message, or the decision a paused turn waits for — piped as it streams.
import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { AgentError, readChat } from "@/lib/agent";
import { fail, pipeTurn } from "@/lib/agent-sse";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  try {
    return NextResponse.json(await readChat(id));
  } catch (error) {
    const detail = error instanceof AgentError ? error.message : "the chat could not be read";
    const status = error instanceof AgentError && error.status ? error.status : 502;
    return NextResponse.json({ error: detail }, { status });
  }
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, "expected a JSON body");
  }
  return pipeTurn(`/chats/${encodeURIComponent(id)}`, body, req.signal);
}
