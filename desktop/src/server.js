// Where the web face comes from. The first of three that applies:
//
//   VASISHTA_DESKTOP_URL is set  → attach to it as it is;
//   a packaged app               → run the bundled Next build on a free loopback
//                                  port, with Electron itself as the node;
//   run from the repo            → attach to the vasishta CLI's web, or to the
//                                  `next dev` already in ../frontend, if either
//                                  answers; else run `next dev` there.
//
// Whatever runs here is only the frontend; the agent server is found where the CLI
// put it (VASISHTA_API_URL, else the port in vasishta.conf, else :8765).
import { spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { app } from "electron";

const BOOT_MS = 180_000; // a cold `next dev` compiles its first page slowly
const TAIL = 40;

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

// The server this process spawned, from the moment it is spawned: a quit while
// `next dev` is still compiling must take it down too, or it outlives the app
// and holds frontend/.next/dev/lock against every later launch.
let live = null;

/** Stop whatever server this process spawned, booted or not. */
export function stopWeb() {
  if (!live || live.exitCode !== null || live.killed) return;
  try {
    if (process.platform === "win32") live.kill();
    else process.kill(-live.pid, "SIGTERM");
  } catch {
    /* already gone */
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
 *  child down with it), under the watchdog, its output teed to web.log and a
 *  short tail kept for the splash to show when it never comes up. */
function run(cmd, args, opts) {
  const logs = app.getPath("logs");
  mkdirSync(logs, { recursive: true });
  const file = join(logs, "web.log");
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
  live = child;
  const keep = (chunk) => {
    log.write(chunk);
    tail.push(...chunk.toString().split("\n").filter(Boolean));
    tail.splice(0, Math.max(0, tail.length - TAIL));
  };
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  child.on("error", (err) => keep(`${err.message}\n`));
  return { child, stop: stopWeb, tail, file };
}

async function boot(url, proc) {
  let exited = false;
  proc.child.once("exit", () => (exited = true));
  proc.child.once("error", () => (exited = true));
  const deadline = Date.now() + BOOT_MS;
  while (Date.now() < deadline) {
    if (exited) break;
    if (await answers(url)) return { url, stop: proc.stop };
    await new Promise((r) => setTimeout(r, 400));
  }
  proc.stop();
  const why = exited ? "The web server exited before it answered." : "The web server never answered.";
  throw new Error(`${why}\n\n${proc.tail.join("\n")}\n\nFull log: ${proc.file}`);
}

export async function startWeb() {
  const attach = process.env.VASISHTA_DESKTOP_URL;
  if (attach) return { url: attach.replace(/\/$/, ""), stop: () => {} };

  const env = { ...process.env, VASISHTA_API_URL: apiUrl() };

  if (app.isPackaged) {
    const dir = join(process.resourcesPath, "web");
    const port = await freePort();
    const proc = run(process.execPath, [join(dir, "server.js")], {
      cwd: dir,
      env: { ...env, ELECTRON_RUN_AS_NODE: "1", NODE_ENV: "production", PORT: String(port), HOSTNAME: "127.0.0.1" },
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
  const proc = run(process.env.BUN ?? "bun", ["run", "dev", "--port", String(port)], { cwd: frontend, env });
  return boot(`http://localhost:${port}`, proc);
}
