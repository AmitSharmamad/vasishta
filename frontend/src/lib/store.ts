// Where the Store's packages come from, in one place: the packages that come
// with Vasishta, built by `make store` into apps/dist beside the frontend
// (catalog.json and the .agent files it names), then the marketplace's, which
// the server reads and keeps (GET /marketplace). The Store window reads only
// what this module exports.
import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { AgentError, agentBase, signedIn } from "@/lib/agent";

/** One package as the catalog lists it: its manifest's words, what each half brings, and its file. */
export type Listed = {
  name: string;
  version: string;
  description: string;
  service: { auth: string; documents: number } | null;
  app: { opens: string[]; default_for: string[] } | null;
  file: string;
  bytes: number;
  sha256: string;
  /** How a marketplace package stands on the server; one that comes with Vasishta has none, and is told by the packages installed. */
  standing?: "none" | "installed" | "update";
};

/** apps/dist, where `make store` writes; the frontend runs from its own folder beside apps/. */
const DIST = join(process.cwd(), "..", "apps", "dist");

/** How many marketplace packages one read asks for: all of them, since the window filters what it holds. */
const ALL = 1000;

/** The packages that come with Vasishta; none when `make store` has not been run. */
async function bundled(): Promise<Listed[]> {
  try {
    const read = JSON.parse(await readFile(join(DIST, "catalog.json"), "utf8")) as { packages?: Listed[] };
    return read.packages ?? [];
  } catch {
    return [];
  }
}

/** The marketplace's packages, each with how it stands; none when the server is away or has no marketplace set. */
async function marketplace(): Promise<Listed[]> {
  try {
    const res = await fetch(`${agentBase()}/marketplace?limit=${ALL}`, { headers: await signedIn(), cache: "no-store" });
    return res.ok ? ((await res.json()) as { packages: Listed[] }).packages : [];
  } catch {
    return [];
  }
}

/** Every package the Store offers: the ones that come with Vasishta, then the marketplace's under any other name. */
export async function catalog(): Promise<Listed[]> {
  const [own, offered] = await Promise.all([bundled(), marketplace()]);
  const names = new Set(own.map((pkg) => pkg.name));
  return [...own, ...offered.filter((pkg) => !names.has(pkg.name))];
}

/** A marketplace package kept in the sandbox by the server itself (POST /marketplace/<name>/file), checked against the catalog there. */
async function fetched(name: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${agentBase()}/marketplace/${encodeURIComponent(name)}/file`, { method: "POST", headers: await signedIn(), cache: "no-store" });
  } catch {
    throw new AgentError("cannot reach the agent — is it running?");
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new AgentError(body.message ?? `the agent replied HTTP ${res.status}`, res.status);
  }
  return ((await res.json()) as { path: string }).path;
}

/** A package of the catalog, kept in the sandbox as any file is (POST /files): the path the install tool takes. */
export async function kept(name: string): Promise<string> {
  const listed = (await bundled()).find((pkg) => pkg.name === name);
  if (!listed) return fetched(name);
  const data = await readFile(join(DIST, listed.file));
  let res: Response;
  try {
    res = await fetch(`${agentBase()}/files?name=${encodeURIComponent(listed.file)}`, {
      method: "POST",
      headers: { "content-type": "application/zip", ...(await signedIn()) },
      body: data,
      cache: "no-store",
    });
  } catch {
    throw new AgentError("cannot reach the agent — is it running?");
  }
  if (!res.ok) throw new AgentError(`the agent replied HTTP ${res.status}`, res.status);
  return ((await res.json()) as { path: string }).path;
}
