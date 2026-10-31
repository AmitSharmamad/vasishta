// The vendor's app the user registered for an oauth service: its id and its
// secret, forwarded once to PUT /credentials/<name>/app, where the secret is
// sealed into the service's oauth row and never read back.
import { NextRequest, NextResponse } from "next/server";
import { AgentError, registerApp } from "@/lib/agent";

type Ctx = { params: Promise<{ name: string }> };

export async function PUT(req: NextRequest, { params }: Ctx) {
  const { name } = await params;
  let body: { client_id?: string; client_secret?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "expected a JSON body" }, { status: 400 });
  }
  const clientId = String(body.client_id ?? "").trim();
  const clientSecret = String(body.client_secret ?? "");
  if (!clientId || !clientSecret) {
    return NextResponse.json({ error: "the client id and the client secret are required" }, { status: 400 });
  }
  try {
    return NextResponse.json(await registerApp(name, clientId, clientSecret));
  } catch (error) {
    const detail = error instanceof AgentError ? error.message : "the app could not be registered";
    const status = error instanceof AgentError && error.status ? error.status : 502;
    return NextResponse.json({ error: detail }, { status });
  }
}
