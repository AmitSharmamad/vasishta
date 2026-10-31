// The About modal's facts (lib/about.ts), read when it opens.
import { NextResponse } from "next/server";
import { aboutFacts } from "@/lib/about";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await aboutFacts());
}
