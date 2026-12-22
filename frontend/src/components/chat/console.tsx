"use client";

// The chat console: the transcript, the composer, the context rail, and the
// one turn in flight. A turn goes to the agent's server through the console's
// own proxy (/api/agent/chats) and streams back as six kinds of event, which
// fold into a transcript of typed entries — the user's words, the model's
// text as it comes, each tool call and its result, a call held for the
// user's say or for a credential, the answer. A kept chat replays as the
// same events on open; a message typed while a call is held closes it.
// The transcript lives in memory for the page's life (lib/transcript.ts),
// never in the browser's storage: the agent's checkpoint is the record.
// The parts beside it: transcript.tsx (the scrolling list), message.tsx (one
// entry of each kind), composer.tsx (the box), beside.tsx (the one pane beside it: the Tool of Thoughts in
// review.tsx, or a forked chat in forks.tsx).
//
// The address bar decides which chat is shown. The console moves it in place
// twice — a new chat takes its id, the work goes on in another chat — and
// only through `rename`, so the move is expected and the turn in flight keeps
// streaming. Any other change of address (a link, Back, New) mounts a fresh
// console for the chat the address names.
import { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import {
  followChat,
  openChat,
  readChat,
  resumeChat,
  stopChat,
  tellChat,
  uploadFile,
  type AgentEvent,
  type Turn,
} from "@/lib/agent-stream";
import {
  addUsage,
  argsOf,
  hashOf,
  NO_USAGE,
  pointerOf,
  stillRunning,
  StreamError,
  type Attachment,
  type Entry,
  type Usage,
} from "@/lib/chat-stream";
import { nameStartedChat, useFreshChats } from "@/lib/new-chat";
import { reviewOf, type PermissionDecision } from "@/lib/permission";
import { setPref, usePrefs } from "@/lib/prefs";
import { AGAIN, useRunning } from "@/lib/processes";
import {
  claim,
  forgetTranscript,
  nameOf,
  NEW,
  transcriptOf,
  unclaim,
  updateTranscript,
  useTranscript,
} from "@/lib/transcript";
import { openShelved, showFile, usePanelWidth, useShelf, useViewer } from "@/lib/viewer";
import { cn } from "@/lib/utils";
import { Icons } from "@/lib/icons";
import { CountBadge } from "@/components/app/count-badge";
import { Composer } from "./composer";
import { Beside } from "./beside";
import { Brief, ForkDot, ForksContext, briefOf, forkRuns, paneOf, useForks, useOpened } from "./forks";
import { PointerProvider } from "./pointers";
import { HINTS, NewChatStart, StagePreview, type Idea } from "./new-chat";
import { useWide } from "./render/stage-card";
import { RunReviewView } from "./review";
import { TranscriptView } from "./transcript";
import { isPause } from "./work";
import { showInstall } from "@/lib/installs";
import { showPause } from "@/lib/pauses";
import { chatHref } from "@/components/os/links";

/** How many seconds the server holds one ask for a chat's next turn: under the 25 it allows
 *  and the 30 a proxy gives a call that has not answered. */
const FOLLOW_WAIT = 20;

/** The models a composer may offer: the server's default and the ones a turn may name. */
export type ModelChoices = {
  startup: string;
  switchable: string[];
  window: number;
};

/** A kept file as the composer and the viewer know it. */
function attachmentOf(kept: {
  path: string;
  content_type: string;
  bytes: number;
  name: string;
}): Attachment {
  return {
    staged_file: kept.path,
    content_type: kept.content_type,
    bytes: kept.bytes,
    name: kept.name,
  };
}

/** One event folded into the entries: the user's words, the model's reasoning
 *  and text as they come, a call opened, its result landed, a call held for
 *  the user, the answer, a failure. Usage is not an entry: it is stamped on
 *  the answer it belongs to and summed on the transcript (see runTurn). */
export function fold(prev: Entry[], event: AgentEvent): Entry[] {
  switch (event.kind) {
    case "message": {
      // The user's words as saved open with their pointer; the bubble keeps the words.
      const { hash, body } = pointerOf(event.content);
      return [...prev, { kind: "user", text: body, pointer: hash ?? undefined }];
    }
    case "thinking": {
      const last = prev[prev.length - 1];
      if (last?.kind === "thinking" && last.endedAt === undefined)
        return [
          ...prev.slice(0, -1),
          { ...last, text: last.text + event.content },
        ];
      return [
        ...settle(prev),
        { kind: "thinking", text: event.content, startedAt: Date.now() },
      ];
    }
    case "text": {
      const last = prev[prev.length - 1];
      if (last?.kind === "answer" && last.live)
        return [
          ...prev.slice(0, -1),
          { ...last, text: last.text + event.content },
        ];
      return [
        ...settle(prev),
        { kind: "answer", text: event.content, live: true },
      ];
    }
    case "shown_memories":
      return [...settle(prev), { kind: "memories", memories: event.memories }];
    case "installing":
    case "uninstalling": {
      // The running batch's row takes the service's latest word; the event's
      // kind names its tool, and the last such call without a result is it.
      const tool = event.kind === "installing" ? "install" : "uninstall";
      const at = prev.findLastIndex((e) => e.kind === "tool" && e.name === tool && e.result === undefined);
      const entry = prev[at];
      if (entry?.kind !== "tool") return prev;
      const rest = (entry.installing ?? []).filter((s) => s.name !== event.name);
      return prev.map((e, i) => (i === at ? { ...entry, installing: [...rest, event] } : e));
    }
    case "usage": {
      const at = prev.findLastIndex((e) => e.kind === "answer");
      const user = prev.findLastIndex((e) => e.kind === "user");
      if (at <= user) return prev;
      return prev.map((e, i) =>
        i === at && e.kind === "answer"
          ? {
              ...e,
              usage: {
                input: event.input,
                output: event.output,
                cached: event.cached,
              },
            }
          : e,
      );
    }
    case "error":
      return [...settle(prev), { kind: "error", text: event.message }];
    case "tool_call":
      return [
        ...settle(prev),
        {
          kind: "tool",
          callId: event.id,
          name: event.name,
          args: event.call,
          startedAt: Date.now(),
        },
      ];
    case "tool_result": {
      const next = [...prev];
      for (let i = next.length - 1; i >= 0; i--) {
        const entry = next[i];
        // A call the agent did not wait for is answered twice: at once, that it runs, and
        // later with its result, which takes the first answer's place on the row.
        // A fork not waited on answers at once that its chat runs, and later with that chat's answer.
        if (
          entry?.kind === "tool" &&
          (entry.result === undefined || stillRunning(entry.result) || (entry.name === "fork" && forkRuns(entry.result))) &&
          entry.callId === event.id
        ) {
          next[i] = {
            ...entry,
            result: event.result,
            judgment: event.judgment ?? undefined,
            endedAt: stillRunning(event.result) ? undefined : Date.now(),
          };
          return next;
        }
      }
      return [
        ...next,
        {
          kind: "tool",
          callId: event.id,
          name: event.name,
          args: undefined,
          result: event.result,
          judgment: event.judgment ?? undefined,
        },
      ];
    }
    case "signin":
      return [
        ...settle(prev),
        {
          kind: "signin",
          service: event.service,
          refusal: event.refusal,
          message: event.message,
        },
      ];
    case "ask": {
      const last = prev[prev.length - 1];
      const review = reviewOf(event.name, event.description);
      const call = {
        tool: event.name,
        args: event.call,
        reaches: event.reaches === true,
        ...(review ? { review } : {}),
      };
      if (last?.kind === "permission" && last.decided === undefined) {
        return [
          ...prev.slice(0, -1),
          { ...last, calls: [...last.calls, call] },
        ];
      }
      return [...settle(prev), { kind: "permission", calls: [call] }];
    }
    case "opening":
      return [
        ...prev,
        {
          kind: "opening",
          chat: event.chat,
          brief: event.brief,
          pointers: event.pointers,
        },
      ];
    case "continued":
      return [...settle(prev), { kind: "continued", chat: event.chat }];
    case "answer": {
      // The answer as saved opens with its pointer; the streamed words did not.
      const { hash, body } = pointerOf(event.content);
      const at = prev.findLastIndex((e) => e.kind === "answer" && e.live);
      if (at !== -1)
        return prev.map((e, i) =>
          i === at && e.kind === "answer"
            ? { ...e, live: false, text: body || e.text, pointer: hash ?? undefined }
            : e,
        );
      return body.trim()
        ? [...prev, { kind: "answer", text: body, pointer: hash ?? undefined }]
        : prev;
    }
  }
}

/** Nothing streams any more: the live answer, if any, is what it is, and an
 *  open thinking block is closed with its stamp. */
export function settle(prev: Entry[]): Entry[] {
  return prev.map((e) =>
    e.kind === "answer" && e.live
      ? { ...e, live: false }
      : e.kind === "thinking" && e.endedAt === undefined
        ? { ...e, endedAt: Date.now() }
        : e,
  );
}

/** A call's tokens added to the chat's total. */
function tally(
  usage: Usage,
  event: { input: number; output: number; cached: number },
): Usage {
  return addUsage(usage, {
    input: event.input,
    output: event.output,
    cached: event.cached,
  });
}

type ConsoleProps = {
  /** The chat's id from the path; null for a chat the first message opens. */
  chat: string | null;
  /** The server's default model and the ones a turn may name; null when its settings could not be read. */
  models: ModelChoices | null;
  /** What the model is told, for the empty chat to show; null when it could not be read. */
  prompt: string | null;
  /** Text the composer opens with (a new chat's `?draft=`); never sent for the user. */
  initialDraft?: string;
  /** A message's or result's hash to jump to once the chat is read (the agent's open). */
  at?: string;
};

/** The chat an address names: null at /chat/new, undefined off the chat pages. */
export function chatAt(path: string): string | null | undefined {
  if (path === "/chat/new") return null;
  if (!path.startsWith("/chat/")) return undefined;
  return decodeURIComponent(path.slice("/chat/".length));
}

export function Console(props: ConsoleProps) {
  const path = usePathname();
  const search = useSearchParams();
  const fresh = useFreshChats();
  // `expect` is the address the console is moving itself to; reaching it keeps
  // this console, reaching any other mounts the next one.
  const [mount, setMount] = useState<{
    path: string;
    expect: string | null;
    n: number;
  }>({ path, expect: null, n: 0 });
  if (path !== mount.path)
    setMount({
      path,
      expect: null,
      n: path === mount.expect ? mount.n : mount.n + 1,
    });
  const rename = (to: string) => {
    // On the desktop the chat is named in the desktop's own address (/os?chat=), which keeps the path.
    const there = window.location.pathname === "/os" ? chatHref(chatAt(to) ?? null) : to;
    setMount((m) => ({ ...m, expect: new URL(there, window.location.origin).pathname }));
    // eslint-disable-next-line no-restricted-syntax -- the one place the console moves its own address
    window.history.replaceState(null, "", there);
  };
  // On the desktop the chat and its draft ride the query, which New moves without asking the server.
  const desktop = path === "/os";
  const at = desktop ? search.get("chat") : chatAt(path);
  return (
    <ChatConsole
      key={`${mount.n}.${fresh}`}
      {...props}
      chat={at === undefined ? props.chat : at}
      initialDraft={desktop ? (search.get("draft") ?? "") : props.initialDraft}
      rename={rename}
    />
  );
}

/** What the pane beside the talk holds when it is not a forked chat, which it knows by its id. */
const THOUGHTS = "thoughts";

/** A chat in a tab of the Chats app (components/os/apps/chats.tsx): the same console, sized
 *  to its tab, with no stage preview beside a new chat, and its name told to the tab instead
 *  of the address bar, which the tabs share. */
export function EmbeddedChat({ onChat, ...props }: ConsoleProps & { onChat: (id: string) => void; send?: boolean }) {
  return <ChatConsole {...props} embedded rename={(to) => { const id = chatAt(new URL(to, window.location.origin).pathname); if (id) onChat(id); }} />;
}

/** A forked chat in a pane of the chat that forked it (forks.tsx): read and followed as any
 *  chat is, with no header, no input bar and no pane of its own: a fork in it opens in this one. `over` is the chat that holds the pane. */
export function PaneChat({ chat, over }: { chat: string; over: string | null }) {
  return <ChatConsole chat={chat} models={null} prompt={null} embedded pane over={over} rename={() => {}} />;
}

function ChatConsole({
  chat,
  models,
  prompt,
  initialDraft = "",
  at,
  rename,
  embedded = false,
  pane = false,
  over = null,
  send: sendFirst = false,
}: ConsoleProps & {
  /** A new chat that sends its draft as soon as it opens (the desktop's Ask box). */
  send?: boolean;
  /** Moves the address bar to `path` without leaving this console. */
  rename: (path: string) => void;
  /** In a tab of the Chats app rather than a page of its own. */
  embedded?: boolean;
  /** In a pane of the chat that forked it. */
  pane?: boolean;
  /** The chat that holds that pane. */
  over?: string | null;
}) {
  const prefs = usePrefs();
  const [id, setId] = useState<string | null>(chat);
  const view = id ?? NEW;
  const transcript = useTranscript(view);
  const { entries } = transcript;
  // The chats running now: whether this one runs a turn this page did not begin, whether it was
  // forked, and the chats under it.
  const running = useRunning();

  const [draft, setDraft] = useState(initialDraft);
  const [busy, setBusy] = useState(false);
  /** When the last request was sent and when its turn ended: the composer's clock runs between them, then holds. */
  const [staged, setStaged] = useState<{
    view: string;
    files: Attachment[];
    error: string | null;
  }>({ view, files: [], error: null });
  const attachments = staged.view === view ? staged.files : [];
  const uploadError = staged.view === view ? staged.error : null;
  const [uploading, setUploading] = useState(false);
  /** The new chat's stage preview; its close hides it until a new chat. */
  const [preview, setPreview] = useState(!embedded);
  const [atBottom, setAtBottom] = useState(true);

  const endRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const count = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  /** The chat the turn in flight runs on, as the server named it: what Stop stops. */
  const runningRef = useRef<string | null>(null);
  /** The messages sent while a turn ran that the agent has not taken in yet, oldest first. The
   *  ref is what the stream's loop reads; the state is what is drawn. */
  const [queued, setQueued] = useState<string[]>([]);
  const queuedRef = useRef<string[]>([]);
  const wait = (texts: string[]) => {
    queuedRef.current = texts;
    setQueued(texts);
  };
  /** How many of the turn's waiting messages this page drew itself, as it sent the turn. */
  const drawnRef = useRef(0);
  const loading = useRef(new Set<string>());
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  });

  const setEntries = (fn: (prev: Entry[]) => Entry[]) =>
    updateTranscript(viewRef.current, (t) => ({
      ...t,
      entries: fn(t.entries),
    }));
  const push = (entry: Entry) => setEntries((prev) => [...prev, entry]);
  /** The same function from one draw to the next, so a step that has not changed is not drawn again. */
  const openFile = useCallback((file: Attachment) => showFile(view, file), [view]);

  /** Whether the leaf follows the newest line; the pill is its inverse. */
  const follow = (on: boolean) => {
    stick.current = on;
    setAtBottom(on);
  };

  // The install or uninstall running in this chat, for the desktop's own window (lib/installs.ts).
  // A dry run writes nothing, so it stays in the chat.
  useEffect(() => {
    const at = entries.findLastIndex(
      (e) => e.kind === "tool" && (e.name === "install" || e.name === "uninstall") && !!e.installing?.length && argsOf(e.args).dry_run !== true,
    );
    const entry = entries[at];
    if (entry?.kind !== "tool" || !entry.installing) return;
    const packages = argsOf(entry.args).packages;
    showInstall({
      key: `${view}:${at}`,
      tool: entry.name === "uninstall" ? "uninstall" : "install",
      packages: Array.isArray(packages) && packages.length > 0,
      steps: entry.installing,
      done: entry.result !== undefined,
    });
  }, [entries, view]);

  useEffect(() => {
    const added = entries.length > count.current;
    count.current = entries.length;
    const tail = entries[entries.length - 1];
    if (busy && added && tail?.kind === "user") {
      const turns =
        scrollRef.current?.querySelectorAll<HTMLElement>("[data-turn]");
      turns?.[turns.length - 1]?.scrollIntoView({ block: "start" });
      return;
    }
    // The talk's own box is scrolled, never what stands around it.
    if (stick.current) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [entries, busy]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  const onScroll = () => {
    const el = scrollRef.current;
    const end = endRef.current;
    if (el && end)
      follow(
        end.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom <
          140,
      );
  };

  const jump = () => {
    follow(true);
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  };

  /** A new chat's id, once the server names it: the view moves under it and the address bar follows. */
  const adopt = (named: string) => {
    if (!named || viewRef.current !== NEW) return;
    // Opened here, the chat is already in view: nothing to replay.
    updateTranscript(named, () => ({ ...transcriptOf(NEW), loaded: true }));
    forgetTranscript(NEW);
    viewRef.current = named;
    setId(named);
    setStaged((prev) => (prev.view === NEW ? { ...prev, view: named } : prev));
    if (embedded) rename(`/chat/${encodeURIComponent(named)}`);
    else nameStartedChat(named, rename);
  };

  /** The work went on in another chat: the view moves there and the address bar follows; the
   *  old transcript stays in the store, so Back shows it. The new chat replays on arrival. */
  const moveTo = (chat: string) => {
    viewRef.current = chat;
    setId(chat);
    setStaged((prev) => ({ ...prev, view: chat, files: [], error: null }));
    rename(`/chat/${encodeURIComponent(chat)}`);
  };

  /** Stream one turn and fold its events. The turn runs on the server apart
   *  from this page: the controller only ends the reading, when the page goes. */
  const runTurn = async (open: (signal: AbortSignal) => Turn, controller = new AbortController()) => {
    setBusy(true);
    follow(true);
    abortRef.current = controller;
    // Events fold in batches, one store write a frame: a token at a time, each
    // its own synchronous render, would hold the main thread for the whole turn.
    // A timer rather than requestAnimationFrame, so a hidden window still folds.
    const queue: AgentEvent[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      clearTimeout(timer);
      timer = undefined;
      const batch = queue.splice(0);
      if (batch.length)
        updateTranscript(viewRef.current, (t) => {
          let next = { ...t, entries: batch.reduce(fold, t.entries) };
          for (const event of batch)
            if (event.kind === "usage")
              next = {
                ...next,
                usage: tally(next.usage, event),
                window: event.input + event.output,
              };
          return next;
        });
    };
    try {
      const { id: named, events } = open(controller.signal);
      void named
        .then((chat) => {
          runningRef.current = chat;
          adopt(chat);
        })
        .catch(() => {});
      for await (const event of events) {
        // A message that waited for the turn has gone in: its bubble leaves the wait and lands
        // here, where the agent took it. One this page already drew, on a send that swept the
        // wait into the talk, is not drawn again.
        if (event.kind === "message" && queuedRef.current.length) wait(queuedRef.current.slice(1));
        else if (event.kind === "message" && drawnRef.current > 0) {
          drawnRef.current -= 1;
          continue;
        }
        queue.push(event);
        if (event.kind !== "continued") {
          timer ??= setTimeout(flush, 16);
          continue;
        }
        // Everything up to here, this event too, belongs to the chat being left.
        flush();
        // The new chat as the server opened it, built here so no replay races the frames
        // that follow: the opening card, then the message that moved, then its turn.
        const from = viewRef.current;
        const opened: Entry[] = [
          {
            kind: "opening",
            chat: from,
            brief: event.brief,
            pointers: event.pointers,
          },
        ];
        if (event.text) opened.push({ kind: "user", text: event.text });
        updateTranscript(event.chat, () => ({
          entries: opened,
          usage: NO_USAGE,
          window: 0,
          versions: [],
          loaded: true,
        }));
        moveTo(event.chat);
      }
    } catch (error) {
      flush();
      if ((error as Error).name === "AbortError")
        // The page went; the turn runs on. Opening the chat again reads it and follows the turn.
        updateTranscript(viewRef.current, (t) => ({ ...t, loaded: false }));
      else if (error instanceof StreamError && error.status === 409)
        push({ kind: "note", text: error.message });
      else
        push({
          kind: "error",
          text: String((error as Error).message ?? error),
        });
    } finally {
      flush();
      abortRef.current = null;
      runningRef.current = null;
      drawnRef.current = 0;
      setEntries(settle);
      setBusy(false);
    }
  };

  /** A kept chat replayed on open: the same events, folded the same way. The
   *  store is keyed by the chat's id, so the result lands even when the effect
   *  was cleaned up meanwhile (dev strict mode runs it twice); the loading set
   *  keeps the second run from reading again. A turn still running on the
   *  server is followed from its first event: it is joined before the chat is
   *  read, since the read leaves a running turn out, and once it ends the chat
   *  is read again as it was saved. */
  useEffect(() => {
    if (!id || transcriptOf(id).loaded || loading.current.has(id)) return;
    loading.current.add(id);
    void (async () => {
      const replay = async () => {
        const events = await readChat(id);
        const usage = events.reduce(
          (sum, e) => (e.kind === "usage" ? tally(sum, e) : sum),
          { input: 0, output: 0, cached: 0 },
        );
        const last = events.findLast((e) => e.kind === "usage");
        const window = last?.kind === "usage" ? last.input + last.output : 0;
        updateTranscript(id, (t) => ({
          ...t,
          entries: settle(events.reduce(fold, [])),
          usage,
          window,
          loaded: true,
        }));
      };
      try {
        const controller = new AbortController();
        // Asked first and read while it answers: a turn's stream begins with its first frame,
        // so nothing is lost, and a turn quiet for a while (a forked chat's first model call)
        // does not hold back what the chat already says.
        const following = followChat(id, controller.signal);
        await replay();
        const live = await following;
        // Another view of this chat already follows its turn: this one reads the store it fills.
        if (live && claim(id)) {
          try {
            await runTurn(() => live, controller);
          } finally {
            unclaim(id);
          }
          if (!controller.signal.aborted) await replay();
        }
      } catch (error) {
        updateTranscript(id, (t) => ({
          ...t,
          entries: [
            ...t.entries,
            { kind: "error", text: String((error as Error).message ?? error) },
          ],
          loaded: true,
        }));
      } finally {
        loading.current.delete(id);
      }
    })();
    // Once per chat, as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  /** A turn may begin on its own, with no message from this page: on the result of a call the
   *  agent did not wait for, or on a message sent while its last turn was on its final step. So
   *  the page asks for the chat's next turn, the server holds the call until one begins, and
   *  the page asks again while a run is still owed. */
  const owed =
    !busy &&
    (queued.length > 0 ||
      running.some((row) => hashOf(row.chat) === id) ||
      entries.some((e) => e.kind === "tool" && e.result !== undefined && (stillRunning(e.result) || (e.name === "fork" && forkRuns(e.result)))));
  useEffect(() => {
    // A chat still being read as it opens is already followed by that read.
    if (!owed || !id || loading.current.has(id)) return;
    const controller = new AbortController();
    let followed = false;
    void (async () => {
      while (!controller.signal.aborted) {
        const asked = Date.now();
        const live = await followChat(id, controller.signal, FOLLOW_WAIT).catch(() => undefined);
        if (live === undefined) return;
        // The server holds the call while no turn begins, so a quick no is a server that failed: not asked again at once.
        if (!live && Date.now() - asked < AGAIN) await new Promise((done) => setTimeout(done, AGAIN));
        if (live) {
          if (!claim(id)) return;
          followed = true;
          try {
            await runTurn(() => live, controller);
          } finally {
            unclaim(id);
          }
          return;
        }
      }
    })();
    // A turn being followed reads on this controller, so only the asking is ended here.
    return () => {
      if (!followed) controller.abort();
    };
    // While a run is owed, for the chat in view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owed, id]);

  const send = (message: string, files: Attachment[]) => {
    // Words typed while a call is held close it: the server answers it as not run.
    setEntries((prev) => {
      const held = prev[prev.length - 1];
      return held?.kind === "signin" && held.decided === undefined
        ? [...prev.slice(0, -1), { ...held, decided: "cancelled" }]
        : prev;
    });
    // What a stopped turn left waiting goes in ahead of this message, so it is drawn ahead of it.
    for (const text of queuedRef.current) push({ kind: "user", text });
    drawnRef.current = queuedRef.current.length;
    wait([]);
    push({
      kind: "user",
      text: message,
      attachments: files.length ? files : undefined,
    });
    const outgoing = {
      text: message,
      files: files.map((f) => f.staged_file),
      model: prefs.model,
    };
    return runTurn((signal) =>
      id ? resumeChat(id, outgoing, signal) : openChat(outgoing, signal),
    );
  };

  /** A message sent while the turn runs. The server holds it for that turn, which takes it in
   *  before its next model call; a turn already on its last step ends first, and the next one
   *  begins on the message. Its events arrive on the stream this page already reads. */
  const tell = (chat: string, message: string, files: Attachment[]) => {
    wait([...queuedRef.current, message]);
    const outgoing = {
      text: message,
      files: files.map((f) => f.staged_file),
      model: prefs.model,
    };
    void tellChat(chat, outgoing).catch((error) => {
      wait(queuedRef.current.filter((text) => text !== message));
      setDraft((typed) => typed || message);
      push({ kind: "error", text: String((error as Error).message ?? error) });
    });
  };

  /** The user's word on a call held for a credential: connected, so the
   *  server runs it again, or not, so it is answered as not run. */
  const decideSignIn = (connected: boolean) => {
    if (!id) return;
    setEntries((prev) => {
      const at = prev.findLastIndex((e) => e.kind === "signin");
      const held = prev[at];
      if (held?.kind !== "signin" || held.decided !== undefined) return prev;
      return prev.map((e, i) =>
        i === at
          ? { ...held, decided: connected ? "connected" : "cancelled" }
          : e,
      );
    });
    return runTurn((signal) =>
      resumeChat(id, { approve: connected, model: prefs.model }, signal),
    );
  };

  /** The user's say over the held calls: the agent takes one word for all of
   *  them, so the calls run only when every one was approved. */
  const decideCalls = (decisions: PermissionDecision[]) => {
    if (!id) return;
    setEntries((prev) => {
      const at = prev.findLastIndex((e) => e.kind === "permission");
      const asked = prev[at];
      if (asked?.kind !== "permission" || asked.decided !== undefined)
        return prev;
      return prev.map((e, i) =>
        i === at ? { ...asked, decided: decisions } : e,
      );
    });
    return runTurn((signal) =>
      resumeChat(
        id,
        {
          approve: decisions.every((d) => d === "approve"),
          model: prefs.model,
        },
        signal,
      ),
    );
  };

  // What this chat waits on you for, for the desktop to ask too (lib/pauses.ts): the last
  // entry while it is undecided and nothing runs, answered the chat's own way.
  // This chat's own name in the store, so it only ever clears its own pause.
  const owner = useId();
  const answers = useRef(decideCalls);
  useEffect(() => {
    answers.current = decideCalls;
  });
  useEffect(() => {
    const tail = entries[entries.length - 1];
    if (busy || tail?.kind !== "permission" || tail.decided !== undefined) return showPause(owner, null);
    showPause(owner, { chat: id, shownIn: pane ? over : id, key: `${view}:${entries.length}`, entry: tail, decide: (d) => void answers.current(d) });
  }, [entries, busy, view, owner, id, pane, over]);
  useEffect(() => () => showPause(owner, null), [owner]);

  // A new chat asked to send its draft does so once it has mounted. On the next tick, so a
  // mount that is undone at once (React's development double run) sends nothing.
  useEffect(() => {
    if (!sendFirst || id || !initialDraft.trim()) return;
    const timer = setTimeout(() => {
      setDraft("");
      void send(initialDraft.trim(), []);
    }, 0);
    return () => clearTimeout(timer);
    // Once, as the chat opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = () => {
    const text = draft.trim();
    if (!text || uploading) return;
    // While a turn runs, a message waits for it; not before the server has named the chat the
    // turn runs on, and not once the work has moved to another chat.
    const running = runningRef.current;
    if (busy && (!running || running !== id)) return;
    const files = attachments;
    setDraft("");
    setStaged({ view, files: [], error: null });
    if (busy && running) tell(running, text, files);
    else void send(text, files);
  };

  /** Files up to the server, one POST each; their paths ride the next message. */
  const pickFiles = (files: FileList | null) => {
    const target = view;
    const list = files ? [...files].slice(0, 10 - attachments.length) : [];
    if (!list.length) return;
    setUploading(true);
    setStaged((prev) =>
      prev.view === target
        ? { ...prev, error: null }
        : { view: target, files: [], error: null },
    );
    void (async () => {
      try {
        const kept = await Promise.all(list.map((file) => uploadFile(file)));
        const added = kept.map(attachmentOf);
        setStaged((prev) =>
          prev.view === viewRef.current
            ? { ...prev, files: [...prev.files, ...added].slice(0, 10) }
            : { view: viewRef.current, files: added.slice(0, 10), error: null },
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "upload failed";
        setStaged((prev) => ({
          ...prev,
          view: viewRef.current,
          error: message,
        }));
      } finally {
        setUploading(false);
      }
    })();
  };

  const removeAttachment = (index: number) =>
    setStaged((prev) => ({
      ...prev,
      view,
      files: attachments.filter((_, i) => i !== index),
    }));

  const stop = () => {
    const chat = runningRef.current;
    if (chat) void stopChat(chat).catch(() => push({ kind: "error", text: "cannot reach the agent — is it running?" }));
  };

  /** An idea picked on the new chat: a ready one sends; one that needs a
   *  detail fills the box and puts the cursor at its end. */
  const pick = (idea: Idea) => {
    if (idea.fill !== undefined) {
      setDraft(idea.fill);
      requestAnimationFrame(() => {
        const box = document.getElementById(
          "chat-message",
        ) as HTMLTextAreaElement | null;
        box?.focus();
        box?.setSelectionRange(box.value.length, box.value.length);
      });
      return;
    }
    if (busy || uploading) return;
    void send(idea.text, []);
  };

  // The stage: this chat's shelf, and whether it is out beside the talk.
  const shelf = useShelf(view);
  const viewer = useViewer();
  const staging = viewer?.session === view && !viewer.mini;
  const tail = entries[entries.length - 1];
  // One pane at most opens beside the talk, and only when asked for: the Tool of Thoughts of a chat
  // that has run a step, or a chat this one forked. Panes need lg and up, the stage's width aside:
  // below that a forked chat covers the talk once asked for, and the Tool of Thoughts is not offered.
  const ran = entries.some((e) => e.kind === "tool");
  const panel = usePanelWidth();
  const wide = useWide(`(min-width: ${staging ? 1024 + panel : 1024}px)`);
  /** Whether the pane is drawn over the whole talk. */
  const [whole, setWhole] = useState(false);
  const asking =
    !busy && tail?.kind === "permission" && tail.decided === undefined;
  // A card waits on you (a sign-in, a folder, calls to allow): the composer's edge holds saffron.
  const waiting = !busy && isPause(tail) && tail.decided === undefined;
  const name = nameOf(entries);
  const parent = running.find((row) => hashOf(row.chat) === id)?.parent ?? null;
  // A turn another view of this chat follows: drawn live from the store that view fills.
  const elsewhere = !busy && running.some((row) => hashOf(row.chat) === id);
  // A forked chat is run by the chat that forked it, through tell and stop: it takes no input.
  const driven = parent !== null;
  const { made, waiting: held } = useForks(view, entries, running, busy || elsewhere);
  const [opened, setOpened] = useOpened(held);
  const thinking = opened === THOUGHTS && !!id && ran && wide;
  const forkOpen = opened === THOUGHTS ? null : opened;
  const beside = thinking || forkOpen !== null;
  const covers = whole || !wide;
  /** Closes the pane that holds this, or opens it in place of what is there. */
  const toggle = (what: string) => {
    setWhole(false);
    setOpened(opened === what ? null : what);
  };
  // The forks that wait on you come into view once found, for a reader at the talk's end.
  const waits = held.length > 0;
  useEffect(() => {
    if (waits && stick.current) scrollRef.current?.querySelector(".gate-arrive")?.scrollIntoView({ block: "nearest" });
  }, [waits]);
  // The list in a forked chat opens its own forked chat in the same pane, the one of the chat over it.
  const above = useContext(ForksContext);
  const forks = pane ? { ...above, made } : { made, open: forkOpen, onToggle: toggle };
  // In its pane a forked chat's task is one line over the talk, not its first bubble.
  const brief = pane ? briefOf(entries) : null;
  const said = useMemo(() => (brief === null ? entries : entries.slice(1)), [brief, entries]);

  // The talk: the transcript over the composer, alone or with the pane beside it.
  const talk = (
    <PageBody
      enter={false}
      className="relative isolate flex min-h-0 min-w-0 flex-1 flex-col pt-0 pb-0"
    >
      {/* The living run: a faint white glow rising behind the talk while the agent works. */}
      <span className="run-glow -z-10" data-on={busy ? "" : undefined} data-turn={busy ? "running" : undefined} aria-hidden />
      {brief === null ? null : <Brief text={brief} />}
      <TranscriptView
        entries={said}
        busy={busy || elsewhere}
        onSignIn={decideSignIn}
        onAnswer={() => {}}
        onDecide={() => {}}
        onPermission={decideCalls}
        scrollRef={scrollRef}
        endRef={endRef}
        onScroll={onScroll}
        showJump={!atBottom}
        onJump={jump}
        empty={null}
        onOpenFile={openFile}
        sessionId={view}
        onReview={id && !busy && !pane && !thinking && wide ? () => setOpened(THOUGHTS) : undefined}
      />
      {pane ? null : driven ? (
        <p className="shrink-0 px-4 py-3 text-center text-xs text-muted-foreground">
          Run by the chat that forked it{parent ? <span className="font-mono"> {parent}</span> : null}: no input here
        </p>
      ) : asking ? (
        <div className="shrink-0 pb-5" />
      ) : (
        <div className="rise shrink-0">
          {queued.length ? (
            <ul className="mx-auto flex w-full max-w-3xl flex-col items-end gap-2 px-4 pb-3" aria-label="Messages waiting for the agent">
              {queued.map((text, i) => (
                <li key={i} className="flex max-w-[85%] flex-col items-end gap-1 md:max-w-[75%]">
                  <span className="rounded-xl bg-secondary px-4 py-2 text-prose break-words whitespace-pre-wrap text-muted-foreground">
                    {text}
                  </span>
                  <span className="label-sm">Waiting for the next step</span>
                </li>
              ))}
            </ul>
          ) : null}
          <Composer
            draft={draft}
            onDraftChange={setDraft}
            busy={busy}
            waiting={waiting}
            onSubmit={submit}
            onStop={stop}
            models={models}
            model={prefs.model}
            onModelChange={(spec) => setPref("model", spec)}
            used={transcript.window}
            usage={transcript.usage}
            attachments={attachments}
            uploading={uploading}
            uploadError={uploadError}
            onPickFiles={pickFiles}
            onRemoveAttachment={removeAttachment}
          />
        </div>
      )}
    </PageBody>
  );

  const header = pane ? null : (
    <PageHeader
      compact
      title={name || "New chat"}
      actions={
        <>
          {!embedded && !entries.length && !preview ? (
            <Button variant="ghost" size="sm" onClick={() => setPreview(true)} className="tap rise hidden text-muted-foreground lg:inline-flex">
              <Icons.Stage aria-hidden />
              Stage
            </Button>
          ) : null}
          {/* The Tool of Thoughts: this chat read back as the work it was, once it has run a step. */}
          {id && ran && wide ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => toggle(THOUGHTS)}
              aria-pressed={thinking}
              title={thinking ? "Hide the Tool of Thoughts" : "Show the Tool of Thoughts"}
              // A toggle: pressed while the pane is open (filled, in ink), so it reads as on and a
              // second click closes it. The name stays the same; aria-pressed says which.
              className={cn("tap rise", thinking ? "bg-wash text-foreground hover:bg-wash" : "text-muted-foreground")}
            >
              <Icons.Journey aria-hidden />
              Tool of Thoughts
            </Button>
          ) : null}
          {shelf.length && !staging ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => openShelved(shelf[shelf.length - 1])}
              className="tap rise text-muted-foreground"
            >
              <Icons.Stage aria-hidden />
              Stage
              <CountBadge value={shelf.length} />
            </Button>
          ) : null}
        </>
      }
    />
  );

  const widen = wide ? () => setWhole(!whole) : undefined;
  const thoughts = thinking ? (
    <Beside label="Tool of Thoughts" title="Tool of Thoughts" covers={covers} onWiden={widen} onClose={() => toggle(THOUGHTS)}>
      {/* Drawn from the chat's own entries, so it grows with the turn as each event lands;
          keyed by the chat, so what was picked in one never points into another. */}
      <RunReviewView key={id} chat={id} entries={entries} pane whole={covers} />
    </Beside>
  ) : null;
  const forkPane = (fork: string) => {
    const { name, state } = paneOf(fork, made, running);
    return (
      <Beside
        label={name}
        title={
          <>
            <Link href={`/chat/${encodeURIComponent(fork)}`} title="Open in a tab" className="truncate hover:underline">
              {name}
            </Link>
            {state ? <ForkDot state={state} /> : null}
          </>
        }
        covers={covers}
        onWiden={widen}
        onClose={() => toggle(fork)}
      >
        <PaneChat key={fork} chat={fork} over={id} />
      </Beside>
    );
  };

  return (
    <PointerProvider entries={entries} at={at}>
      {/* The leaf fills the viewport and clips — never hides — its overflow: an
          overflow-hidden box is still a scroll container, and the transcript's
          scrollIntoView would scroll it too, dragging the composer up by the
          header's height. Clip makes it unscrollable by anyone. */}
      <Page
        width="wide"
        // In a Chats window the tab names the chat, so the header is only its actions: a 48px bar
        // (8px around a 32px button) with the talk straight under it, no window-body gap.
        // The bar keeps the talk's 768px column (its own 32px sides added), so its actions stand over the
        // answer's right edge.
        className={cn(
          embedded ? "h-full [&_[data-slot=page-header]>div]:py-2 [&>*]:pt-0!" : "h-dvh",
          "sm:[&_[data-slot=page-header]>div]:max-w-[calc(var(--container-3xl)+4rem)]",
          "flex-none overflow-clip [--header-pad:12px]",
        )}
      >
        {entries.length === 0 && !pane && (!id || transcript.loaded) ? (
          <>
            {header}
            <div className="flex min-h-0 flex-1">
              <NewChatStart
                prompt={prompt}
                composer={
                  <Composer
                    hints={HINTS}
                    intro
                    draft={draft}
                    onDraftChange={setDraft}
                    busy={busy}
                    onSubmit={submit}
                    onStop={stop}
                    models={models}
                    model={prefs.model}
                    onModelChange={(spec) => setPref("model", spec)}
                    used={transcript.window}
                    usage={transcript.usage}
                    attachments={attachments}
                    uploading={uploading}
                    uploadError={uploadError}
                    onPickFiles={pickFiles}
                    onRemoveAttachment={removeAttachment}
                  />
                }
              />
              {preview ? <StagePreview onPick={pick} onClose={() => setPreview(false)} /> : null}
            </div>
          </>
        ) : (
          <div className="relative flex min-h-0 flex-1">
            {/* The talk and the one pane beside it, the edge between them dragged to share the width.
                The talk keeps its place in the group when the pane comes or goes, so the box keeps its focus. */}
            <ForksContext.Provider value={forks}>
              <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
                <ResizablePanel id="talk" minSize={beside && wide ? 420 : 0} className="flex min-h-0 flex-col" style={{ overflow: "hidden" }} inert={beside && covers}>
                  {header}
                  {talk}
                </ResizablePanel>
                {beside ? (
                  <>
                    <ResizableHandle />
                    <ResizablePanel id="beside" defaultSize="45" minSize={wide ? 360 : 0} className="flex min-h-0 flex-col">
                      {thoughts}
                      {forkOpen === null ? null : forkPane(forkOpen)}
                    </ResizablePanel>
                  </>
                ) : null}
              </ResizablePanelGroup>
            </ForksContext.Provider>
          </div>
        )}
      </Page>
    </PointerProvider>
  );
}
