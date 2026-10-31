// The door. A server leaf: while the agent's server has no user yet, the way in
// is /setup, not a password prompt; otherwise the sign-in form. `?next=` is
// where the proxy sent the visitor from, and where the form returns them.
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { AgentError, setupRequired } from "@/lib/agent";
import { SignInForm } from "@/components/vasishta/sign-in";

export const metadata: Metadata = { title: "Sign in · Vasishta" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  const back = typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/chat/new";
  let unreachable: string | null = null;
  let required = false;
  try {
    required = await setupRequired();
  } catch (error) {
    if (!(error instanceof AgentError)) throw error;
    unreachable = error.message;
  }
  if (required) redirect("/setup");
  return <SignInForm next={back} unreachable={unreachable} />;
}
