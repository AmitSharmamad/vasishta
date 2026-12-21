// Where an address goes on the desktop: a chat swaps the ground, a page opens in a window, a door is left to the browser.
import { expect, test } from "bun:test";
import { appOf, catchLinks, chatHref, routeOf, type Route } from "@/components/os/links";

const at = (path: string) => new URL(path, window.location.origin);

test("a chat's address opens that chat", () => {
  expect(routeOf(at("/chat/abc"))).toEqual({ kind: "chat", chat: "abc", hash: "" });
  expect(routeOf(at("/os?chat=xyz#m3"))).toEqual({ kind: "chat", chat: "xyz", hash: "#m3" });
});

test("a new chat carries its draft and whether to send it", () => {
  expect(routeOf(at("/chat/new?draft=hi&send=1"))).toEqual({ kind: "chat", chat: null, hash: "", draft: "hi", send: true });
  expect(routeOf(at("/os?draft=hello"))).toEqual({ kind: "chat", chat: null, hash: "", draft: "hello" });
});

test("the doors, the bare desktop and another origin are left to the browser", () => {
  expect(routeOf(at("/login"))).toEqual({ kind: "leave" });
  expect(routeOf(at("/setup/step"))).toEqual({ kind: "leave" });
  expect(routeOf(at("/os"))).toEqual({ kind: "leave" });
  expect(routeOf(new URL("https://example.com/chat/abc"))).toEqual({ kind: "leave" });
});

test("every other page, a run review too, opens in a window with its query", () => {
  expect(routeOf(at("/memories?q=tea"))).toEqual({ kind: "window", href: "/memories?q=tea" });
  expect(routeOf(at("/chat/abc/review"))).toEqual({ kind: "window", href: "/chat/abc/review" });
});

test("a service's old page opens its panel in Applications, where a package's sign in still sends it", () => {
  expect(routeOf(at("/services/bank"))).toEqual({ kind: "window", href: "/applications?open=bank" });
  expect(routeOf(at("/services"))).toEqual({ kind: "window", href: "/services" });
});

test("the desktop's address for a chat, a draft, or nothing", () => {
  expect(chatHref("a b", "#x")).toBe("/os?chat=a%20b#x");
  expect(chatHref(null, "", "say hi")).toBe("/os?draft=say%20hi");
  expect(chatHref(null)).toBe("/os");
});

test("an app is its address's first part, two parts under admin and apps", () => {
  expect(appOf("/memories/12?q=x")).toBe("memories");
  expect(appOf("/admin/settings/models")).toBe("admin/settings");
  expect(appOf("/apps/raga/play")).toBe("apps/raga");
  expect(appOf("/")).toBe("");
});

function linkIn(root: HTMLElement, href: string): HTMLAnchorElement {
  const link = document.createElement("a");
  link.href = href;
  link.textContent = href;
  root.append(link);
  return link;
}

test("a plain click on an app link is caught and followed in place, a Ctrl click asks for a fresh window", () => {
  const root = document.createElement("div");
  document.body.append(root);
  const seen: [Route, boolean][] = [];
  const stop = catchLinks(root, (route, fresh) => seen.push([route, fresh]));
  const link = linkIn(root, "/memories");
  link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }));
  expect(seen).toEqual([
    [{ kind: "window", href: "/memories" }, false],
    [{ kind: "window", href: "/memories" }, true],
  ]);
  stop();
  link.addEventListener("click", (event) => event.preventDefault());
  link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  expect(seen).toHaveLength(2);
  root.remove();
});

test("shift clicks, new tabs, downloads and doors pass to the browser", () => {
  const root = document.createElement("div");
  document.body.append(root);
  const seen: Route[] = [];
  const stop = catchLinks(root, (route) => seen.push(route));
  const browser = (event: Event) => event.preventDefault();
  document.addEventListener("click", browser);
  linkIn(root, "/memories").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));
  const blank = linkIn(root, "/memories");
  blank.target = "_blank";
  blank.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  const download = linkIn(root, "/files/a.txt");
  download.setAttribute("download", "");
  download.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  linkIn(root, "/login").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  root.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(seen).toEqual([]);
  document.removeEventListener("click", browser);
  stop();
  root.remove();
});
