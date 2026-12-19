// The agent's server as the pages read it: the sign-in cookie goes along, a refusal becomes an AgentError.
import { expect, test } from "bun:test";
import {
  AgentError,
  agentBase,
  authorizeUrl,
  type AuthRow,
  deleteCredential,
  documents,
  forgetMemory,
  getService,
  getServiceAuth,
  instructions,
  listApps,
  listChats,
  listCredentials,
  listFiles,
  listMemories,
  listNotifications,
  listServices,
  listTimerEvents,
  listTimers,
  listUsers,
  listWebhookEvents,
  listWebhooks,
  type Me,
  putCredential,
  putServiceAuth,
  readChat,
  readJourney,
  readNotification,
  registerApp,
  removeTimer,
  search,
  settings,
  setupRequired,
  setupState,
  signedIn,
  stopTimer,
  stopWebhook,
  uninstallService,
  whoAmI,
} from "@/lib/agent";
import { answer, asked, json } from "../fetch";
import { cookieJar } from "../next";

test("signed out sends no cookie, signed in sends it", async () => {
  expect(await signedIn()).toEqual({});
  cookieJar.set("vasishta", "abc");
  expect(await signedIn()).toEqual({ cookie: "vasishta=abc" });
});

test("the agent's address defaults to the local server", () => {
  expect(agentBase()).toBe(process.env.VASISHTA_AGENT_URL ?? "http://127.0.0.1:8000");
});

test("an AgentError keeps its status", () => {
  const error = new AgentError("no", 403);
  expect(error.message).toBe("no");
  expect(error.status).toBe(403);
});

test("a read asks the agent's path with the sign-in cookie and answers its JSON", async () => {
  cookieJar.set("vasishta", "abc");
  answer("GET /me", json({ username: "amit" }));
  expect(await whoAmI()).toEqual({ username: "amit" } as Me);
  expect(asked[0]!.url).toBe(`${agentBase()}/me`);
});

test("every list reads its own path", async () => {
  const reads: [() => Promise<unknown>, string][] = [
    [setupState, "/setup"],
    [listUsers, "/users"],
    [() => getService("git hub"), "/services/git%20hub"],
    [listCredentials, "/credentials"],
    [listWebhooks, "/webhooks"],
    [() => listWebhookEvents("w1"), "/webhooks/w1/events"],
    [() => listTimerEvents("t1"), "/timers/t1/events"],
    [() => listNotifications("all"), "/notifications/all"],
    [() => listNotifications(), "/notifications"],
    [settings, "/settings"],
    [() => documents("gh"), "/services/gh/documents"],
    [listMemories, "/memories"],
    [listApps, "/apps"],
    [listFiles, "/files"],
    [() => readChat("c1"), "/chats/c1"],
    [readJourney, "/journey"],
  ];
  for (const [read, path] of reads) {
    answer(path, json({ path }));
    expect(await read()).toEqual({ path });
  }
});

test("setup is required until the admin is made", async () => {
  answer("/setup", json({ required: true, admin: "admin" }));
  expect(await setupRequired()).toBe(true);
});

test("paged lists put only what was asked in the query", async () => {
  answer("/services", json({ services: [] }));
  answer("/timers", json([]));
  answer("/chats", json({ chats: [] }));
  answer("/search", json({ hits: [] }));
  await listServices();
  await listServices("git", 20, 5);
  await listTimers("daily", 10, 5);
  await listChats(30);
  await search("bugs", ["gh", "slack"], 10, 50);
  await search("bugs");
  const paths = asked.map((one) => new URL(one.url).pathname + new URL(one.url).search);
  expect(paths).toEqual([
    "/services?limit=50",
    "/services?q=git&offset=20&limit=5",
    "/timers?offset=10&limit=5&query=daily",
    "/chats?offset=30&limit=10",
    "/search?q=bugs&services=gh%2Cslack&offset=10&limit=10",
    "/search?q=bugs&limit=10",
  ]);
});

test("changes send their method and JSON body", async () => {
  answer("/services/gh/auth/api", json({ id: "a" }));
  answer("/services/gh", json({ removed: "gh" }));
  answer("/credentials/gh", json({ service: "gh" }));
  answer("/credentials/gh/app", json({ service: "gh" }));
  answer("/webhooks/w1/stop", json({}));
  answer("/timers/t1/stop", json({}));
  answer("/timers/t1", json({ removed: "t1" }));
  answer("/notifications/n1/read", json({}));
  answer("/memories/m1", json({ id: "m1" }));
  await putServiceAuth("gh", "api", { type: "key" });
  await uninstallService("gh");
  await putCredential("gh", "secret", "2027-01-01");
  await putCredential("gh", "secret");
  await registerApp("gh", "id", "shh");
  await stopWebhook("w1");
  await stopTimer("t1");
  await removeTimer("t1");
  await readNotification("n1");
  await forgetMemory("m1");
  expect(asked.map((one) => `${one.method} ${new URL(one.url).pathname} ${one.body ?? ""}`)).toEqual([
    'PUT /services/gh/auth/api {"type":"key"}',
    "DELETE /services/gh ",
    'PUT /credentials/gh {"value":"secret","expires_at":"2027-01-01"}',
    'PUT /credentials/gh {"value":"secret"}',
    'PUT /credentials/gh/app {"client_id":"id","client_secret":"shh"}',
    "POST /webhooks/w1/stop ",
    "POST /timers/t1/stop ",
    "DELETE /timers/t1 ",
    "POST /notifications/n1/read ",
    "DELETE /memories/m1 ",
  ]);
});

test("the instructions come back as text", async () => {
  answer("/instructions", new Response("Be calm."));
  expect(await instructions()).toBe("Be calm.");
});

test("a refusal's message, a detail, or the first field error becomes the AgentError", async () => {
  answer("/me", json({ refusal: "denied", message: "not yours" }, 403));
  await expect(whoAmI()).rejects.toMatchObject({ message: "not yours", status: 403 });
  answer("/me", json({ detail: "signed out" }, 401));
  await expect(whoAmI()).rejects.toMatchObject({ message: "signed out", status: 401 });
  answer("/me", json({ detail: [{ loc: ["body", "name"], msg: "required" }] }, 422));
  await expect(whoAmI()).rejects.toMatchObject({ message: "name: required" });
  answer("/me", json({ detail: [{ msg: "bad" }] }, 422));
  await expect(whoAmI()).rejects.toMatchObject({ message: "body: bad" });
  answer("/me", json({ other: 1 }, 500));
  await expect(whoAmI()).rejects.toMatchObject({ message: "the agent replied HTTP 500" });
  answer("/me", new Response("not json", { status: 502 }));
  await expect(whoAmI()).rejects.toMatchObject({ message: "the agent replied HTTP 502" });
});

test("an agent that cannot be reached says so", async () => {
  const unreachable = () => {
    throw new Error("down");
  };
  for (const path of ["/me", "/services/gh/auth/api", "/credentials/gh", "/oauth/gh"]) answer(path, unreachable);
  const reach = "cannot reach the agent — is it running?";
  await expect(whoAmI()).rejects.toThrow(reach);
  await expect(getServiceAuth("gh", "api")).rejects.toThrow(reach);
  await expect(deleteCredential("gh")).rejects.toThrow(reach);
  await expect(authorizeUrl("gh")).rejects.toThrow(reach);
});

test("a service's auth row is null when it has none", async () => {
  answer("/services/gh/auth/api", json({ detail: "none" }, 404));
  expect(await getServiceAuth("gh", "api")).toBeNull();
  answer("/services/gh/auth/api", json({ id: "a" }));
  expect(await getServiceAuth("gh", "api")).toEqual({ id: "a" } as AuthRow);
  answer("/services/gh/auth/api", json({ detail: "broken" }, 500));
  await expect(getServiceAuth("gh", "api")).rejects.toThrow("broken");
});

test("deleting a credential says whether one was there", async () => {
  answer("/credentials/gh", json({}, 404));
  expect(await deleteCredential("gh")).toBe(false);
  answer("/credentials/gh", json({}));
  expect(await deleteCredential("gh")).toBe(true);
  answer("/credentials/gh", json({ detail: "locked" }, 409));
  await expect(deleteCredential("gh")).rejects.toThrow("locked");
});

test("a sign-in starts at the vendor's address, or says why it could not", async () => {
  answer("/oauth/gh", new Response(null, { status: 302, headers: { location: "https://vendor/auth" } }));
  expect(await authorizeUrl("gh")).toEqual({ location: "https://vendor/auth" });
  answer("/oauth/gh", json({ message: "no app registered" }, 400));
  expect(await authorizeUrl("gh")).toEqual({ location: null, reason: "no app registered" });
});
