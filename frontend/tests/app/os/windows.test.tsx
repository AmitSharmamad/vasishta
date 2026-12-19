// The pages a desktop window can show, found by their address, and how the services stand.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { answer, json } from "../../fetch";
import { pageAt, servicesStanding } from "@/app/os/windows";

function service(name: string, auth: string | null, credential: string) {
  return { id: name, name, auth, registered: true, credential, config: { tool: "rest" } };
}

test("an address no window shows is null", async () => {
  expect(await pageAt("/nowhere/at/all")).toBeNull();
});

test("a desktop app's window gets its data, with its title", async () => {
  answer("/memories", json([{ id: "m" }]));
  expect<unknown>(await pageAt("/memories")).toEqual({ title: "Memories", app: { kind: "files", memories: [{ id: "m" }] } });
  expect(await pageAt("/terminal")).toEqual({ title: "Terminal", app: { kind: "terminal" } });
});

test("the chats window opens with the models, the prompt and the latest chats, or none when the server is away", async () => {
  expect(await pageAt("/chats")).toEqual({ title: "Chats", app: { kind: "chats", models: null, prompt: null, chats: [] } });
  answer("/settings", json({ model: "m", models: ["m", "n"], window_tokens: 100 }));
  answer("/instructions", new Response("Be calm."));
  answer("/chats", json({ chats: [{ id: "c" }] }));
  expect<unknown>(await pageAt("/chats")).toEqual({
    title: "Chats",
    app: { kind: "chats", models: { startup: "m", switchable: ["m", "n"], window: 100 }, prompt: "Be calm.", chats: [{ id: "c" }] },
  });
});

test("the sandbox and the media apps list the files, the packages among the apps", async () => {
  answer("/files", json([{ path: "/files/a" }]));
  answer("/apps", json([{ name: "raga", origin: "package", entry: "index.html" }, { name: "chats", origin: "desktop", entry: null }]));
  expect<unknown>(await pageAt("/sandbox")).toEqual({
    title: "Sandbox",
    app: { kind: "sandbox", files: [{ path: "/files/a" }], apps: [{ name: "raga", origin: "package", entry: "index.html" }] },
  });
  expect(await pageAt("/music")).toMatchObject({ app: { kind: "music", files: [{ path: "/files/a" }] } });
});

test("with the server away the media apps show no files", async () => {
  for (const at of ["videos", "gallery", "notepad"]) {
    expect(await pageAt(`/${at}`)).toMatchObject({ app: { files: [] } });
  }
});

test("a package's window is named by the package, or says none is installed", async () => {
  answer("/apps", json([{ name: "raga", origin: "package", entry: "index.html" }]));
  const item = encodeURIComponent('{"path":"/files/song.mid"}');
  expect(await pageAt(`/apps/raga?item=${item}`)).toEqual({
    title: "raga",
    app: { kind: "package", name: "raga", entry: "index.html", file: { path: "/files/song.mid", name: "song.mid", content_type: "" } },
  });
  const missing = await pageAt("/apps/chess");
  expect(missing?.title).toBe("App");
  expect("page" in missing!).toBe(true);
});

test("the installer reads the file it was opened on, or the package to remove", async () => {
  const item = encodeURIComponent('{"path":"/files/a.agent","name":"A","content_type":"application/zip"}');
  expect(await pageAt(`/installer?item=${item}`)).toMatchObject({
    app: { kind: "installer", file: { path: "/files/a.agent", name: "A", content_type: "application/zip" }, remove: null },
  });
  expect(await pageAt("/installer?remove=raga")).toMatchObject({ app: { file: null, remove: "raga" } });
  expect(await pageAt(`/browser?item=${encodeURIComponent("{broken")}`)).toMatchObject({ app: { file: null } });
  expect(await pageAt(`/browser?item=${encodeURIComponent('{"path":3}')}`)).toMatchObject({ app: { file: null } });
});

test("applications lists the services, a service's documents, and the panel's way back", async () => {
  answer("/services", json({ services: [service("gh", "key", "held")] }));
  answer("/services/gh/documents", json([{ id: "d", key: "k" }]));
  const shown = await pageAt("/applications?service=gh&open=gh&error=no");
  expect(shown).toMatchObject({ title: "Applications", app: { kind: "applications", service: "gh", documents: [{ id: "d", key: "k" }], open: "gh" } });
  expect(await pageAt("/applications")).toMatchObject({ app: { service: null, documents: [], open: null, panel: null } });
});

test("the store, the monitor and the benchmark get their own data", async () => {
  answer("/marketplace", json({ packages: [] }));
  answer("/webhooks", json([]));
  answer("/timers", json([]));
  expect(await pageAt("/store")).toMatchObject({ title: "Store", app: { kind: "store" } });
  expect(await pageAt("/monitor")).toEqual({ title: "System Monitor", app: { kind: "monitor", running: { webhooks: [], timers: [] } } });
  expect(await pageAt("/benchmark")).toMatchObject({ title: "Benchmark", app: { kind: "benchmark" } });
});

test("every app with nothing to read opens at once", async () => {
  const apps = ["text-editor", "spreadsheet", "documents", "slides", "excalidraw", "charts", "mario", "fuse", "chess", "tic-tac-toe", "sudoku", "throttle"];
  for (const at of apps) {
    expect(await pageAt(`/${at}`)).toMatchObject({ app: { kind: at } });
  }
});

test("a page of the app opens as its route renders it, with the params from the address", async () => {
  const pages = ["/about", "/journey", "/tools", "/tools/rest", "/chat/c1/review", "/webhooks", "/webhooks/w1", "/clock", "/clock/t1", "/admin/notifications", "/admin/settings", "/appearance"];
  const titles = [];
  for (const at of pages) {
    const shown = await pageAt(at);
    expect("page" in shown!).toBe(true);
    titles.push(shown!.title);
  }
  expect(titles).toEqual(["About Vasishta", "Timeline", "Tools", "Tools", "Run review", "Webhooks", "Webhook", "Clock", "Timer", "Notifications", "Settings", "Appearance"]);
});

test("the services stand as how many are ready and which need the user", async () => {
  expect(await servicesStanding()).toEqual({ ready: 0, needs: [] });
  answer("/services", json({ services: [service("gh", "key", "held"), service("slack", "key", "missing"), service("wiki", null, "missing")] }));
  expect(await servicesStanding()).toEqual({ ready: 2, needs: ["slack"] });
});
