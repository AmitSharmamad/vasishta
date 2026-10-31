// Forgetting a memory runs from its row in the browser, which cannot name the
// agent's server; DELETE /memories/<id> is proxied here. The one write the
// user has on a memory — the agent writes them through the chat.
import { NextRequest, NextResponse } from "next/server";
import { AgentError, forgetMemory } from "@/lib/agent";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  try {
    return NextResponse.json(await forgetMemory(id));
  } catch (error) {
    const detail = error instanceof AgentError ? error.message : "the memory could not be forgotten";
    const status = error instanceof AgentError && error.status ? error.status : 502;
    return NextResponse.json({ error: detail }, { status });
  }
}
