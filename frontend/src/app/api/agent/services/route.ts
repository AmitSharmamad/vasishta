// The installed services for the browser, as names and where each stands: the
// chat's sign-in card offers the connected ones to share a credential with.
// Only the standing is surfaced — never the spec, never a secret.
import { NextResponse } from "next/server";
import { AgentError, listServices } from "@/lib/agent";
import { gateOfStanding, shareable } from "@/lib/gate";

export async function GET() {
  try {
    const { services } = await listServices("", 0, 200);
    return NextResponse.json(
      services.map((row) => ({ name: row.name, gate: gateOfStanding(row), shareable: shareable(row) })),
    );
  } catch (error) {
    const detail = error instanceof AgentError ? error.message : "the services could not be read";
    const status = error instanceof AgentError && error.status ? error.status : 502;
    return NextResponse.json({ error: detail }, { status });
  }
}
