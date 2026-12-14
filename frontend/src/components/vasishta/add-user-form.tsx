"use client";

// One more user, added by the admin: a username, a name and a password (12+)
// sent to the agent's POST /users through the /api/agent rewrite, as the
// sign-in form sends its own. The server refuses anyone but the admin and any
// username already signed up; the refusal shows here. On success the list above
// refreshes. There is no changing a password later, so the admin tells the
// user what they chose.
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const MIN_PASSWORD = 12;

export function AddUserForm() {
  const router = useRouter();
  const id = useId();
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const short = password.length > 0 && password.length < MIN_PASSWORD;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || short) return;
    setBusy(true);
    setError(null);
    setAdded(null);
    try {
      const res = await fetch("/api/agent/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, name, password }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        setAdded(username);
        setUsername("");
        setName("");
        setPassword("");
        router.refresh();
      } else {
        setError(typeof body?.message === "string" ? body.message : typeof body?.detail === "string" ? body.detail : `could not add the user (HTTP ${res.status})`);
      }
    } catch {
      setError("cannot reach the agent — is it running?");
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="grid gap-4 rounded-lg border border-border bg-card p-4 shadow-card" autoComplete="off">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-2">
          <Label htmlFor={`${id}-e`}>Username</Label>
          <Input id={`${id}-e`} type="text" autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${id}-n`}>Name</Label>
          <Input id={`${id}-n`} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${id}-p`}>Password</Label>
          <Input
            id={`${id}-p`}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={short || undefined}
            required
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">At least {MIN_PASSWORD} characters. They sign in with this username and password, and cannot change it; tell them what you chose.</p>
      {error ? (
        <p role="alert" className="text-ui text-danger">
          {error}
        </p>
      ) : null}
      {added ? (
        <p role="status" className="text-ui text-muted-foreground">
          {added} can sign in now.
        </p>
      ) : null}
      <div>
        <Button type="submit" disabled={busy || !username || !name || !password || short}>
          <Icons.User /> {busy ? "Adding…" : "Add user"}
        </Button>
      </div>
    </form>
  );
}
