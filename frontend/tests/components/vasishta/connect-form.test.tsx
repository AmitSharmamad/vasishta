// The connect form reads a stored scheme back, checks what is typed, and writes the scheme, then the secret.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ConnectForm, type Scheme } from "@/components/vasishta/connect-form";
import { answer, asked, json } from "../../fetch";

type Shown = {
  scheme?: Scheme | null;
  credential?: "missing" | "held" | "expired";
  others?: string[];
  onSaved?: () => void;
  expiresAt?: string | null;
};

function show(given: Shown = {}) {
  return render(
    <ConnectForm
      name="github"
      scheme={given.scheme ?? null}
      credential={given.credential ?? "missing"}
      others={given.others}
      onSaved={given.onSaved}
      expiresAt={given.expiresAt}
    />,
  );
}

function field(label: string | RegExp): HTMLInputElement {
  return screen.getByLabelText(label) as HTMLInputElement;
}

function type(label: string | RegExp, value: string) {
  fireEvent.change(field(label), { target: { value } });
}

function pick(trigger: string, option: string) {
  fireEvent.keyDown(screen.getByRole("combobox", { name: trigger }), { key: "Enter" });
  fireEvent.click(screen.getByRole("option", { name: option }));
}

function sentTo(path: string): unknown {
  const call = asked.find((one) => one.url === path);
  return call?.body ? JSON.parse(call.body) : undefined;
}

test("a service with no scheme asks for an API key, its header and the key", () => {
  show();
  expect(screen.getByRole("heading", { name: "Connect" })).toBeDefined();
  expect(screen.getByText("A secret key sent with every call, in a header or query parameter.")).toBeDefined();
  expect(field(/Header or parameter name/)).toBeDefined();
  expect(screen.getByRole("button", { name: "Connect" })).toBeDefined();
});

test("an empty form names what is required and sends nothing", () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));
  expect(screen.getAllByText("Required").length).toBe(2);
  expect(asked).toEqual([]);
});

test("an API key saves its scheme first and its secret second", async () => {
  answer("PUT /api/agent/services/github/auth", json({}));
  answer("PUT /api/agent/credentials/github", json({}));
  let saved = 0;
  show({ onSaved: () => saved++ });
  type(/Header or parameter name/, "X-Api-Key");
  type(/^API key/, "s3cret");
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));
  await waitFor(() => expect(saved).toBe(1));
  expect(asked.map((call) => call.url)).toEqual([
    "/api/agent/services/github/auth",
    "/api/agent/credentials/github",
  ]);
  expect(sentTo("/api/agent/services/github/auth")).toEqual({
    type: "key",
    place: "header",
    name: "X-Api-Key",
    prefix: null,
    allowed_hosts: [],
  });
  expect(sentTo("/api/agent/credentials/github")).toEqual({ value: "s3cret", expires_at: null });
  expect(field(/^API key/).value).toBe("");
});

test("the secret is masked until Show secret is pressed", () => {
  show();
  expect(field(/^API key/).type).toBe("password");
  fireEvent.click(screen.getByRole("button", { name: "Show secret" }));
  expect(field(/^API key/).type).toBe("text");
  fireEvent.click(screen.getByRole("button", { name: "Hide secret" }));
  expect(field(/^API key/).type).toBe("password");
});

test("a stored bearer scheme reads back as a bearer token", () => {
  show({
    scheme: { type: "key", place: "header", name: "Authorization", prefix: "Bearer" },
    credential: "held",
  });
  expect(screen.getByText("A token sent in the Authorization header as Bearer.")).toBeDefined();
  expect(screen.getByRole("heading", { name: "Credential" })).toBeDefined();
  expect(field(/^Token/).placeholder).toBe("re-enter to change");
});

test("a held credential of the same type saves the scheme alone", async () => {
  answer("PUT /api/agent/services/github/auth", json({}));
  let saved = 0;
  show({ scheme: { type: "key", place: "header", name: "X-Key", prefix: "token" }, credential: "held", onSaved: () => saved++ });
  expect(field(/Header or parameter name/).value).toBe("X-Key");
  expect(field(/Prefix/).value).toBe("token");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(saved).toBe(1));
  expect(asked.map((call) => call.url)).toEqual(["/api/agent/services/github/auth"]);
});

test("basic auth joins the username and password, and a colon in the username is refused", async () => {
  answer("PUT /api/agent/services/github/auth", json({}));
  answer("PUT /api/agent/credentials/github", json({}));
  let saved = 0;
  show({ scheme: { type: "basic" }, onSaved: () => saved++ });
  type(/^Username/, "amy:x");
  type(/^Password/, "pw");
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));
  expect(screen.getByText("Can’t contain a colon")).toBeDefined();
  type(/^Username/, "amy");
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));
  await waitFor(() => expect(saved).toBe(1));
  expect(sentTo("/api/agent/services/github/auth")).toEqual({ type: "basic", allowed_hosts: [] });
  expect(sentTo("/api/agent/credentials/github")).toEqual({ value: "amy:pw", expires_at: null });
});

test("an OAuth app needs https URLs and its client id and secret", async () => {
  answer("PUT /api/agent/services/github/auth", json({}));
  answer("PUT /api/agent/credentials/github/app", json({}));
  let saved = 0;
  show({ scheme: { type: "oauth", token_url: "", scopes: ["read", "write"] }, onSaved: () => saved++ });
  expect(field(/Scopes/).value).toBe("read write");
  type(/Token URL/, "http://vendor.example/token");
  type(/Authorize URL/, "not a url");
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));
  expect(screen.getByText("Use https (http only works on localhost)")).toBeDefined();
  expect(screen.getByText("Enter a full URL, starting with https://")).toBeDefined();
  expect(screen.getAllByText("Required").length).toBe(2);
  type(/Token URL/, "http://localhost/token");
  type(/Authorize URL/, "https://vendor.example/authorize");
  type(/Client ID/, "app-1");
  type(/Client secret/, "shh");
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));
  await waitFor(() => expect(saved).toBe(1));
  expect(sentTo("/api/agent/services/github/auth")).toEqual({
    type: "oauth",
    grant: "authorization_code",
    token_url: "http://localhost/token",
    authorize_url: "https://vendor.example/authorize",
    scopes: ["read", "write"],
    allowed_hosts: [],
  });
  expect(sentTo("/api/agent/credentials/github/app")).toEqual({ client_id: "app-1", client_secret: "shh" });
});

test("a signed scheme reads back its region and service", () => {
  show({ scheme: { type: "signed", region: "eu-west-1", service: "s3" } });
  expect(field(/Region/).value).toBe("eu-west-1");
  expect(field(/^Service/).value).toBe("s3");
  expect(field(/Access key ID/)).toBeDefined();
});

test("a public API needs nothing and saves its type", async () => {
  answer("PUT /api/agent/services/github/auth", json({}));
  let saved = 0;
  show({ scheme: { type: "public" }, onSaved: () => saved++ });
  expect(screen.getByText("No credential needed. The agent can use it as is.")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(saved).toBe(1));
  expect(sentTo("/api/agent/services/github/auth")).toEqual({ type: "public", allowed_hosts: [] });
});

test("an unknown scheme reads back as an API key", () => {
  show({ scheme: { type: "mystery" } });
  expect(field(/Header or parameter name/).value).toBe("");
});

test("choosing another type shows its own fields", () => {
  show();
  pick("Credential type", "Signed (AWS SigV4)");
  expect(screen.getByText("Each call is signed with an access key and its secret.")).toBeDefined();
  expect(field(/Region/)).toBeDefined();
});

test("an expiry in the past is refused", () => {
  show({ expiresAt: "2020-01-01T10:00:00" });
  expect(field("Expires").value).toBe("2020-01-01T10:00");
  type(/Header or parameter name/, "X-Key");
  type(/^API key/, "k");
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));
  expect(screen.getByText("Pick a date in the future")).toBeDefined();
  expect(asked).toEqual([]);
});

test("an expiry ahead travels with the secret", async () => {
  answer("PUT /api/agent/services/github/auth", json({}));
  answer("PUT /api/agent/credentials/github", json({}));
  let saved = 0;
  show({ scheme: { type: "key", place: "header", name: "Authorization", prefix: "Bearer" }, onSaved: () => saved++ });
  type(/^Token/, "t");
  type("Expires", "2999-01-01T10:00");
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));
  await waitFor(() => expect(saved).toBe(1));
  expect(sentTo("/api/agent/credentials/github")).toEqual({
    value: "t",
    expires_at: new Date("2999-01-01T10:00").toISOString(),
  });
});

test("a refused save keeps the form and does not report saved", async () => {
  answer("PUT /api/agent/services/github/auth", json({ error: "no" }, 400));
  let saved = 0;
  show({ scheme: { type: "public" }, onSaved: () => saved++ });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(asked.length).toBe(1));
  await waitFor(() => expect(screen.getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(false));
  expect(saved).toBe(0);
});

test("Disconnect asks first, then deletes the credential", async () => {
  answer("DELETE /api/agent/credentials/github", json({ removed: true }));
  show({ scheme: { type: "public" }, credential: "held" });
  fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
  expect(screen.getByText("Disconnect github?")).toBeDefined();
  const confirm = screen.getAllByRole("button", { name: "Disconnect" }).at(-1);
  if (!confirm) throw new Error("no confirm button");
  fireEvent.click(confirm);
  await waitFor(() => expect(asked.map((call) => call.method)).toEqual(["DELETE"]));
  await waitFor(() => expect(screen.queryByText("Disconnect github?")).toBeNull());
});

test("a refused disconnect still closes the question", async () => {
  answer("DELETE /api/agent/credentials/github", json({}, 500));
  show({ scheme: { type: "public" }, credential: "held" });
  fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
  const confirm = screen.getAllByRole("button", { name: "Disconnect" }).at(-1);
  if (!confirm) throw new Error("no confirm button");
  fireEvent.click(confirm);
  await waitFor(() => expect(asked.map((call) => call.method)).toEqual(["DELETE"]));
  await waitFor(() => expect(screen.queryByText("Disconnect github?")).toBeNull());
});

test("a service not yet connected can share another's credential", async () => {
  answer("PUT /api/agent/services/github/auth", json({}));
  let saved = 0;
  show({ others: ["gitlab"], onSaved: () => saved++ });
  const use = screen.getByRole("button", { name: "Use its credential" });
  expect(use.hasAttribute("disabled")).toBe(true);
  pick("Share a credential", "gitlab");
  fireEvent.click(use);
  await waitFor(() => expect(saved).toBe(1));
  expect(sentTo("/api/agent/services/github/auth")).toEqual({ service: "gitlab" });
});

test("embedded, the form has no frame and no buttons of its own", () => {
  render(
    <ConnectForm name="github" scheme={null} credential="missing" embedded formId="sign-in" />,
  );
  expect(screen.queryByRole("button", { name: "Connect" })).toBeNull();
  expect(document.getElementById("sign-in")?.tagName).toBe("FORM");
});

test("a save hands back what the stored scheme holds and the form does not show", async () => {
  answer("PUT /api/agent/services/github/auth", json({}));
  const scheme = { type: "key", place: "query", name: "key", prefix: null, allowed_hosts: ["api.example.com"] };
  show({ scheme, credential: "held" });
  type(/Header or parameter name/, "token");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(sentTo("/api/agent/services/github/auth")).toEqual({ ...scheme, name: "token" }));
});

test("another type takes nothing from the stored scheme", async () => {
  answer("PUT /api/agent/services/github/auth", json({}));
  show({ scheme: { type: "basic", allowed_hosts: ["api.example.com"] } });
  pick("Credential type", "None");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(sentTo("/api/agent/services/github/auth")).toEqual({ type: "public", allowed_hosts: [] }));
});

test("a connected OAuth service asks for its app again, as a save replaces it", () => {
  show({ scheme: { type: "oauth", token_url: "https://vendor.example/token" }, credential: "held" });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(screen.getAllByText("Required").length).toBe(2);
  expect(asked).toEqual([]);
});

test("a new expiry needs the secret again", () => {
  show({ scheme: { type: "key", place: "header", name: "X-Key" }, credential: "held" });
  type("Expires", "2999-01-01T10:00");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(screen.getByText("Enter it again to change the expiry")).toBeDefined();
  expect(asked).toEqual([]);
});
