// The connect form says how a service is proven on its api path — one scheme,
// keyed by type — and the browser cannot name the agent's server, so the
// scheme, or the name of the service it is proven the same as, is proxied to
// PUT /services/<name>/auth/api here, and read back by GET for the chat's
// sign-in card. No secret rides either way: a key's header name, an OAuth
// app's URLs and client id, nothing more.
import { NextRequest, NextResponse } from "next/server";
import { AgentError, getServiceAuth, putServiceAuth } from "@/lib/agent";

type Ctx = { params: Promise<{ name: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { name } = await params;
  try {
    const row = await getServiceAuth(name, "api");
    if (row === null) return NextResponse.json({ error: "no api scheme" }, { status: 404 });
    const config = { ...row.config };
    delete config.client_secret;
    return NextResponse.json(config);
  } catch (error) {
    const detail = error instanceof AgentError ? error.message : "the scheme could not be read";
    const status = error instanceof AgentError && error.status ? error.status : 502;
    return NextResponse.json({ error: detail }, { status });
  }
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  const { name } = await params;
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "expected a JSON body" }, { status: 400 });
  }
  const scheme = typeof body?.type === "string" && body.type;
  const sameAs = typeof body?.service === "string" && body.service;
  if (!scheme && !sameAs) {
    return NextResponse.json({ error: "the scheme's type, or the service it is proven as, is required" }, { status: 400 });
  }
  try {
    const row = await putServiceAuth(name, "api", body);
    return NextResponse.json({ service: name, type: row.config.type });
  } catch (error) {
    const detail = error instanceof AgentError ? error.message : "the scheme could not be set";
    const status = error instanceof AgentError && error.status ? error.status : 502;
    return NextResponse.json({ error: detail }, { status });
  }
}
