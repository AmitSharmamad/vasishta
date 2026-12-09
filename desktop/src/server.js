// Where the web face comes from. The first of three that applies:
//
//   VASISHTA_DESKTOP_URL is set  → attach to it as it is;
//   a packaged app               → run the bundled database, the agent server, then the
//                                  bundled Next build on a free loopback port, with
//                                  Electron itself as the node;
//   run from the repo            → attach to the vasishta CLI's web, or to the
//                                  `next dev` already in ../frontend, if either
//                                  answers; else run `next dev` there.
//
// Run from the repo, only the frontend runs here; the agent server is found where the CLI
// put it (VASISHTA_API_URL, else the port in vasishta.conf, else :8765).
import { execFile, spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseEnv, promisify } from "node:util";
import { app } from "electron";

const BOOT_MS = 180_000; // a cold `next dev` compiles its first page slowly
const TAIL = 40;
const STOP_MS = 30_000; // a database closing writes out what it holds first
// Where the packaged app runs the agent's server; scripts/stage.js builds the web face for it.
const AGENT_PORT = 8765;
/** Whether this app runs the agent's server itself, and so has one user of its own, signed in by main.js. */
export const LOCAL = app.isPackaged && !process.env.VASISHTA_DESKTOP_URL;

function apiUrl() {
  if (process.env.VASISHTA_API_URL) return process.env.VASISHTA_API_URL;
  const home = process.env.VASISHTA_HOME ?? join(homedir(), ".vasishta");
  let port = "8765";
  try {
    const m = readFileSync(join(home, "vasishta.conf"), "utf8").match(/^VASISHTA_API_PORT=["']?(\d+)/m);
    if (m) port = m[1];
  } catch {
    /* no conf — the default port */
  }
  return `http://127.0.0.1:${port}`;
}

/** Any HTTP answer at all counts: a redirect to /login is a live server. */
async function answers(url) {
  try {
    await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(1500) });
    return true;
  } catch {
    return false;
  }
}

function freePort() {
  return new Promise((ok, fail) => {
    const srv = createServer();
    srv.once("error", fail);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => ok(port));
    });
  });
}

// The servers this process spawned, each from the moment it is spawned: a quit while
// `next dev` is still compiling must take it down too, or it outlives the app
// and holds frontend/.next/dev/lock against every later launch.
const live = [];

/** Stop every server this process spawned, booted or not. */
export function stopWeb() {
  for (const child of live) {
    if (child.exitCode !== null || child.killed) continue;
    try {
      if (process.platform === "win32") child.kill();
      else process.kill(-child.pid, "SIGTERM");
    } catch {
      /* already gone */
    }
  }
}

/** The `next dev` already running in `frontend`, if it passes a call through
 *  to the agent. Next allows one per directory and names it in .next/dev/lock.
 *  Its page answering is not enough: one orphaned by an older launch serves
 *  pages yet hangs every proxied call, and a chat would think forever. */
async function runningDev(frontend) {
  try {
    const { appUrl } = JSON.parse(readFileSync(join(frontend, ".next", "dev", "lock"), "utf8"));
    const url = appUrl?.replace(/\/$/, "");
    if (url && (await answers(`${url}/api/agent/setup`))) return url;
  } catch {
    /* no lock, or none we can read */
  }
  return null;
}

// Run with Electron as the node, between us and the server: it holds a pipe
// from this process and, when that closes, takes its whole process group down.
// The OS closes the pipe however this process ends (⌘Q, a closed terminal, a
// crash, kill -9), so the server never outlives the app, even when no quit
// handler of ours gets to run.
const WATCHDOG = `
const { spawn } = require("node:child_process");
const [cmd, ...args] = process.argv.slice(1);
const down = () => { try { process.kill(-process.pid, "SIGTERM"); } catch {} };
process.stdin.on("end", down).on("error", down).resume();
const child = spawn(cmd, args, { stdio: ["ignore", "inherit", "inherit"] });
child.on("error", (err) => { console.error(err.message); process.exit(1); });
child.on("exit", (code) => process.exit(code ?? 1));
`;

/** Spawn the server in its own process group (so `bun run` takes its `next`
 *  child down with it), under the watchdog, its output teed to <name>.log and a
 *  short tail kept for the splash to show when it never comes up. */
function run(name, cmd, args, opts) {
  const logs = app.getPath("logs");
  mkdirSync(logs, { recursive: true });
  const file = join(logs, `${name}.log`);
  const log = createWriteStream(file, { flags: "w" });
  const tail = [];
  const posix = process.platform !== "win32";
  const child = posix
    ? spawn(process.execPath, ["-e", WATCHDOG, cmd, ...args], {
        ...opts,
        env: { ...opts.env, ELECTRON_RUN_AS_NODE: "1" },
        detached: true,
        stdio: ["pipe", "pipe", "pipe"],
      })
    : spawn(cmd, args, { ...opts, stdio: ["ignore", "pipe", "pipe"] });
  live.push(child);
  const keep = (chunk) => {
    log.write(chunk);
    tail.push(...chunk.toString().split("\n").filter(Boolean));
    tail.splice(0, Math.max(0, tail.length - TAIL));
  };
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  child.on("error", (err) => keep(`${err.message}\n`));
  return { name, child, stop: stopWeb, tail, file };
}

async function boot(url, proc, ready = answers) {
  let exited = false;
  proc.child.once("exit", () => (exited = true));
  proc.child.once("error", () => (exited = true));
  const deadline = Date.now() + BOOT_MS;
  while (Date.now() < deadline) {
    if (exited) break;
    if (await ready(url)) return { url, stop: proc.stop };
    await new Promise((r) => setTimeout(r, 400));
  }
  proc.stop();
  const why = exited ? `The ${proc.name} server exited before it answered.` : `The ${proc.name} server never answered.`;
  throw new Error(`${why}\n\n${proc.tail.join("\n")}\n\nFull log: ${proc.file}`);
}

const exec = promisify(execFile);

/** Wait for the database an earlier launch is still closing. After a power cut its
 *  lock files stay and may name a process of someone else's by now, which Postgres
 *  would take for itself still running, so those are removed. */
async function closed(data) {
  const lock = join(data, "postmaster.pid");
  const deadline = Date.now() + STOP_MS;
  while (existsSync(lock)) {
    const pid = readFileSync(lock, "utf8").split("\n")[0];
    const { stdout } = await exec("/bin/ps", ["-o", "comm=", "-p", pid]).catch(() => ({ stdout: "" }));
    if (!stdout.trim().endsWith("postgres")) {
      rmSync(lock, { force: true });
      rmSync(join(data, ".s.PGSQL.5432.lock"), { force: true });
    } else if (Date.now() > deadline) {
      throw new Error(`The database in ${data} is still open in process ${pid}. Quit it, then reopen Vasishta.`);
    } else await new Promise((r) => setTimeout(r, 200));
  }
}

/** The bundled database, its tables made on the first launch. It opens no port: it is
 *  reached through a socket in its own data folder, which only this Mac's user can enter. */
async function startPostgres() {
  const dir = join(process.resourcesPath, "postgres");
  const data = join(app.getPath("userData"), "postgres");
  // Nothing of the user's own Postgres settings, and a locale, without which Postgres won't start on a Mac.
  const env = { PATH: "/usr/bin:/bin", LC_ALL: "C" };
  if (!existsSync(data)) {
    // Made under another name first: a launch cut short leaves nothing that looks finished.
    const making = `${data}-making`;
    rmSync(making, { recursive: true, force: true });
    const args = ["--pgdata", making, "--username", "vasishta", "--auth", "trust", "--encoding", "UTF8"];
    // Postgres's own sorting, which no macOS update changes under an index.
    args.push("--locale", "C", "--locale-provider", "builtin", "--builtin-locale", "C.UTF-8");
    await exec(join(dir, "bin", "initdb"), args, { env });
    renameSync(making, data);
  }
  await closed(data);
  const args = ["-D", data, "-k", data, "-c", "listen_addresses=", "-c", "unix_socket_permissions=0700"];
  const proc = run("postgres", join(dir, "bin", "postgres"), args, { env });
  const url = `postgresql://vasishta@${encodeURIComponent(data)}:5432/postgres`;
  const psql = (...args) => exec(join(dir, "bin", "psql"), ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", ...args, url], { env });
  const postgres = await boot(url, proc, () => psql("-c", "SELECT 1").then(() => true, () => false));
  const { stdout } = await psql("-c", "SELECT to_regnamespace('agent') IS NOT NULL");
  // All the tables or none, so a launch cut short here makes them again.
  if (stdout.trim() !== "t") await psql("-1", "-f", join(dir, "world.sql"), "-f", join(dir, "agent.sql"));
  return postgres;
}

/** The bundled agent server, its settings and its files in the app's own data folder. */
async function startAgent() {
  const url = `http://127.0.0.1:${AGENT_PORT}`;
  if (await answers(url)) throw new Error(`Something else already answers on ${url}. Quit it, then reopen Vasishta.`);
  const home = app.getPath("userData");
  const settings = join(home, ".env");
  if (!existsSync(settings)) throw new Error(`No settings at ${settings}.\n\nvasishta/.env.example lists them.`);
  // A blank line is a setting left unset, as config.py reads it.
  const given = Object.entries(parseEnv(readFileSync(settings, "utf8"))).filter(([, value]) => value);
  const named = given.some(([name]) => name === "VASISHTA_DSN") || process.env.VASISHTA_DSN;
  // A database the settings name is used as it is, and the app's own stays closed.
  const own = named ? {} : { VASISHTA_DSN: (await startPostgres()).url };
  const python = join(process.resourcesPath, "server", "bin", "python3");
  const args = ["-m", "uvicorn", "vasishta.agent.http.server:app", "--factory", "--host", "127.0.0.1", "--port", String(AGENT_PORT)];
  // Its wait for open connections is capped, so an app reopened at once never has two servers' timers running.
  args.push("--timeout-graceful-shutdown", "1");
  const proc = run("agent", python, args, {
    cwd: home,
    env: {
      // The app's own user, unless the settings name one.
      VASISHTA_ADMIN_EMAIL: "user@localhost",
      ...Object.fromEntries(given),
      ...process.env,
      ...own,
      // An app opened from the Finder has only the system's folders; docker is in neither.
      PATH: `${process.env.PATH}:/usr/local/bin:/opt/homebrew/bin`,
      // Its packages are compiled already, and a file written into the app breaks its signature.
      PYTHONDONTWRITEBYTECODE: "1",
    },
  });
  return boot(url, proc);
}

export async function startWeb() {
  const attach = process.env.VASISHTA_DESKTOP_URL;
  if (attach) return { url: attach.replace(/\/$/, ""), stop: () => {} };

  const env = { ...process.env, VASISHTA_API_URL: apiUrl() };

  if (LOCAL) {
    const agent = await startAgent();
    const dir = join(process.resourcesPath, "web");
    const port = await freePort();
    const proc = run("web", process.execPath, [join(dir, "server.js")], {
      cwd: dir,
      env: { ...env, VASISHTA_AGENT_URL: agent.url, ELECTRON_RUN_AS_NODE: "1", NODE_ENV: "production", PORT: String(port), HOSTNAME: "127.0.0.1" },
    });
    return boot(`http://127.0.0.1:${port}`, proc);
  }

  // From the repo. localhost, never 127.0.0.1: `next dev` refuses its chunks
  // to any host but its own, and the page would never hydrate.
  const cli = `http://localhost:${process.env.VASISHTA_WEB_PORT ?? 3000}`;
  if (await answers(cli)) return { url: cli, stop: () => {} };
  const frontend = resolve(app.getAppPath(), "..", "frontend");
  if (!existsSync(join(frontend, "node_modules"))) {
    throw new Error(`No frontend dependencies in ${frontend}.\n\nRun \`vasishta install\` (or \`bun install\` there) first.`);
  }
  // Someone else's `next dev` there (a terminal's, an earlier launch's): use it,
  // and leave it running on quit, since it isn't ours.
  const running = await runningDev(frontend);
  if (running) return { url: running, stop: () => {} };
  const port = await freePort();
  const proc = run("web", process.env.BUN ?? "bun", ["run", "dev", "--port", String(port)], { cwd: frontend, env });
  return boot(`http://localhost:${port}`, proc);
}
