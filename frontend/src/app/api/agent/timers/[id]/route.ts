// Removing a timer runs from its row's actions in the browser; DELETE
// /timers/<id> is proxied here. Its fires and their notifications go with it.
import { NextRequest, NextResponse } from "next/server";
import { AgentError, removeTimer } from "@/lib/agent";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  try {
    return NextResponse.json(await removeTimer(id));
  } catch (error) {
    const detail = error instanceof AgentError ? error.message : "the timer could not be removed";
    const status = error instanceof AgentError && error.status ? error.status : 502;
    return NextResponse.json({ error: detail }, { status });
  }
}
