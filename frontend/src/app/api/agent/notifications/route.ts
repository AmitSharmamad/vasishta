// The bell reads what is unread from the browser, which cannot name the
// agent's server — so GET /notifications is proxied here, as it is.
import { NextResponse } from "next/server";
import { AgentError, listNotifications } from "@/lib/agent";

export async function GET() {
  try {
    return NextResponse.json(await listNotifications("unread"));
  } catch (error) {
    const detail = error instanceof AgentError ? error.message : "the notifications could not be read";
    const status = error instanceof AgentError && error.status ? error.status : 502;
    return NextResponse.json({ error: detail }, { status });
  }
}
