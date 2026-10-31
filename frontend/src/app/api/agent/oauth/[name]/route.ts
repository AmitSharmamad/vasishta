// The browser half of the sign-in. The agent's GET /oauth/<name> 302s to the
// vendor (state + S256 PKCE), but it lives at the server-only address the
// browser cannot name — so this route reads that redirect on the server and
// bounces the browser straight on to the vendor. The vendor's callback lands
// on the agent's own landing, which stores the token; the service's panel,
// still polling where it stands, flips to Connected. A refusal bounces back
// to the panel with the reason rather than throwing a page.
import { NextRequest, NextResponse } from "next/server";
import { AgentError, authorizeUrl } from "@/lib/agent";
import { serviceHref } from "@/lib/gate";

type Ctx = { params: Promise<{ name: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const { name } = await params;
  const back = (reason: string) => NextResponse.redirect(new URL(serviceHref(name, reason), req.url), 303);
  try {
    const { location, reason } = await authorizeUrl(name);
    if (location) return NextResponse.redirect(location, 302);
    return back(reason ?? "the sign-in could not start");
  } catch (error) {
    return back(error instanceof AgentError ? error.message : "cannot reach the agent");
  }
}
