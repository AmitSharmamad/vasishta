// The desktop: the chat as the ground, the rest of the app as windows over it
// (components/os). `?chat=` names the chat on the ground; without it a fresh
// one opens, and it keeps its own address, /os, once the server names it.
// `?draft=` fills a fresh chat's box (the spotlight's Ask). A session the
// agent's server no longer knows gets the desktop's login screen.
import { redirect } from "next/navigation";
import {
  AgentError,
  instructions,
  listChats,
  listNotifications,
  readChat,
  settings,
  type ChatRow,
} from "@/lib/agent";
import { Console, type ModelChoices } from "@/components/chat/console";
import { Desktop } from "@/components/os/desktop";
import { LoginScreen } from "@/components/os/lock";
// The windows' pages, imported here so this page registers their client parts (see windows.tsx).
import "./windows";

export const metadata = { title: "Vasishta" };

export const dynamic = "force-dynamic";

type Ctx = { searchParams: Promise<{ chat?: string | string[]; draft?: string | string[] }> };

export default async function DesktopPage({ searchParams }: Ctx) {
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const chat = one(params.chat) || null;
  const draft = chat ? "" : one(params.draft);
  if (chat) {
    try {
      await readChat(chat);
    } catch (error) {
      if (!(error instanceof AgentError)) throw error;
      if (error.status === 401) return <LoginScreen unreachable={null} />;
      if (error.status === 404 || error.status === 422) redirect("/os");
    }
  }
  let models: ModelChoices | null = null;
  let prompt: string | null = null;
  let chats: ChatRow[] = [];
  let unread = 0;
  try {
    const shown = await settings();
    models = { startup: shown.model, switchable: shown.models, window: shown.window_tokens };
    prompt = await instructions();
    chats = (await listChats(0, 24)).chats;
    unread = (await listNotifications("unread")).length;
  } catch (error) {
    if (!(error instanceof AgentError)) throw error;
    if (error.status === 401) return <LoginScreen unreachable={null} />;
  }
  return (
    <Desktop chat={chat} chats={chats} unread={unread} models={models}>
      <Console key={`${chat ?? "new"}:${draft}`} chat={chat} models={models} prompt={prompt} initialDraft={draft} />
    </Desktop>
  );
}
