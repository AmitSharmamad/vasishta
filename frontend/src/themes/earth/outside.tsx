"use client";

// Everything that stands outside the desktop, for every view at once: the flight shows what a view
// has and lets the rest fade (flight.ts), so nothing comes or goes on its own.
import type { ChatRow } from "@/lib/agent";
import type { SceneProps } from "../scene";
import { isOver } from "./calls";
import { servicesOf, whenOf } from "./days";
import { AgentName, Card, DeskCover, DeskPlate, Name, Parcel, SAID, Station, Used } from "./parts";
import { deskKey } from "./places";
import type { Found } from "./together";
import { USERS, waitsIn, type Known } from "./use-standing";

export const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type Going = { onDesk: (n: number) => void; onService: (name: string) => void; onChat: (id: string) => void; onWindow: (key: string) => void };

/** The workspaces: under each its plate, over it the button that goes in, below it its name. */
export function Desks({ spaces, windows, onDesk }: Pick<SceneProps, "spaces" | "windows"> & Pick<Going, "onDesk">) {
  const open = (n: number) => windows.filter((one) => one.space === n && !one.hidden).length;
  return spaces.map(({ n, doing }) => (
    <div key={n} className="contents">
      <DeskPlate n={n} />
      <DeskCover n={n} name={`Desktop ${n}`} doing={doing} onEnter={() => onDesk(n)} />
      <Name of={deskKey(n)} name={`Desktop ${n}`} note={counted(open(n), "window", "windows")} doing={doing} />
    </div>
  ));
}

/** The agent, the services round it, and each call on its way. */
export function Work({ known, running, onService }: { known: Known; running: SceneProps["running"] } & Pick<Going, "onService">) {
  const { calls, stations, journey } = known;
  const waits = waitsIn(running);
  const busy = running.filter(({ doing }) => doing === "working").length;
  const users = (name: string) => new Set(journey.cited.filter(({ service }) => service === name).map(({ chat }) => chat)).size;
  return (
    <>
      <AgentName doing={calls.at(-1)?.reason || (busy ? `Working in ${counted(busy, "chat", "chats")}` : "At rest")} />
      {stations.map((name) => {
        const call = calls.findLast((one) => one.station === name && !isOver(one, performance.now())) ?? null;
        return <Station key={name} name={name} call={call} waiting={call !== null && waits(call)} note={users(name) ? counted(users(name), "chat", "chats") : "Not used yet"} onEnter={() => onService(name)} />;
      })}
      {calls.filter(({ station }) => station !== null).map((call) => (
        <Parcel key={call.id} of={call.id} call={call} />
      ))}
    </>
  );
}

/** The chats: by day, those that used the service gone into, those at work with no window, and what was looked for. */
export function Chats({ known, running, windows, shown, onChat, onWindow }: { known: Known; shown: Found[] } & Pick<SceneProps, "running" | "windows"> & Pick<Going, "onChat" | "onWindow">) {
  const { chats, days, users, now, journey } = known;
  const alone = running.filter(({ windowed }) => !windowed);
  const atWork = new Set(alone.map(({ hash }) => hash));
  const standing = new Map([...days.flatMap((day) => day.chats), ...users.slice(0, USERS).map(({ chat }) => chat)].map((chat): [string, ChatRow] => [chat.id, chat]));
  for (const { kind, id } of shown) {
    const chat = kind === "chat" && chats.find((one) => one.id === id);
    if (chat) standing.set(id, chat);
  }
  const doing = (id: string) => running.find(({ hash }) => hash === id)?.doing ?? null;
  return (
    <>
      {[...standing.values()].filter(({ id }) => !atWork.has(id)).map((chat) => (
        <Card key={chat.id} id={chat.id} app="/chats" name={chat.name} note={whenOf(chat.at, now)} services={servicesOf(chat.id, journey.cited)} doing={doing(chat.id)} onEnter={() => onChat(chat.id)} />
      ))}
      {alone.map(({ hash, asked, doing: its }) => (
        <Card key={hash} id={hash} app="/chats" name={asked} note={SAID.working} doing={its} onEnter={() => onChat(hash)} />
      ))}
      {windows.filter(({ key }) => shown.some(({ id }) => id === key)).map(({ key, app, name, space }) => (
        <Card key={key} id={key} app={app} name={name} note={`Desktop ${space}`} onEnter={() => onWindow(key)} />
      ))}
    </>
  );
}

/** The names over the days and over the service gone into, and what each of its chats called there. */
export function Titles({ known }: { known: Known }) {
  const { days, service, users } = known;
  const newest = users.length > USERS ? `, the newest ${USERS}` : "";
  return (
    <>
      {days.map(({ name, chats }) => (
        <Name key={name} of={name} name={name} note={chats.length ? counted(chats.length, "chat", "chats") : "No chats"} start />
      ))}
      {service ? <Name key={service} of={service} name={service} note={users.length ? `${counted(users.length, "chat", "chats")}${newest}` : "No chat has used it yet"} start /> : null}
      {users.slice(0, USERS).map(({ chat, keys }) => (
        <Used key={chat.id} chat={chat.id} keys={keys} />
      ))}
    </>
  );
}
