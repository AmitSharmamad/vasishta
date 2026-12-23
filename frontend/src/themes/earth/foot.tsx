"use client";

// The field at the foot while you look from outside: it finds a chat or a window by its name.
import type { RefObject } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function Foot({ field, out, typed, none, onType }: { field: RefObject<HTMLInputElement | null>; out: boolean; typed: string; none: boolean; onType: (typed: string) => void }) {
  return (
    <div data-earth-foot data-os-system className={cn("absolute bottom-5 left-1/2 flex h-12 w-[min(30rem,calc(100%-2rem))] -translate-x-1/2 items-center gap-1 rounded-xl px-2", !out && "pointer-events-none opacity-0")}>
      <Input ref={field} value={typed} onChange={(event) => onType(event.target.value)} aria-label="Find in your work" placeholder="Find a chat or a window" className="h-10 flex-1 border-transparent bg-transparent px-4 text-base shadow-none dark:bg-transparent" />
      {none ? (
        <p role="status" className="shrink-0 px-2 text-ui text-muted-foreground">
          Nothing has that name.
        </p>
      ) : null}
    </div>
  );
}
