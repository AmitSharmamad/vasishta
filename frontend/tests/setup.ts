// Gives every test a browser page to render into, stands in for the parts of
// Next.js that only work inside a running Next server, and empties the page after each test.
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterEach, mock } from "bun:test";
import { createElement } from "react";
import { install, reset } from "./fetch";
import { cookieJar, router, routerState } from "./next";

GlobalRegistrator.register({ url: "http://localhost:3000/" });
install();

function font() {
  return { className: "font", variable: "--font", style: { fontFamily: "font" } };
}

mock.module("next/font/google", () => ({
  Figtree: font,
  IBM_Plex_Sans: font,
  Inter: font,
  JetBrains_Mono: font,
  Noto_Sans: font,
  Ubuntu_Sans: font,
  Ubuntu_Sans_Mono: font,
}));

// Server-only modules refuse to load outside a Next server; in a test they load as they are.
mock.module("server-only", () => ({}));
// Excalidraw draws on a canvas, which the test page lacks; it shows as an empty board.
mock.module("@excalidraw/excalidraw/index.css", () => ({}));
mock.module("@excalidraw/excalidraw", () => ({
  Excalidraw: () => createElement("div", { "data-testid": "excalidraw" }),
}));

mock.module("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => routerState.pathname,
  useSearchParams: () => new URLSearchParams(routerState.search),
  useParams: () => routerState.params,
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
  notFound: () => {
    throw new Error("not found");
  },
}));

mock.module("next/headers", () => ({
  cookies: async () => ({
    has: (name: string) => cookieJar.has(name),
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name) } : undefined),
    set: (name: string, value: string) => {
      cookieJar.set(name, value);
    },
    delete: (name: string) => {
      cookieJar.delete(name);
    },
  }),
  headers: async () => new Headers(),
}));

const { cleanup } = await import("@testing-library/react");

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  localStorage.clear();
  sessionStorage.clear();
  reset();
  cookieJar.clear();
  router.pushed.length = 0;
  routerState.pathname = "/";
  routerState.search = "";
  routerState.params = {};
});
