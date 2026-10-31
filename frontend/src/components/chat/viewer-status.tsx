"use client";

// The two states every file view shares while its bytes are not on screen
// yet: loading, and could-not.
import { Working } from "@/components/motion";

export function Loading({ label }: { label: string }) {
  return (
    <p className="flex items-center justify-center gap-2 px-4 py-12 text-sm text-muted-foreground" aria-live="polite">
      <Working className="size-4" />
      {label}
    </p>
  );
}

export function Failed({ label }: { label: string }) {
  return <p className="px-4 py-12 text-center text-sm text-danger">{label}</p>;
}
