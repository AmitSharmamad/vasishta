// First run, one leaf: make the first user (POST /setup on the agent's server,
// once). Once a user exists this leaf is closed: /login is the door.
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { AgentError, setupRequired } from "@/lib/agent";
import { SetupFlow } from "@/components/vasishta/setup-flow";

export const metadata: Metadata = { title: "Set up · Vasishta" };

export default async function SetupPage() {
  let unreachable: string | null = null;
  let required = true;
  try {
    required = await setupRequired();
  } catch (error) {
    if (!(error instanceof AgentError)) throw error;
    unreachable = error.message;
  }
  if (!required) redirect("/login");
  return <SetupFlow unreachable={unreachable} />;
}
