"use client";

// The sign-in form. The password goes through this server to the agent's
// /login, which answers with its own httpOnly cookie — nothing about the
// sign-in is ever visible to script. On success the browser lands where the
// proxy sent it from. The desktop's login screen has its own ground and
// heading, and takes the fields alone (SignInFields).
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Door } from "./door";

export function SignInForm({ next, unreachable }: { next: string; unreachable: string | null }) {
  return (
    <Door>
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Sign in</CardTitle>
          <CardDescription>You stay signed in on this browser.</CardDescription>
        </CardHeader>
        <CardContent>
          <SignInFields next={next} unreachable={unreachable} />
        </CardContent>
      </Card>
    </Door>
  );
}

/** The username, the password and the button, with no frame of their own. */
export function SignInFields({ next, unreachable }: { next: string; unreachable: string | null }) {
  const router = useRouter();
  const id = useId();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(unreachable);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/agent/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    }).catch(() => null);
    if (!res) {
      setError("cannot reach the agent — is it running?");
      return setBusy(false);
    }
    if (res.ok) {
      router.replace(next);
      router.refresh();
      return;
    }
    const body = await res.json().catch(() => ({}));
    setError(typeof body?.message === "string" ? body.message : typeof body?.detail === "string" ? body.detail : `sign-in failed (HTTP ${res.status})`);
    setBusy(false);
  };

  // suppressHydrationWarning (form and fields): a password manager stamps its
  // own attributes here before React hydrates.
  return (
    <form onSubmit={submit} className="grid gap-4" suppressHydrationWarning>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-u`}>Username</Label>
        <Input
          id={`${id}-u`}
          suppressHydrationWarning
          type="text"
          autoComplete="username"
          autoFocus
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-p`}>Password</Label>
        <Input
          id={`${id}-p`}
          suppressHydrationWarning
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </div>
      {error ? (
        <p role="alert" className="text-ui text-danger">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={busy || !username || !password}>
        <Icons.SignIn /> {busy ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
