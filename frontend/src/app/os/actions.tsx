"use server";

// The desktop's calls to the server: what a window shows (app/os/windows),
// what the spotlight finds among the applications and the services' operations,
// the day the clock menu shows, the services' standing the quick settings sum
// up, the unread notifications the banner raises.
import {
  AgentError,
  listNotifications,
  listServices,
  listTimers,
  search as searchServices,
  type Hit,
  type NotificationRow,
  type ServiceRow,
  type TimerRow,
} from "@/lib/agent";
import { kept } from "@/lib/store";
import { pageAt, servicesStanding, type Shows } from "./windows";


/** A window's page, as the window asks for it (app/os/windows). */
export async function show(href: string): Promise<({ title: string } & Shows) | null> {
  return pageAt(href);
}

/** What a spotlight query finds: the applications whose name holds it, and the operations ranked as the agent's search ranks them; none when the server is away. */
export async function find(q: string): Promise<{ services: ServiceRow[]; hits: Hit[] }> {
  if (!q.trim()) return { services: [], hits: [] };
  try {
    const [listed, found] = await Promise.all([listServices(q.trim(), 0, 6), searchServices(q.trim(), [], 0, 6)]);
    return { services: listed.services, hits: found.hits };
  } catch (error) {
    if (error instanceof AgentError) return { services: [], hits: [] };
    throw error;
  }
}

/** The clock menu's day: the latest notifications and the live timers; empty when the server is away. */
export async function today(): Promise<{ notes: NotificationRow[]; timers: TimerRow[] }> {
  try {
    const [notes, timers] = await Promise.all([listNotifications("all"), listTimers("", 0, 20)]);
    return { notes: notes.slice(0, 8), timers: timers.filter((t) => t.state === "live") };
  } catch (error) {
    if (error instanceof AgentError) return { notes: [], timers: [] };
    throw error;
  }
}

/** How the installed services stand: how many are ready, and which need the user. */
export async function standing(): Promise<{ ready: number; needs: string[] }> {
  return servicesStanding();
}

/** The unread notifications, newest first, for the desktop's banner; none when the server is away. */
export async function unread(): Promise<NotificationRow[]> {
  try {
    return await listNotifications("unread");
  } catch (error) {
    if (error instanceof AgentError) return [];
    throw error;
  }
}

/** A Store package kept in the sandbox, for the install tool to take by its path (lib/store.ts). */
export async function keepPackage(name: string): Promise<{ path: string } | { message: string }> {
  try {
    return { path: await kept(name) };
  } catch (error) {
    if (error instanceof AgentError) return { message: error.message };
    throw error;
  }
}

