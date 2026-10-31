// Marking a notification read runs in the browser; POST /notifications/<id>/read
// is proxied here. The one write the user has on a notification.
import { NextRequest, NextResponse } from "next/server";
import { AgentError, readNotification } from "@/lib/agent";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  try {
    return NextResponse.json(await readNotification(id));
  } catch (error) {
    const detail = error instanceof AgentError ? error.message : "the notification could not be marked read";
    const status = error instanceof AgentError && error.status ? error.status : 502;
    return NextResponse.json({ error: detail }, { status });
  }
}
