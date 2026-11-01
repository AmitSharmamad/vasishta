// Where the Store's packages come from, in one place: today the packages that
// come with Vasishta, built by `make store` into apps/dist beside the frontend
// (catalog.json and the .agent files it names). A marketplace's catalog takes
// this module's place later; the Store window reads only what it exports.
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
};

/** apps/dist, where `make store` writes; the frontend runs from its own folder beside apps/. */
const DIST = join(process.cwd(), "..", "apps", "dist");

/** Every package the Store offers; none when `make store` has not been run. */
export async function catalog(): Promise<Listed[]> {
  try {
    const read = JSON.parse(await readFile(join(DIST, "catalog.json"), "utf8")) as { packages?: Listed[] };
    return read.packages ?? [];
  } catch {
    return [];
  }
}

/** A package of the catalog, kept in the sandbox as any file is (POST /files): the path the install tool takes. */
export async function kept(name: string): Promise<string> {
  const listed = (await catalog()).find((pkg) => pkg.name === name);
  if (!listed) throw new AgentError(`the Store has no package named ${name}`);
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
