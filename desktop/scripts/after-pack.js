// Carry the staged web face, server and database (.stage/web, .stage/server, .stage/postgres) into the app's resources. Done here,
// not as extraResources, because the packager drops every node_modules from
// those — and the standalone server needs its traced node_modules to run.
import { cpSync, existsSync } from "node:fs";
import { join } from "node:path";

const WEB = join(import.meta.dirname, "..", ".stage", "web");
const SERVER = join(import.meta.dirname, "..", ".stage", "server");
const POSTGRES = join(import.meta.dirname, "..", ".stage", "postgres");

export default async function afterPack({ appOutDir, electronPlatformName, packager }) {
  if (!existsSync(join(WEB, "server.js"))) throw new Error("no staged web face — run `bun run stage` first");
  if (!existsSync(join(SERVER, "bin", "python3"))) throw new Error("no staged server — run `bun run stage` first");
  if (!existsSync(join(POSTGRES, "agent.sql"))) throw new Error("no staged database — run `bun run stage` first");
  const resources =
    electronPlatformName === "darwin"
      ? join(appOutDir, `${packager.appInfo.productFilename}.app`, "Contents", "Resources")
      : join(appOutDir, "resources");
  cpSync(WEB, join(resources, "web"), { recursive: true, verbatimSymlinks: true });
  cpSync(SERVER, join(resources, "server"), { recursive: true, verbatimSymlinks: true });
  cpSync(POSTGRES, join(resources, "postgres"), { recursive: true, verbatimSymlinks: true });
}
