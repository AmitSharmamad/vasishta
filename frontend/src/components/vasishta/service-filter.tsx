"use client";

// The catalog filter. Submitting navigates: `?q=` is the whole state of the
// list, so a filtered view is shareable and the back button walks it. Every
// submit starts a fresh page.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function ServiceFilter({
  initial = "",
  base = "/services",
  placeholder = "Filter by name, type or status",
  className = "",
  keep = {},
  label = "Filter services",
}: {
  /** The field's accessible name. */
  label?: string;
  initial?: string;
  /** Where a submit lands — `/services`, which reads `?q=` and pages the catalog. */
  base?: string;
  placeholder?: string;
  className?: string;
  /** Other params the list holds (a filter chip) — carried through a submit. */
  keep?: Record<string, string>;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);

  const go = (q: string) => {
    const params = new URLSearchParams(keep);
    const trimmed = q.trim();
    if (trimmed) params.set("q", trimmed);
    const query = params.toString();
    router.push(query ? `${base}?${query}` : base);
  };

  // suppressHydrationWarning, on the form and on the field: a phone's password
  // manager stamps both (__gcruniqueid) before React hydrates, and the flag
  // covers only the element it sits on; none of it is a mismatch of ours.
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        go(draft);
      }}
      suppressHydrationWarning
      className={cn("relative flex items-center", className)}
    >
      <Icons.Search
        aria-hidden
        className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
      />
      <Input
        name="q"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        autoComplete="off"
        spellCheck={false}
        aria-label={label}
        placeholder={placeholder}
        suppressHydrationWarning
        className="pr-9 pl-9"
      />
      {draft ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={() => {
            setDraft("");
            go("");
          }}
          aria-label="Clear filter"
          className="absolute right-1.5 text-muted-foreground"
        >
          <Icons.Close />
        </Button>
      ) : null}
    </form>
  );
}
