"use client";

// The two states every file view shares while its bytes are not on screen
// yet: loading, and could-not.
import { Working } from "@/components/motion";
import { Icons } from "@/lib/icons";

export function Loading({ label }: { label: string }) {
  return (
    <p className="flex items-center justify-center gap-2 px-4 py-12 text-ui text-muted-foreground" aria-live="polite">
      <Working className="size-4" />
      {label}
    </p>
  );
}

/** The file could not be shown: one centred line under a tile, announced as it appears. */
export function Failed({ label }: { label: string }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <span className="grid size-10 place-items-center rounded-lg bg-danger/12 text-danger [&_svg]:size-5">
        <Icons.Error aria-hidden />
      </span>
      <p className="max-w-md text-ui text-balance text-foreground">{label}</p>
    </div>
  );
}
