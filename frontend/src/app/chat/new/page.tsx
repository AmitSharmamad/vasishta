// A fresh chat: no id yet — the agent's server names it on the first turn
// and the address bar follows (lib/new-chat.ts). The model the console
// labels itself with is the server's, from its settings.
import { AgentError, instructions, settings } from "@/lib/agent";
import { Console, type ModelChoices } from "@/components/chat/console";

export const metadata = { title: "Vasishta — new chat" };

export const dynamic = "force-dynamic";

export default async function NewChatDoor({ searchParams }: { searchParams: Promise<{ draft?: string | string[] }> }) {
  const { draft } = await searchParams;
  let models: ModelChoices | null = null;
  let prompt: string | null = null;
  try {
    const shown = await settings();
    models = { startup: shown.model, switchable: shown.models, window: shown.window_tokens };
    prompt = await instructions();
  } catch (error) {
    if (!(error instanceof AgentError)) throw error;
  }
  return (
    <Console
      chat={null}
      models={models}
      prompt={prompt}
      initialDraft={(Array.isArray(draft) ? draft[0] : draft) ?? ""}
    />
  );
}
