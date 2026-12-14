// A filter or a search: the field with the search glyph inside on the left, 32px high, or the
// 44px pill a page's main search is. Anything given as children (a clear button, a key hint)
// sits at its right end. Every prop but these goes to the field itself.
import type { ComponentProps, ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";

export function SearchField({
  large = false,
  className,
  wrapClassName,
  children,
  ...props
}: ComponentProps<typeof Input> & { large?: boolean; wrapClassName?: string; children?: ReactNode }) {
  return (
    <span className={cn("relative flex items-center", wrapClassName)}>
      <Icons.Search
        aria-hidden
        className={cn("pointer-events-none absolute top-1/2 -translate-y-1/2 text-faint", large ? "left-4 size-4" : "left-2.5 size-3.5")}
      />
      <Input {...props} className={cn(large ? "h-11 rounded-full pl-11 text-read" : "h-8 pl-8", className)} />
      {children}
    </span>
  );
}
