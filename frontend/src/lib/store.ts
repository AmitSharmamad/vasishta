// Where the Store's packages come from, in one place: the packages that come
// with Vasishta, built by `make store` into apps/dist beside the frontend
// (catalog.json and the .agent files it names), then the test apps, listed from
// their own public catalog and downloaded one at a time, then the marketplace's,
// which the server reads and keeps (GET /marketplace). The Store window reads
// only what this module exports.
import "server-only";
import { createHash } from "node:crypto";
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
  /** True for a test app: a made-up service that brings its own backend, listed apart from the rest. */
  test?: boolean;
};

/** apps/dist, where `make store` writes; the frontend runs from its own folder beside apps/. */
const DIST = join(process.cwd(), "..", "apps", "dist");

/** The test apps' own catalog and files, in their public repository; none comes with Vasishta, each is downloaded as it is installed. */
const TEST = "https://raw.githubusercontent.com/AmitSharmamad/vasishta-apps/main/dist";

/** Seconds the test apps' catalog is kept before it is read again. */
const FRESH_S = 3600;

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

/** The test apps; none when their catalog cannot be read. */
async function tests(): Promise<Listed[]> {
  try {
    const res = await fetch(`${TEST}/catalog.json`, { next: { revalidate: FRESH_S } });
    const read = res.ok ? ((await res.json()) as { packages?: Listed[] }) : {};
    return (read.packages ?? []).map((pkg) => ({ ...pkg, test: true }));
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

/** Every package the Store offers: the ones that come with Vasishta, then the test apps, then the marketplace's, each under a name not yet listed. */
export async function catalog(): Promise<Listed[]> {
  const [own, tried, offered] = await Promise.all([bundled(), tests(), marketplace()]);
  const listed = [...own];
  for (const pkg of [...tried, ...offered]) {
    if (!listed.some((one) => one.name === pkg.name)) listed.push(pkg);
  }
  return listed;
}

/** A test app's file, downloaded and checked against the digest its catalog gives. */
async function downloaded(pkg: Listed): Promise<Buffer<ArrayBuffer>> {
  let res: Response;
  try {
    res = await fetch(`${TEST}/${pkg.file}`, { cache: "no-store" });
  } catch {
    throw new AgentError(`cannot download ${pkg.file}`);
  }
  if (!res.ok) throw new AgentError(`${pkg.file} answered HTTP ${res.status}`, res.status);
  const data = Buffer.from(await res.arrayBuffer());
  const digest = `sha256:${createHash("sha256").update(data).digest("hex")}`;
  if (digest !== pkg.sha256) throw new AgentError(`${pkg.file} is not the file the catalog lists`);
  return data;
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

/** A package's file kept in the sandbox as any file is (POST /files); its path there. */
async function stored(file: string, data: Buffer<ArrayBuffer>): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${agentBase()}/files?name=${encodeURIComponent(file)}`, {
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

/** A package of the catalog, kept in the sandbox: the path the install tool takes. */
export async function kept(name: string): Promise<string> {
  const own = (await bundled()).find((pkg) => pkg.name === name);
  if (own) return stored(own.file, await readFile(join(DIST, own.file)));
  const tried = (await tests()).find((pkg) => pkg.name === name);
  if (tried) return stored(tried.file, await downloaded(tried));
  return fetched(name);
}
