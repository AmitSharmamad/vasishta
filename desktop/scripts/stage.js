// The web face, built for the packaged app without touching ../frontend: copy
// its source into .stage/frontend, wrap its next.config in one that asks for a
// standalone server, install and build there, and leave the self-contained
// server (server.js + its traced node_modules + static assets) in .stage/web
// for the packager to carry as a resource. Then the agent's server: a Python of its
// own with the server and its locked packages installed in it, left in .stage/server.
// Last the database: Postgres and pgvector built from their own sources, left in
// .stage/postgres with the tables' SQL. That part is for a Mac only.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const FRONTEND = join(ROOT, "..", "frontend");
const STAGE = join(ROOT, ".stage");
const SRC = join(STAGE, "frontend");
const WEB = join(STAGE, "web");
const AGENT = join(ROOT, "..", "vasishta");
const SERVER = join(STAGE, "server");
const PYTHON = "3.13";
const POSTGRES = join(STAGE, "postgres");
// The versions development runs (vasishta/compose.yaml), each with its file's SHA-256.
const SOURCES = {
  postgres: {
    url: "https://ftp.postgresql.org/pub/source/v17.12/postgresql-17.12.tar.bz2",
    sha256: "9cf136a703d8ee2f83465c43be4e9e8e7930c82b0bfba13be7e2537be769ac55",
  },
  pgvector: {
    url: "https://github.com/pgvector/pgvector/archive/refs/tags/v0.8.6.tar.gz",
    sha256: "10bf9938906e5d643bbc4a7eea104b6f57ba4898e5b76b20e60484ea1d5a7f8f",
  },
};
// What src/server.js runs; the rest of Postgres's programs stay behind.
const PROGRAMS = ["initdb", "postgres", "psql"];
// Where the packaged app runs the agent's server (src/server.js says the same):
// next writes the address of its rewrites into the build, so it is fixed here.
const AGENT_URL = "http://127.0.0.1:8765";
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

// NEXT_PUBLIC_VASISHTA_DESKTOP leaves out Lock and Log out (frontend/src/lib/shortcuts.ts).
const sh = (cmd, args) =>
  execFileSync(cmd, args, { cwd: SRC, stdio: "inherit", env: { ...process.env, VASISHTA_AGENT_URL: AGENT_URL, NEXT_PUBLIC_VASISHTA_DESKTOP: "1" } });
sh("bun", ["install", "--frozen-lockfile"]);
// Not the frontend's own build script: that first writes apps.json into ../vasishta, which is not
// staged, and the server's copy of it is already there.
sh("bun", ["run", "next", "build"]);

const standalone = join(SRC, ".next", "standalone");
if (!existsSync(join(standalone, "server.js"))) throw new Error(`no standalone server in ${standalone}`);
cpSync(join(SRC, ".next", "static"), join(standalone, ".next", "static"), { recursive: true });
if (existsSync(join(SRC, "public"))) cpSync(join(SRC, "public"), join(standalone, "public"), { recursive: true });
renameSync(standalone, WEB);

const { version } = JSON.parse(readFileSync(join(SRC, "package.json"), "utf8"));
console.log(`staged web face ${version} → ${WEB}`);

const pythons = join(STAGE, "pythons");
const uv = (...args) => execFileSync("uv", args, { cwd: AGENT, stdio: "inherit" });
uv("python", "install", PYTHON, "--install-dir", pythons, "--no-bin");
const installed = readdirSync(pythons, { withFileTypes: true }).find((d) => d.isDirectory() && d.name.startsWith("cpython-"));
if (!installed) throw new Error(`no Python in ${pythons}`);
renameSync(join(pythons, installed.name), SERVER);

const locked = join(STAGE, "requirements.txt");
uv("export", "--quiet", "--frozen", "--no-dev", "--no-emit-project", "--output-file", locked);
// Compiled here, since the app never writes inside itself: that would break its signature.
const into = ["pip", "install", "--python", join(SERVER, "bin", "python3"), "--break-system-packages", "--compile-bytecode"];
uv(...into, "--requirements", locked);
// Built again each time: uv keeps the last build of a folder whose pyproject.toml has not changed.
uv(...into, "--no-deps", "--reinstall-package", "vasishta", AGENT);
console.log(`staged server → ${SERVER}`);

/** A source fetched, checked against its SHA-256 and unpacked; answers its folder. */
async function source(name) {
  const { url, sha256 } = SOURCES[name];
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} answered HTTP ${answer.status}`);
  const bytes = Buffer.from(await answer.arrayBuffer());
  const got = createHash("sha256").update(bytes).digest("hex");
  if (got !== sha256) throw new Error(`${url} has SHA-256 ${got}, not ${sha256}`);
  const dir = join(STAGE, "sources", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}.tar`, bytes);
  execFileSync("tar", ["-xf", `${dir}.tar`, "-C", dir, "--strip-components", "1"]);
  return dir;
}

// Only the system's own tools and libraries, so nothing of Homebrew's is linked in;
// and the oldest macOS Electron runs on.
const plain = { PATH: "/usr/bin:/bin:/usr/sbin:/sbin", MACOSX_DEPLOYMENT_TARGET: "13.0" };
const make = (cwd, cmd, ...args) => execFileSync(cmd, args, { cwd, stdio: ["ignore", "ignore", "inherit"], env: plain });
const database = await source("postgres");
make(database, "./configure", "--quiet", `--prefix=${POSTGRES}`, "--without-icu", "--without-readline");
make(database, "make", "-s", "-j4", "install");
// OPTFLAGS is emptied so it runs on every Mac of this kind, not only one like the builder's.
make(await source("pgvector"), "make", "-s", "install", "OPTFLAGS=", `PG_CONFIG=${join(POSTGRES, "bin", "pg_config")}`);

rmSync(join(POSTGRES, "include"), { recursive: true });
for (const program of readdirSync(join(POSTGRES, "bin"))) {
  const file = join(POSTGRES, "bin", program);
  // Its library is found beside it, wherever the app is.
  if (PROGRAMS.includes(program)) {
    make(POSTGRES, "install_name_tool", "-change", join(POSTGRES, "lib", "libpq.5.dylib"), "@loader_path/../lib/libpq.5.dylib", file);
  } else rmSync(file);
}
for (const schema of ["world", "agent"]) cpSync(join(AGENT, "src", "vasishta", schema, "init.sql"), join(POSTGRES, `${schema}.sql`));
console.log(`staged database → ${POSTGRES}`);
