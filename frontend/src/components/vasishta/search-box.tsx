"use client";

// The one composer of the search leaf, in both its sizes: the cold page's
// pill and the results bar's field. Submitting navigates — the URL is the
// whole state of this page, so a query is shareable and the back button walks
// the searches. Enter submits; there is no button to press.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** The value as an https link when it reads as one (a scheme, or a host like
 *  docs.stripe.com/api with no spaces), else null. */
function asLink(value: string): string | null {
  if (/^https?:\/\//i.test(value)) return value;
  if (/\s/.test(value) || !/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/\S*)?$/i.test(value)) return null;
  return `https://${value}`;
}

export function SearchBox({
  initial = "",
  autoFocus = false,
  size = "default",
  className = "",
  action = "/search",
  name = "q",
  placeholder = "Search what your services can do",
  ariaLabel = "Search service docs",
  linkParam,
}: {
  initial?: string;
  autoFocus?: boolean;
  /** `lg` is the cold page's field; `default` sits in the results bar. */
  size?: "default" | "lg";
  className?: string;
  /** Where a submit lands — `/search` (default) or `/web`. */
  action?: string;
  /** The query param the target leaf reads. */
  name?: string;
  placeholder?: string;
  ariaLabel?: string;
  /** One field for words or a link, like a browser's address bar: a value
   *  that reads as a link goes to this param (Web's `url`), anything else to
   *  `name`. */
  linkParam?: string;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const large = size === "lg";

  return (
    <form
      role="search"
      action={action}
      onSubmit={(e) => {
        e.preventDefault();
        const value = draft.trim();
        if (!value) return;
        // Every submit starts at page one.
        const link = linkParam ? asLink(value) : null;
        const params = new URLSearchParams(link ? { [linkParam!]: link } : { [name]: value });
        router.push(`${action}?${params}`);
      }}
      className={cn("relative flex items-center", className)}
    >
      <Icons.Search
        aria-hidden
        className={cn(
          "pointer-events-none absolute size-4 text-muted-foreground",
          large ? "left-4" : "left-3",
        )}
      />
      <Input
        name={name}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        autoFocus={autoFocus}
        autoComplete="off"
        spellCheck={false}
        aria-label={ariaLabel}
        placeholder={placeholder}
        className={cn("pr-9", large ? "h-11 rounded-full pl-11" : "pl-9")}
      />
      {draft ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={() => setDraft("")}
          aria-label="Clear search"
          className={cn("absolute text-muted-foreground", large ? "right-3 rounded-full" : "right-1.5")}
        >
          <Icons.Close />
        </Button>
      ) : null}
    </form>
  );
}
