// Stopping a webhook runs from its row's actions in the browser; POST
// /webhooks/<id>/stop is proxied here. The row answers without its secret.
import { NextRequest, NextResponse } from "next/server";
import { AgentError, stopWebhook } from "@/lib/agent";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  try {
    const row = await stopWebhook(id);
    return NextResponse.json({ label: row.label, state: row.state });
  } catch (error) {
    const detail = error instanceof AgentError ? error.message : "the webhook could not be stopped";
    const status = error instanceof AgentError && error.status ? error.status : 502;
    return NextResponse.json({ error: detail }, { status });
  }
}
