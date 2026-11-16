"use client";

// Slack, the slack package's app (apps/build.ts bundles it): the workspace's channels down the left, the open
// channel's messages (`?channel=` in the window's address), and a box to post
// to it. Every read and every post is one call of the agent's own rest tool
// (rest.ts), so the app never holds a token. A Slack
// that is not connected yet says so and opens it in Services. A channel's
// right-click menu opens it, copies its link, or asks about it in a new chat.
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icons } from "@/lib/icons";
import { Mark } from "@/lib/marks";
import { cn } from "@/lib/utils";
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Menu } from "@/components/app/menu";
import { askHref, copyLink } from "@/components/app/link-menu";
import { useOpenHref } from "@/components/os/open";
import { UNCONNECTED, rest } from "@/components/os/apps/rest";

const SERVICE = "slack";
/** A channel's address in the app. */
const channelAt = (id: string) => `/slack?channel=${id}`;
/** How often the open channel is read again. */
const POLL_MS = 15_000;

type Channel = { id: string; name: string; is_private?: boolean };
type Message = { ts: string; user?: string; bot_id?: string; username?: string; text: string };
type Member = { id: string; name: string; real_name?: string; profile?: { display_name?: string; real_name?: string } };

/** What a call came back as: Slack's own answer, or why it did not run. */
type Answer<T> = { ok: true; data: T } | { ok: false; refusal?: string; message: string };

/** One call against Slack through the rest tool; Slack answers 200 with ok: false when it refuses. */
async function slack<T>(reason: string, method: "GET" | "POST", endpoint: string, part: { query?: Record<string, string>; body?: object } = {}): Promise<Answer<T>> {
  const out = await rest<{ ok?: boolean; error?: string; needed?: string; provided?: string } & T>(SERVICE, reason, method, endpoint, part);
  if (!out.ok) return { ok: false, refusal: out.refusal, message: out.message };
  if (!out.body?.ok) {
    // A scope short: Slack names what the call needed and what the token was granted.
    const scope = out.body?.needed ? ` · needs ${out.body.needed}${out.body.provided ? `, has ${out.body.provided}` : ""}` : "";
    return { ok: false, message: `Slack said: ${out.body?.error ?? `HTTP ${out.status}`}${scope}`, refusal: out.body?.error };
  }
  return { ok: true, data: out.body };
}

export function SlackApp() {
  const router = useRouter();
  const go = useOpenHref();
  const search = useSearchParams();
  const open = search?.get("channel") ?? null;
  const [team, setTeam] = useState<string | null>(null);
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [members, setMembers] = useState<Record<string, string>>({});
  const [trouble, setTrouble] = useState<{ connect: boolean; scope?: boolean; message: string } | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const who = await slack<{ team: string }>("See which Slack workspace this is", "GET", "/auth.test");
      if (!alive) return;
      if (!who.ok) return setTrouble({ connect: UNCONNECTED.has(who.refusal ?? ""), message: who.message });
      setTeam(who.data.team);
      const [listed, people] = await Promise.all([
        slack<{ channels: Channel[] }>("List the workspace's channels", "GET", "/conversations.list", {
          query: { types: "public_channel,private_channel", exclude_archived: "true", limit: "200" },
        }),
        slack<{ members: Member[] }>("List the workspace's people, to name who wrote what", "GET", "/users.list", { query: { limit: "200" } }),
      ]);
      if (!alive) return;
      if (!listed.ok) return setTrouble({ connect: false, scope: listed.refusal === "missing_scope", message: listed.message });
      setChannels([...listed.data.channels].sort((a, b) => a.name.localeCompare(b.name)));
      if (people.ok) {
        setMembers(Object.fromEntries(people.data.members.map((m) => [m.id, m.profile?.display_name || m.real_name || m.name])));
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (trouble) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-secondary [&_svg]:size-7">
          <Mark slug={SERVICE} />
        </span>
        <p className="text-lg font-medium">{trouble.connect ? "Slack isn’t connected yet" : "Couldn’t reach Slack"}</p>
        <p className="max-w-md text-ui text-muted-foreground">{trouble.message}</p>
        {trouble.connect ? <Button onClick={() => router.push(`/applications?open=${SERVICE}`)}>Connect Slack</Button> : null}
        {trouble.scope ? <Button onClick={() => router.push(`/applications?open=${SERVICE}`)}>Sign in to Slack again</Button> : null}
      </div>
    );
  }

  const current = channels?.find((c) => c.id === open) ?? null;
  return (
    <div className="flex h-full min-h-0 bg-white text-[#1d1c1d] dark:bg-[#1a1d21] dark:text-[#d1d2d3]">
      <nav aria-label="Channels" className="flex w-64 shrink-0 flex-col overflow-y-auto bg-[#3f0e40] text-[#cfc3cf] dark:bg-[#19171d] dark:text-[#ababad]">
        <div className="flex h-12 shrink-0 items-center gap-1.5 px-4 text-[17px] font-bold text-white shadow-[inset_0_-1px_0_0_rgb(255_255_255/0.12)]">
          <span className="truncate">{team ?? "Slack"}</span>
          <Icons.Disclose className="size-3.5 shrink-0 opacity-80" />
        </div>
        <p className="flex items-center gap-1.5 px-4 pt-4 pb-1 text-[15px]">
          <Icons.Disclose className="size-3 opacity-70" />
          Channels
        </p>
        {channels === null ? (
          <span className="px-4 py-2">
            <Working />
          </span>
        ) : null}
        <div className="flex flex-col px-2 pb-3">
          {channels?.map((c) => (
            <Menu
              key={c.id}
              label={`#${c.name}`}
              items={[
                { label: "Open", primary: true, onSelect: () => router.push(channelAt(c.id)) },
                "rule",
                copyLink("Copy link", channelAt(c.id)),
                { label: "Ask in a new chat", onSelect: () => go(askHref(`About the #${c.name} channel in Slack: `)) },
              ]}
            >
              <Button
                variant="ghost"
                onClick={() => router.push(channelAt(c.id))}
                aria-current={c.id === open ? "page" : undefined}
                className={cn(
                  "h-7 justify-start gap-2 rounded-md px-3 text-[15px] font-normal focus-visible:ring-white/60",
                  c.id === open ? "bg-[#1164a3] font-medium text-white hover:bg-[#1164a3] hover:text-white" : "text-inherit hover:bg-[#350d36] hover:text-inherit dark:hover:bg-[#27242c]",
                )}
              >
                {c.is_private ? <Icons.Locked className="size-3.5 shrink-0 opacity-80" /> : <span className="w-3.5 shrink-0 text-center opacity-80">#</span>}
                <span className="truncate">{c.name}</span>
              </Button>
            </Menu>
          ))}
        </div>
      </nav>
      {current ? (
        <Conversation key={current.id} channel={current} members={members} />
      ) : (
        <p className="grid flex-1 place-items-center text-[15px] text-[#616061] dark:text-[#ababad]">{channels?.length ? "Pick a channel." : channels ? "No channels to show." : ""}</p>
      )}
    </div>
  );
}

/** Slack's avatar tints; each author keeps one, picked from their name. */
const TINTS = ["#e8912d", "#2bac76", "#1264a3", "#e01e5a", "#4a154b", "#36c5f0", "#9f69b6", "#de4e2b"];
const tint = (who: string) => TINTS[[...who].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % TINTS.length];
/** Messages from one author this close together read as one run, as Slack shows them. */
const RUN_SECONDS = 5 * 60;
const clock = (ts: string) => new Date(Number(ts) * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const day = (ts: string) => new Date(Number(ts) * 1000).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

/** One channel: its messages, oldest at the top, read again every few seconds, and the box to post to it. */
function Conversation({ channel, members }: { channel: Channel; members: Record<string, string> }) {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const read = useCallback(async () => {
    const got = await slack<{ messages: Message[] }>(`Read the latest messages in #${channel.name}`, "GET", "/conversations.history", {
      query: { channel: channel.id, limit: "50" },
    });
    if (!got.ok) return setProblem(got.message);
    setProblem(null);
    setMessages([...got.data.messages].reverse());
  }, [channel.id, channel.name]);

  useEffect(() => {
    const first = setTimeout(read);
    const timer = setInterval(read, POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [read]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  const post = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    const sent = await slack<{ ts: string }>(`Post a message to #${channel.name}`, "POST", "/chat.postMessage", { body: { channel: channel.id, text } });
    setSending(false);
    if (!sent.ok) return setProblem(sent.message);
    setDraft("");
    await read();
  };

  const who = (m: Message) => (m.user ? (members[m.user] ?? m.user) : (m.username ?? "bot"));
  return (
    <section className="flex min-w-0 flex-1 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-1 px-5 text-[18px] font-bold shadow-[inset_0_-1px_0_0_#dddddd] dark:shadow-[inset_0_-1px_0_0_#35373b]">
        <span className="opacity-70">{channel.is_private ? <Icons.Locked className="size-4" /> : "#"}</span>
        {channel.name}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto py-3">
        {messages === null && !problem ? (
          <span className="px-5">
            <Working />
          </span>
        ) : null}
        {messages?.length === 0 ? <p className="px-5 text-[15px] text-[#616061] dark:text-[#ababad]">No messages here yet.</p> : null}
        {messages?.map((m, i) => {
          const before = messages[i - 1];
          const newDay = !before || day(before.ts) !== day(m.ts);
          const run = !newDay && before && who(before) === who(m) && Number(m.ts) - Number(before.ts) < RUN_SECONDS;
          const name = who(m);
          return (
            <div key={m.ts}>
              {newDay ? (
                <div className="relative my-2 flex justify-center">
                  <span className="absolute inset-x-0 top-1/2 h-px bg-[#dddddd] dark:bg-[#35373b]" />
                  <span className="relative rounded-full border border-[#dddddd] bg-white px-4 py-0.5 text-[13px] font-bold dark:border-[#35373b] dark:bg-[#1a1d21]">{day(m.ts)}</span>
                </div>
              ) : null}
              <div className={cn("group flex gap-2 px-5 hover:bg-[#f8f8f8] dark:hover:bg-[#222529]", run ? "py-0.5" : "pt-2 pb-1")}>
                {run ? (
                  <span className="w-9 shrink-0 pt-0.5 text-right text-[11px] leading-[22px] text-[#616061] tabular-nums opacity-0 group-hover:opacity-100 dark:text-[#ababad]">{clock(m.ts)}</span>
                ) : (
                  <span style={{ backgroundColor: tint(name) }} className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-md text-[15px] font-bold text-white">
                    {name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0">
                  {run ? null : (
                    <p className="flex items-baseline gap-2">
                      <span className="text-[15px] font-black">{name}</span>
                      <span className="text-xs text-[#616061] tabular-nums dark:text-[#ababad]">{clock(m.ts)}</span>
                    </p>
                  )}
                  <p className="text-[15px] leading-[22px] break-words whitespace-pre-wrap">{m.text}</p>
                </div>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {problem ? <p className="px-5 pb-1 text-[13px] text-[#e01e5a]">{problem}</p> : null}
      <form
        className="mx-5 mb-5 shrink-0 rounded-lg border border-[#bbbdbf] focus-within:border-[#868686] focus-within:shadow-[0_0_0_1px_#868686] dark:border-[#565856] dark:focus-within:border-[#ababad] dark:focus-within:shadow-[0_0_0_1px_#ababad]"
        onSubmit={(e) => {
          e.preventDefault();
          void post();
        }}
      >
        <Textarea
          aria-label={`Message #${channel.name}`}
          placeholder={`Message #${channel.name}`}
          value={draft}
          rows={1}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter posts and Shift+Enter breaks the line, as in Slack.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void post();
            }
          }}
          className="max-h-40 min-h-11 resize-none rounded-none border-0 bg-transparent px-3 pt-3 pb-1 text-[15px] shadow-none placeholder:text-[#868686] focus-visible:ring-0 md:text-[15px] dark:bg-transparent"
        />
        <div className="flex justify-end px-2 pb-2">
          <Button
            type="submit"
            size="icon"
            aria-label="Send"
            disabled={!draft.trim() || sending}
            className="h-7 w-8 rounded bg-[#007a5a] text-white hover:bg-[#148567] disabled:bg-transparent disabled:text-[#868686] disabled:opacity-100 [&_svg]:size-4"
          >
            <Icons.Send />
          </Button>
        </div>
      </form>
    </section>
  );
}
