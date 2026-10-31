// One service on the agent's server, for the browser: the authenticate panel
// polls where it stands while a sign-in is in flight, and the panel's
// Uninstall removes it. The server is server-only, so these proxy it; only
// the standing is surfaced — never the spec, never a secret.
import { NextRequest, NextResponse } from "next/server";
import { AgentError, getService, uninstallService } from "@/lib/agent";
import { gateOfStanding } from "@/lib/gate";

type Ctx = { params: Promise<{ name: string }> };

function failed(error: unknown, fallback: string): NextResponse {
  const detail = error instanceof AgentError ? error.message : fallback;
  const status = error instanceof AgentError && error.status ? error.status : 502;
  return NextResponse.json({ error: detail }, { status });
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { name } = await params;
  try {
    const service = await getService(name);
    return NextResponse.json({
      name: service.name,
      gate: gateOfStanding(service),
      auth: service.auth,
      registered: service.registered,
      credential: service.credential,
      expires_at: service.expires_at,
    });
  } catch (error) {
    return failed(error, "the service could not be read");
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { name } = await params;
  try {
    return NextResponse.json(await uninstallService(name));
  } catch (error) {
    return failed(error, "the service could not be uninstalled");
  }
}
