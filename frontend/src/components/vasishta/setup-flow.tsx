"use client";

// First run, one step: the admin, at the username the server reserves, with a name
// and a password (12+), made by the agent's /setup, which signs them in on the
// spot with its cookie.
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Door } from "./door";

const MIN_PASSWORD = 12;

export function SetupFlow({ unreachable, admin }: { unreachable: string | null; admin: string }) {
  const router = useRouter();
  const finish = () => {
    router.replace("/chat/new");
    router.refresh();
  };
  return (
    <Door>
      <CreateAdmin unreachable={unreachable} admin={admin} onDone={finish} />
    </Door>
  );
}

function CreateAdmin({ unreachable, admin, onDone }: { unreachable: string | null; admin: string; onDone: () => void }) {
  const id = useId();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(unreachable);
  const short = password.length > 0 && password.length < MIN_PASSWORD;
  const mismatch = confirm.length > 0 && confirm !== password;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || short || mismatch) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/agent/setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: admin, name, password }),
    }).catch(() => null);
    if (!res) {
      setError("cannot reach the agent — is it running?");
      return setBusy(false);
    }
    if (res.ok) return onDone();
    const body = await res.json().catch(() => ({}));
    setError(typeof body?.message === "string" ? body.message : typeof body?.detail === "string" ? body.detail : `setup failed (HTTP ${res.status})`);
    setBusy(false);
  };

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>Create the admin</CardTitle>
        <CardDescription>
          There is no user yet. The admin is made first, at the reserved username, and signs in as they are created.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {/* suppressHydrationWarning (form and fields): a password manager
            stamps its own attributes here before React hydrates. */}
        <form onSubmit={submit} className="grid gap-4" suppressHydrationWarning>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-e`}>Username</Label>
            <Input id={`${id}-e`} suppressHydrationWarning type="text" autoComplete="username" value={admin} readOnly />
            <p className="text-xs text-muted-foreground">Reserved for the admin on the server.</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-u`}>Name</Label>
            <Input id={`${id}-u`} suppressHydrationWarning autoComplete="name" autoFocus value={name} onChange={(e) => setName(e.target.value)} required pattern="[A-Za-z0-9_-]{1,64}" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-p`}>Password</Label>
            <Input id={`${id}-p`} suppressHydrationWarning type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={MIN_PASSWORD} aria-invalid={short || undefined} />
            <p className="text-xs text-muted-foreground">{MIN_PASSWORD} characters or more.</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-c`}>Confirm</Label>
            <Input id={`${id}-c`} suppressHydrationWarning type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required aria-invalid={mismatch || undefined} />
          </div>
          {error ? (
            <p role="alert" className="text-ui text-danger">{error}</p>
          ) : mismatch ? (
            <p className="text-ui text-danger">The passwords don&rsquo;t match.</p>
          ) : null}
          <Button type="submit" disabled={busy || !admin || !name || !password || short || mismatch}>
            <Icons.Permission /> {busy ? "Creating…" : "Create and sign in"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
