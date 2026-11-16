// Build every package under apps/ into an installable .agent file:
//
//   bun apps/build.ts
//
// For each folder holding a manifest.json: its app (src/main.tsx and src/App.tsx,
// built on the frontend's own components) is bundled, the frontend's stylesheet
// is compiled for it, and both go inside its page, written as app/index.html:
// one file, since the server serves a package's files behind sign-in and the
// sandboxed page's own requests carry none (os/apps/package-app.tsx), while the
// window's request for the page does. Then the manifest, its service/ file and its app/
// files are zipped as dist/<name>-<version>.agent, the manifest carrying each
// file's sha256 so the installer checks every one. `next/navigation` becomes the
// page's own (navigation.ts); everything else is the frontend's code as it is.
// Last, dist/catalog.json lists every package as the Store shows it: its
// manifest's words, what each half brings, and its file, size and digest. Run as
// `make store`; a marketplace's catalog can take this file's place later.
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import type { BunPlugin } from "bun";

const HERE = import.meta.dir;
const FRONTEND = join(HERE, "..", "frontend");
const SRC = join(FRONTEND, "src");
const DIST = join(HERE, "dist");

/** The frontend's imports, resolved as the frontend resolves them: `@/` is its src, packages its node_modules.
 *  Every bare import is answered here, from the importing file's own folder: left to Bun's default,
 *  the ES-module packages imported from the frontend's files (the icons, the marks, the menus)
 *  were left out of the bundle, and the page failed as it started. */
const frontend: BunPlugin = {
  name: "frontend",
  setup(build) {
    build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: join(HERE, "navigation.ts") }));
    build.onResolve({ filter: /^@\// }, (args) => ({ path: Bun.resolveSync(`./${args.path.slice(2)}`, SRC) }));
    build.onResolve({ filter: /^(?!@\/)[^./]/ }, (args) => ({
      path: Bun.resolveSync(args.path, args.importer.startsWith(HERE) ? FRONTEND : dirname(args.importer)),
    }));
  },
};

/** The frontend's stylesheet, compiled for every class the frontend's code names. */
async function stylesheet(): Promise<string> {
  const { compile } = (await import(Bun.resolveSync("@tailwindcss/node", FRONTEND))) as typeof import("@tailwindcss/node");
  const { Scanner } = (await import(Bun.resolveSync("@tailwindcss/oxide", FRONTEND))) as typeof import("@tailwindcss/oxide");
  const input = `@import "./src/app/globals.css";`;
  const compiler = await compile(input, { base: FRONTEND, onDependency: () => {} });
  const root = compiler.root === "none" ? [] : compiler.root ? [{ ...compiler.root, negated: false }] : [{ base: FRONTEND, pattern: "**/*", negated: false }];
  const scanner = new Scanner({ sources: [...root, ...compiler.sources] });
  return compiler.build(scanner.scan());
}

/** The page: the desktop's faces, the stylesheet, the root the app renders into, the script,
 *  all inside it. A `</script` in the script's own text would end the tag early; escaped, it
 *  reads the same wherever the script holds it (a string, a template, a regex). */
function page(title: string, css: string, js: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Ubuntu+Sans:wght@400;500;600;700&family=Ubuntu+Sans+Mono:wght@400;700&display=swap">
<style>${css.replaceAll("</style", "<\\/style")}</style>
<style>:root{--font-stack:"Ubuntu Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;--font-mono:"Ubuntu Sans Mono",ui-monospace,Menlo,monospace}body{font-family:var(--font-stack)}</style>
</head>
<body class="bg-background text-foreground antialiased">
<div id="root" class="h-dvh"></div>
<script>${js.replaceAll("</script", "<\\/script")}</script>
</body>
</html>
`;
}

/** Every file under a folder, by its path from `base`. */
async function filesUnder(folder: string, base: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true, recursive: true });
  return entries.filter((e) => e.isFile()).map((e) => relative(base, join(e.parentPath, e.name)));
}

const sha = (data: Buffer) => `sha256:${createHash("sha256").update(data).digest("hex")}`;

async function built(folder: string, css: string): Promise<string> {
  const manifest = JSON.parse(await readFile(join(folder, "manifest.json"), "utf8")) as { name: string; version: string; app?: object };
  const app = join(folder, "app");
  await rm(app, { recursive: true, force: true });
  await mkdir(app, { recursive: true });
  if (manifest.app) {
    const out = await Bun.build({
      entrypoints: [join(folder, "src", "main.tsx")],
      target: "browser",
      minify: true,
      define: { "process.env.NODE_ENV": JSON.stringify("production") },
      plugins: [frontend],
    });
    if (!out.success || out.outputs.length !== 1) throw new AggregateError(out.logs, `${manifest.name}: the app did not build to one file`);
    await writeFile(join(app, "index.html"), page(manifest.name, css, await out.outputs[0].text()));
  }
  // The packed manifest names every file's digest; the source one stays as written.
  const paths = [...(await filesUnder(join(folder, "service"), folder)), ...(manifest.app ? await filesUnder(app, folder) : [])].sort();
  const files: Record<string, string> = {};
  for (const path of paths) files[path] = sha(await readFile(join(folder, path)));
  const staging = join(DIST, `.${manifest.name}`);
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true });
  await writeFile(join(staging, "manifest.json"), `${JSON.stringify({ ...manifest, files }, null, 2)}\n`);
  for (const path of paths) {
    await mkdir(join(staging, path, ".."), { recursive: true });
    await writeFile(join(staging, path), await readFile(join(folder, path)));
  }
  const target = join(DIST, `${manifest.name}-${manifest.version}.agent`);
  await rm(target, { force: true });
  const zipped = Bun.spawnSync(["zip", "-X", "-q", "-r", target, "manifest.json", ...paths], { cwd: staging });
  if (zipped.exitCode !== 0) throw new Error(`${manifest.name}: zip failed: ${zipped.stderr.toString()}`);
  await rm(staging, { recursive: true, force: true });
  return target;
}

/** One package as the Store lists it: its manifest's words, what each half brings, and its file. */
type Listed = {
  name: string;
  version: string;
  description: string;
  service: { auth: string; documents: number } | null;
  app: { opens: string[]; default_for: string[] } | null;
  file: string;
  bytes: number;
  sha256: string;
};

async function listed(folder: string, target: string): Promise<Listed> {
  const manifest = JSON.parse(await readFile(join(folder, "manifest.json"), "utf8")) as {
    name: string;
    version: string;
    description: string;
    service?: string;
    app?: { opens: string[]; default_for?: string[] };
  };
  const service = manifest.service
    ? (JSON.parse(await readFile(join(folder, manifest.service), "utf8")) as { auth: { type: string }; documents: unknown[] })
    : null;
  const data = await readFile(target);
  return {
    name: manifest.name,
    version: manifest.version,
    description: manifest.description,
    service: service ? { auth: service.auth.type, documents: service.documents.length } : null,
    app: manifest.app ? { opens: manifest.app.opens, default_for: manifest.app.default_for ?? [] } : null,
    file: relative(DIST, target),
    bytes: data.length,
    sha256: sha(data),
  };
}

// dist/ is the build's alone: made fresh, so a package removed or renamed leaves nothing behind.
await rm(DIST, { recursive: true, force: true });
await mkdir(DIST, { recursive: true });
const css = await stylesheet();
const catalog: Listed[] = [];
for (const entry of await readdir(HERE, { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name === "dist" || !(await Bun.file(join(HERE, entry.name, "manifest.json")).exists())) continue;
  const folder = join(HERE, entry.name);
  const target = await built(folder, css);
  catalog.push(await listed(folder, target));
  console.log(`${relative(HERE, target)}  ${((await Bun.file(target).size) / 1024).toFixed(0)} KB`);
}
catalog.sort((a, b) => a.name.localeCompare(b.name));
await writeFile(join(DIST, "catalog.json"), `${JSON.stringify({ packages: catalog }, null, 2)}\n`);
console.log(`dist/catalog.json  ${catalog.length} packages`);
