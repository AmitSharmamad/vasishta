// What About Vasishta says, read on the server: this app's version, the
// agent's own (the repository's pyproject), its model (GET /settings, when the
// server answers) and the interface it runs on. Shared by the /about page and
// the route the About modal reads (app/api/about). Nothing here throws: a fact
// that can't be read is null.
import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { settings } from "@/lib/agent";
import pkg from "../../package.json";

export type AboutFacts = { version: string; agent: string | null; model: string | null; interface: string };

const short = (v: string) => v.replace(/^[\^~]/, "").split(".").slice(0, 2).join(".");

async function agentVersion(): Promise<string | null> {
  try {
    const toml = await readFile(path.join(process.cwd(), "..", "pyproject.toml"), "utf8");
    return /^version\s*=\s*"([^"]+)"/m.exec(toml)?.[1] ?? null;
  } catch {
    return null;
  }
}

export async function aboutFacts(): Promise<AboutFacts> {
  const [agent, model] = await Promise.all([
    agentVersion(),
    settings()
      .then((s) => s.model)
      .catch(() => null),
  ]);
  return {
    version: pkg.version,
    agent,
    model,
    interface: `Next.js ${short(pkg.dependencies.next)} · React ${short(pkg.dependencies.react)}`,
  };
}
