// One kept chat, by its id: the console replays it from the agent's server
// and carries on. An id the server does not know opens a fresh chat instead.
import { redirect } from "next/navigation";
import { AgentError, instructions, readChat, settings } from "@/lib/agent";
import { Page, PageBody } from "@/components/app/page";
import { ErrorState } from "@/components/app/empty-state";
import { Console, type ModelChoices } from "@/components/chat/console";

export const metadata = { title: "Vasishta — the console" };

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ session: string }> };

export default async function ChatPage({ params }: Ctx) {
  const { session } = await params;
  try {
    await readChat(session);
  } catch (error) {
    if (!(error instanceof AgentError)) throw error;
    if (error.status === 404 || error.status === 422) redirect("/chat/new");
    return (
      <Page>
        <PageBody>
          <ErrorState message={error.message} hint="Check that the agent's server is running." />
        </PageBody>
      </Page>
    );
  }
  let models: ModelChoices | null = null;
  let prompt: string | null = null;
  try {
    const shown = await settings();
    models = { startup: shown.model, switchable: shown.models, window: shown.window_tokens };
    prompt = await instructions();
  } catch (error) {
    if (!(error instanceof AgentError)) throw error;
  }
  return <Console chat={session} models={models} prompt={prompt} />;
}
