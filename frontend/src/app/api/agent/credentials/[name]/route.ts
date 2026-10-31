// The connect form runs in the browser, which cannot name the agent's server —
// so PUT and DELETE /credentials/<name> are proxied here. The secret arrives in
// the PUT body, is forwarded once, and is echoed by nothing: the server answers
// with the service and the expiry only.
import { NextRequest, NextResponse } from "next/server";
import { AgentError, deleteCredential, putCredential } from "@/lib/agent";

type Ctx = { params: Promise<{ name: string }> };

function failed(error: unknown, fallback: string): NextResponse {
  const detail = error instanceof AgentError ? error.message : fallback;
  const status = error instanceof AgentError && error.status ? error.status : 502;
  return NextResponse.json({ error: detail }, { status });
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  const { name } = await params;
  let body: { value?: string; expires_at?: string | null };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "expected a JSON body" }, { status: 400 });
  }
  const value = String(body.value ?? "");
  if (!value) return NextResponse.json({ error: "the secret is required" }, { status: 400 });
  const expiresAt = typeof body.expires_at === "string" && body.expires_at ? body.expires_at : null;
  try {
    const stored = await putCredential(name, value, expiresAt);
    return NextResponse.json({ service: stored.service, expires_at: stored.expires_at });
  } catch (error) {
    return failed(error, "the credential could not be stored");
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { name } = await params;
  try {
    const removed = await deleteCredential(name);
    return NextResponse.json({ service: name, removed });
  } catch (error) {
    return failed(error, "the credential could not be removed");
  }
}
