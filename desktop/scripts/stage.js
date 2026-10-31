// The web face, built for the packaged app without touching ../frontend: copy
// its source into .stage/frontend, wrap its next.config in one that asks for a
// standalone server, install and build there, and leave the self-contained
// server (server.js + its traced node_modules + static assets) in .stage/web
// for the packager to carry as a resource.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const FRONTEND = join(ROOT, "..", "frontend");
const STAGE = join(ROOT, ".stage");
const SRC = join(STAGE, "frontend");
const WEB = join(STAGE, "web");
const SKIP = new Set(["node_modules", ".next", "tsconfig.tsbuildinfo"]);

rmSync(STAGE, { recursive: true, force: true });
cpSync(FRONTEND, SRC, { recursive: true, filter: (p) => p === FRONTEND || !SKIP.has(basename(p)) });

renameSync(join(SRC, "next.config.ts"), join(SRC, "next.config.base.ts"));
writeFileSync(
  join(SRC, "next.config.ts"),
  `import type { NextConfig } from "next";
import base from "./next.config.base";

// Staged by desktop/scripts/stage.js: the frontend's own config, plus a
// standalone server rooted here (not at whatever lockfile sits above).
const config: NextConfig = {
  ...base,
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  turbopack: { ...base.turbopack, root: process.cwd() },
};

export default config;
`,
);

const sh = (cmd, args) => execFileSync(cmd, args, { cwd: SRC, stdio: "inherit" });
sh("bun", ["install", "--frozen-lockfile"]);
sh("bun", ["run", "build"]);

const standalone = join(SRC, ".next", "standalone");
if (!existsSync(join(standalone, "server.js"))) throw new Error(`no standalone server in ${standalone}`);
cpSync(join(SRC, ".next", "static"), join(standalone, ".next", "static"), { recursive: true });
if (existsSync(join(SRC, "public"))) cpSync(join(SRC, "public"), join(standalone, "public"), { recursive: true });
renameSync(standalone, WEB);

const { version } = JSON.parse(readFileSync(join(SRC, "package.json"), "utf8"));
console.log(`staged web face ${version} → ${WEB}`);
