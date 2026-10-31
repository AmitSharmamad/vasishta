// Stopping a timer runs from its row's actions in the browser; POST
// /timers/<id>/stop is proxied here. The row answers as it stands.
import { NextRequest, NextResponse } from "next/server";
import { AgentError, stopTimer } from "@/lib/agent";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  try {
    const row = await stopTimer(id);
    return NextResponse.json({ label: row.label, state: row.state });
  } catch (error) {
    const detail = error instanceof AgentError ? error.message : "the timer could not be stopped";
    const status = error instanceof AgentError && error.status ? error.status : 502;
    return NextResponse.json({ error: detail }, { status });
  }
}
