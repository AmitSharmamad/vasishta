// Write the apps' declarations into the agent's package as apps.json, the file the server
// registers into world.apps at boot — so the agent is served exactly what the desktop opens.
// Run before `dev` and `build`, and by hand as `bun run apps:export`.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { REGISTRY } from "../src/components/os/apps/registry";

const rows = REGISTRY.map(({ name, description, opens, defaultFor }) => ({
  name,
  description,
  opens,
  default_for: defaultFor,
  control: null,
}));
const path = fileURLToPath(new URL("../../vasishta/src/vasishta/world/apps/apps.json", import.meta.url));
writeFileSync(path, `${JSON.stringify(rows, null, 2)}\n`);
console.log(`wrote ${rows.length} apps into ${path}`);
