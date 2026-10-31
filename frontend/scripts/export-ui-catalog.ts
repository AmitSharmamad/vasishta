// Write the UI catalog into the agent's package as catalog.json, the file
// the components tool reads back for the model — so the model is served
// exactly what the chat's registry draws. The source is the zod catalog
// (src/components/chat/render/catalog.ts). Run as `bun run catalog:export`
// whenever it changes. One entry per component: its name, position,
// description, props as JSON Schema, whether it takes children, and a sha of
// those, so a changed row is told from an unchanged one.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { catalog } from "../src/components/chat/render/catalog";

type Entry = { props: z.ZodType; slots?: string[]; description?: string };

const components = (catalog.data as { components: Record<string, Entry> }).components;
const entries = Object.entries(components).map(([name, entry], position) => {
  const props = z.toJSONSchema(entry.props, { target: "draft-7", io: "input" });
  delete (props as Record<string, unknown>).$schema;
  const description = entry.description ?? "";
  const children = Boolean(entry.slots?.includes("default"));
  const sha = createHash("sha256")
    .update(`${name}\n${description}\n${JSON.stringify(props)}\n${children}`)
    .digest("hex")
    .slice(0, 16);
  return { name, position, description, props, children, sha };
});

const path = fileURLToPath(new URL("../../vasishta/src/vasishta/presentation/catalog.json", import.meta.url));
writeFileSync(path, `${JSON.stringify(entries, null, 2)}\n`);
console.log(`wrote ${entries.length} components into ${path}`);
