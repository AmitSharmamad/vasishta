"use client";

// The connect form over the agent's server — the same shape as before: a
// credential type, its own fields, then the secret. The type is the service's
// api scheme (PUT /api/agent/services/<name>/auth, one scheme keyed by type);
// the secret rides PUT /api/agent/credentials/<name> and, for OAuth, the
// vendor's app rides PUT …/app, with the browser sign-in following in the
// AuthenticatePanel. One save writes the scheme first and the secret second.
// Secrets are masked with a show/hide toggle and ride the PUT body only — the
// server echoes them to nothing, so on re-open the secret is re-entered. A
// save or disconnect re-reads the server leaf (router.refresh), which
// re-derives the gate; `onSaved` tells a host such as the chat's sign-in card.
// Disconnect confirms through an AlertDialog; every outcome toasts.
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Icons } from "@/lib/icons";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { PageSection } from "@/components/app/page";
import { Panel } from "@/components/app/panel";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Field = {
  name: string;
  label: string;
  type: "text" | "url";
  required?: boolean;
  placeholder?: string;
  help?: string;
};

/** The secret a type asks for: one field, or two that the server keeps as one.
 *  TODO(backend): basic and signed secrets are stored as `first:second` and
 *  split on the colon at call time (world/security/api/basic.py, signed.py);
 *  the credential should carry the two parts and the form stop joining them. */
type Secret = { label: string; help?: string; second?: { label: string; help?: string } };

/** One credential type: the scheme it writes, its own fields, the secret it
 *  then asks for (none for a public API, the app for OAuth). */
type Kind = {
  value: string;
  title: string;
  blurb: string;
  fields: Field[];
  secret: Secret | null;
};

const KINDS: Kind[] = [
  {
    value: "api_key",
    title: "API key",
    blurb: "A secret key sent with every call, in a header or query parameter.",
    fields: [
      { name: "name", label: "Header or parameter name", type: "text", required: true, placeholder: "X-Api-Key" },
      { name: "prefix", label: "Prefix", type: "text", placeholder: "token", help: "Text before the key, if the service needs it (Bearer, token)." },
    ],
    secret: { label: "API key", help: "Stored encrypted. You won’t see it again." },
  },
  {
    value: "bearer",
    title: "Bearer token",
    blurb: "A token sent in the Authorization header as Bearer.",
    fields: [],
    secret: { label: "Token", help: "Stored encrypted; never shown again." },
  },
  {
    value: "basic",
    title: "HTTP Basic",
    blurb: "A username and password, sent as HTTP Basic auth.",
    fields: [],
    secret: {
      label: "Username",
      second: { label: "Password", help: "Stored encrypted; never shown again." },
    },
  },
  {
    value: "oauth",
    title: "OAuth 2.0",
    blurb: "An app you register with the vendor. Add an authorize URL to sign in through the browser.",
    fields: [
      { name: "token_url", label: "Token URL", type: "url", required: true, placeholder: "https://vendor.example/oauth/token", help: "The vendor’s token endpoint. Must use https." },
      { name: "authorize_url", label: "Authorize URL", type: "url", placeholder: "https://vendor.example/oauth/authorize", help: "Add it to sign in through the browser." },
      { name: "scopes", label: "Scopes", type: "text", placeholder: "read write", help: "Separate with spaces, if the vendor needs them." },
    ],
    secret: null,
  },
  {
    value: "signed",
    title: "Signed (AWS SigV4)",
    blurb: "Each call is signed with an access key and its secret.",
    fields: [
      { name: "region", label: "Region", type: "text", required: true, placeholder: "us-east-1" },
      { name: "service", label: "Service", type: "text", required: true, placeholder: "s3" },
    ],
    secret: {
      label: "Access key ID",
      second: { label: "Secret access key", help: "Stored encrypted; never shown again." },
    },
  },
  {
    value: "public",
    title: "None",
    blurb: "No credential needed. The agent can use it as is.",
    fields: [],
    secret: null,
  },
];
const KIND_BY_VALUE = Object.fromEntries(KINDS.map((k) => [k.value, k]));

export type Scheme = { type: string; [key: string]: unknown };

function text(scheme: Scheme, key: string): string {
  const value = scheme[key];
  return typeof value === "string" ? value : "";
}

/** The credential type and its field values a stored scheme reads back as. */
function fromScheme(scheme: Scheme | null): { kind: string; values: Record<string, string> } {
  if (!scheme) return { kind: "api_key", values: {} };
  if (scheme.type === "key") {
    if (scheme.place === "header" && text(scheme, "name") === "Authorization" && text(scheme, "prefix") === "Bearer") {
      return { kind: "bearer", values: {} };
    }
    return { kind: "api_key", values: { name: text(scheme, "name"), prefix: text(scheme, "prefix") } };
  }
  if (scheme.type === "oauth") {
    const scopes = Array.isArray(scheme.scopes) ? scheme.scopes.map(String).join(" ") : "";
    return {
      kind: "oauth",
      values: { token_url: text(scheme, "token_url"), authorize_url: text(scheme, "authorize_url"), scopes },
    };
  }
  if (scheme.type === "signed") {
    return { kind: "signed", values: { region: text(scheme, "region"), service: text(scheme, "service") } };
  }
  if (scheme.type in KIND_BY_VALUE) return { kind: scheme.type, values: {} };
  return { kind: "api_key", values: {} };
}

/** The scheme a credential type and its field values write. */
function toScheme(kind: string, values: Record<string, string>): Record<string, unknown> {
  const v = (key: string) => (values[key] ?? "").trim();
  switch (kind) {
    case "api_key":
      return { type: "key", place: "header", name: v("name"), prefix: v("prefix") || null, allowed_hosts: [] };
    case "bearer":
      return { type: "key", place: "header", name: "Authorization", prefix: "Bearer", allowed_hosts: [] };
    case "basic":
      return { type: "basic", allowed_hosts: [] };
    case "oauth":
      return {
        type: "oauth",
        grant: v("authorize_url") ? "authorization_code" : "client_credentials",
        token_url: v("token_url"),
        authorize_url: v("authorize_url") || null,
        scopes: v("scopes").split(" ").filter(Boolean),
        allowed_hosts: [],
      };
    case "signed":
      return { type: "signed", algorithm: "aws_sigv4", region: v("region"), service: v("service"), allowed_hosts: [] };
    default:
      return { type: "public", allowed_hosts: [] };
  }
}

/** The parts of a stored scheme this form has no field for, by credential type. */
const UNSHOWN: Record<string, string[]> = {
  api_key: ["allowed_hosts", "allowed_headers", "place"],
  oauth: ["allowed_hosts", "allowed_headers", "audience", "header", "prefix"],
};

/** Those parts as they are stored, for a save to hand back: the server replaces the whole scheme. */
function unshown(kind: string, scheme: Scheme): Record<string, unknown> {
  const names = UNSHOWN[kind] ?? ["allowed_hosts", "allowed_headers"];
  return Object.fromEntries(names.filter((name) => name in scheme).map((name) => [name, scheme[name]]));
}

/** https required, or http on loopback — the server's own rule. */
function urlError(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "Enter a full URL, starting with https://";
  }
  if (url.protocol === "https:") return null;
  if (url.protocol === "http:" && ["localhost", "127.0.0.1", "::1"].includes(url.hostname)) return null;
  return "Use https (http only works on localhost)";
}

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function Required() {
  return (
    <span aria-hidden className="-ml-1 text-muted-foreground">
      *
    </span>
  );
}

function Helper({ error, help }: { error?: string; help?: string }) {
  if (error) return <p className="text-ui text-danger">{error}</p>;
  if (help) return <p className="text-ui text-muted-foreground">{help}</p>;
  return null;
}

/** A masked field with its show/hide toggle. */
function SecretInput({
  id,
  value,
  onChange,
  placeholder,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  invalid?: boolean;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={shown ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="new-password"
        spellCheck={false}
        aria-invalid={invalid ? true : undefined}
        placeholder={placeholder}
        className={cn("font-mono text-xs", "pr-10")}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? "Hide secret" : "Show secret"}
        className="absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground"
      >
        {shown ? <Icons.Hide /> : <Icons.Show />}
      </Button>
    </div>
  );
}

async function send(path: string, init: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(path, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
  return body;
}

function put(path: string, body: unknown): Promise<Record<string, unknown>> {
  return send(path, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

export function ConnectForm({
  name,
  scheme,
  credential,
  expiresAt = null,
  embedded = false,
  formId,
  others = [],
  onBusy,
  onSaved,
}: {
  name: string;
  /** The service's api scheme as stored, or null when it has none yet. */
  scheme: Scheme | null;
  credential: "missing" | "held" | "expired";
  /** When the stored credential expires, as an ISO instant. */
  expiresAt?: string | null;
  /** Inside another surface (the chat's sign-in card): the form alone, no section frame,
   *  two columns when there is room, and no action row — the surface's footer submits it
   *  through `formId`. */
  embedded?: boolean;
  formId?: string;
  /** While a save or a remove is in flight — what the surface's own submit button reads. */
  onBusy?: (busy: boolean) => void;
  /** Connected services this one may be proven as — the same vendor's app and
   *  token; empty where no other is connected, or on a surface with no list. */
  others?: string[];
  /** After a save landed on the server, beside the leaf's re-read. */
  onSaved?: () => void;
}) {
  const router = useRouter();
  const baseId = useId();
  const [sameAs, setSameAs] = useState("");
  const stored = fromScheme(scheme);
  const connected = credential !== "missing";

  const [kind, setKind] = useState(stored.kind);
  const [values, setValues] = useState<Record<string, string>>(stored.values);
  const [secret, setSecret] = useState("");
  const [second, setSecond] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const storedExpiry = expiresAt ? toLocalInput(expiresAt) : "";
  const [expiry, setExpiry] = useState(storedExpiry);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [confirm, setConfirm] = useState(false);

  const spec = KIND_BY_VALUE[kind]!;
  const sameKind = kind === stored.kind;
  const set = (key: string, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: "" } : e));
  };
  const clear = (key: string) => setErrors((e) => (e[key] ? { ...e, [key]: "" } : e));

  const validate = (): Record<string, string> => {
    const found: Record<string, string> = {};
    for (const f of spec.fields) {
      const value = (values[f.name] ?? "").trim();
      if (f.required && !value) found[f.name] = "Required";
      else if (f.type === "url" && value) {
        const e = urlError(value);
        if (e) found[f.name] = e;
      }
    }
    if (spec.secret) {
      // A new type needs its secret now; the same type keeps the stored one.
      const keeping = sameKind && connected && !secret && !second;
      if (!keeping) {
        if (!secret) found.secret = "Required";
        if (spec.secret.second && !second) found.second = "Required";
        if (spec.secret.second && secret.includes(":")) found.secret = "Can’t contain a colon";
      } else if (expiry !== storedExpiry) found.secret = "Enter it again to change the expiry";
    }
    // Asked for on every save: the server replaces the whole scheme, the app with it.
    if (kind === "oauth") {
      if (!clientId.trim()) found.client_id = "Required";
      if (!clientSecret) found.client_secret = "Required";
    }
    if (expiry) {
      const when = new Date(expiry).getTime();
      if (Number.isNaN(when)) found.__expiry = "Enter a valid date";
      else if (when <= Date.now()) found.__expiry = "Pick a date in the future";
    }
    return found;
  };

  const save = async () => {
    if (busy) return;
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy("save");
    onBusy?.(true);
    const base = `/api/agent/credentials/${encodeURIComponent(name)}`;
    try {
      await put(`/api/agent/services/${encodeURIComponent(name)}/auth`, { ...toScheme(kind, values), ...(sameKind && scheme ? unshown(kind, scheme) : {}) });
      if (kind === "oauth" && clientId.trim() && clientSecret) {
        await put(`${base}/app`, { client_id: clientId.trim(), client_secret: clientSecret });
      } else if (spec.secret && secret) {
        // Two parts travel as one `first:second` for now — see the TODO on Secret.
        const value = spec.secret.second ? `${secret}:${second}` : secret;
        await put(base, { value, expires_at: expiry ? new Date(expiry).toISOString() : null });
      }
      const signsIn = kind === "oauth" && Boolean((values.authorize_url ?? "").trim());
      const what = kind === "oauth" ? (signsIn ? "app saved, now sign in" : "app saved") : spec.secret && secret ? "credential saved" : "credential type saved";
      toast.success(`${name}: ${what}`, { description: spec.title });
      setSecret(""); // secrets are re-entered next time
      setSecond("");
      setClientSecret("");
      router.refresh();
      onSaved?.();
    } catch (e) {
      const message = e instanceof Error ? e.message : "could not store the credential";
      toast.error(`Couldn’t connect ${name}`, { description: message });
    } finally {
      setBusy(null);
      onBusy?.(false);
    }
  };

  const remove = async () => {
    if (busy) return;
    setBusy("delete");
    onBusy?.(true);
    try {
      const body = await send(`/api/agent/credentials/${encodeURIComponent(name)}`, { method: "DELETE" });
      setSecret("");
      setSecond("");
      setExpiry("");
      toast.success(body?.removed ? `${name} disconnected` : "There was nothing to disconnect", { description: name });
      router.refresh();
    } catch (e) {
      const message = e instanceof Error ? e.message : "could not remove the credential";
      toast.error(`Couldn’t disconnect ${name}`, { description: message });
    } finally {
      setBusy(null);
      onBusy?.(false);
      setConfirm(false);
    }
  };

  /** Proven as another service: one row on the server, one credential for both. */
  const share = async () => {
    if (busy || !sameAs) return;
    setBusy("save");
    onBusy?.(true);
    try {
      await put(`/api/agent/services/${encodeURIComponent(name)}/auth`, { service: sameAs });
      toast.success(`${name} now uses ${sameAs}’s credential`, { description: "Updating either one updates both." });
      router.refresh();
      onSaved?.();
    } catch (e) {
      const message = e instanceof Error ? e.message : "could not share the credential";
      toast.error(`Couldn’t connect ${name}`, { description: message });
    } finally {
      setBusy(null);
      onBusy?.(false);
    }
  };

  const kindTriggerId = `${baseId}-kind`;
  const sameAsId = `${baseId}-same-as`;

  const form = (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          noValidate
          id={formId}
          className={cn("grid gap-5", embedded ? "gap-4 md:grid-cols-2" : "max-w-xl")}
        >
          {/* Proven as another service — the same vendor's app and token, entered once. */}
          {others.length && !connected ? (
            <div className="grid gap-2 md:col-span-2">
              <Label htmlFor={sameAsId}>Share a credential</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Select value={sameAs} onValueChange={setSameAs}>
                  <SelectTrigger id={sameAsId} className="w-fit min-w-48">
                    <SelectValue placeholder="Another connected service" />
                  </SelectTrigger>
                  <SelectContent>
                    {others.map((other) => (
                      <SelectItem key={other} value={other}>
                        {other}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button type="button" size="sm" variant="secondary" disabled={!sameAs || busy !== null} onClick={() => void share()}>
                  Use its credential
                </Button>
              </div>
              <p className="text-ui text-muted-foreground">
                For services from the same vendor. Both use one app and one credential: sign in or update once, and both have it.
              </p>
            </div>
          ) : null}

          {/* Type — a dropdown; the chosen type's blurb is its helper. */}
          <div className="grid gap-2 md:col-span-2">
            <Label htmlFor={kindTriggerId}>Credential type</Label>
            <Select
              value={kind}
              onValueChange={(v) => {
                setKind(v);
                setErrors({});
              }}
            >
              <SelectTrigger id={kindTriggerId} className="w-fit min-w-48">
                <SelectValue placeholder="Select a type" />
              </SelectTrigger>
              <SelectContent>
                {KINDS.map((k) => (
                  <SelectItem key={k.value} value={k.value}>
                    {k.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-ui text-muted-foreground">{spec.blurb}</p>
          </div>

          {/* The scheme's own fields. */}
          {spec.fields.map((f) => {
            const id = `${baseId}-${f.name}`;
            const error = errors[f.name];
            return (
              <div key={f.name} className={cn("grid gap-2", f.type === "url" ? "" : "md:col-span-2")}>
                <Label htmlFor={id}>
                  {f.label}
                  {f.required ? <Required /> : null}
                </Label>
                <Input
                  id={id}
                  name={f.name}
                  type="text"
                  inputMode={f.type === "url" ? "url" : undefined}
                  value={values[f.name] ?? ""}
                  onChange={(e) => set(f.name, e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  required={f.required}
                  aria-invalid={error ? true : undefined}
                  placeholder={f.placeholder}
                  className="font-mono text-xs"
                />
                <Helper error={error} help={f.help} />
              </div>
            );
          })}

          {/* The secret the type asks for: one part, or a name and its secret. */}
          {spec.secret ? (
            <div className="grid gap-2">
              <Label htmlFor={`${baseId}-secret`}>
                {spec.secret.label}
                {sameKind && connected ? null : <Required />}
              </Label>
              {spec.secret.second ? (
                <Input
                  id={`${baseId}-secret`}
                  value={secret}
                  onChange={(e) => {
                    setSecret(e.target.value);
                    clear("secret");
                  }}
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={errors.secret ? true : undefined}
                  placeholder={sameKind && connected ? "re-enter to change" : undefined}
                  className="font-mono text-xs"
                />
              ) : (
                <SecretInput
                  id={`${baseId}-secret`}
                  value={secret}
                  onChange={(v) => {
                    setSecret(v);
                    clear("secret");
                  }}
                  placeholder={sameKind && connected ? "re-enter to change" : undefined}
                  invalid={Boolean(errors.secret)}
                />
              )}
              <Helper error={errors.secret} help={spec.secret.help} />
            </div>
          ) : null}
          {spec.secret?.second ? (
            <div className="grid gap-2">
              <Label htmlFor={`${baseId}-second`}>
                {spec.secret.second.label}
                {sameKind && connected ? null : <Required />}
              </Label>
              <SecretInput
                id={`${baseId}-second`}
                value={second}
                onChange={(v) => {
                  setSecond(v);
                  clear("second");
                }}
                placeholder={sameKind && connected ? "re-enter to change" : undefined}
                invalid={Boolean(errors.second)}
              />
              <Helper error={errors.second} help={spec.secret.second.help} />
            </div>
          ) : null}

          {/* The vendor's app, for OAuth: its id and its secret. */}
          {kind === "oauth" ? (
            <>
              <div className="grid gap-2">
                <Label htmlFor={`${baseId}-client-id`}>
                  Client ID
                  <Required />
                </Label>
                <Input
                  id={`${baseId}-client-id`}
                  value={clientId}
                  onChange={(e) => {
                    setClientId(e.target.value);
                    clear("client_id");
                  }}
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={errors.client_id ? true : undefined}
                  className="font-mono text-xs"
                />
                <Helper error={errors.client_id} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`${baseId}-client-secret`}>
                  Client secret
                  <Required />
                </Label>
                <SecretInput
                  id={`${baseId}-client-secret`}
                  value={clientSecret}
                  onChange={(v) => {
                    setClientSecret(v);
                    clear("client_secret");
                  }}
                  invalid={Boolean(errors.client_secret)}
                />
                <Helper error={errors.client_secret} help="Stored encrypted; never shown again." />
              </div>
            </>
          ) : null}

          {/* Expiry, for the types whose secret the user holds. */}
          {spec.secret ? (
            <div className="grid gap-2 md:col-span-2">
              <Label htmlFor={`${baseId}-expiry`}>Expires</Label>
              <Input
                id={`${baseId}-expiry`}
                type="datetime-local"
                value={expiry}
                onChange={(e) => {
                  setExpiry(e.target.value);
                  clear("__expiry");
                }}
                aria-invalid={errors.__expiry ? true : undefined}
                className="font-mono text-xs"
              />
              <Helper error={errors.__expiry} help="When the credential stops working. Leave blank if it never expires." />
            </div>
          ) : null}

          {embedded ? null : (
          <div className="flex items-center justify-end gap-2 pt-1">
            {connected ? (
              <AlertDialog open={confirm} onOpenChange={setConfirm}>
                <AlertDialogTrigger asChild>
                  <Button type="button" variant="ghost" size="sm" className="mr-auto text-muted-foreground" disabled={busy !== null}>
                    Disconnect
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Disconnect {name}?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This removes its credential. The service stays installed, and the agent will ask
                      you to connect it again next time.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={busy === "delete"}>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      variant="destructive"
                      disabled={busy === "delete"}
                      onClick={(e) => {
                        e.preventDefault();
                        void remove();
                      }}
                    >
                      {busy === "delete" ? "Disconnecting…" : "Disconnect"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : null}
            <Button type="submit" size="sm" disabled={busy !== null}>
              {busy === "save" ? "Saving…" : connected || kind === "public" ? "Save" : "Connect"}
            </Button>
          </div>
          )}
        </form>
  );
  if (embedded) return form;
  return (
    <PageSection
      title={connected ? "Credential" : "Connect"}
      description={connected ? "Secrets stay hidden. Re-enter one to change it." : undefined}
    >
      <Panel>{form}</Panel>
    </PageSection>
  );
}
