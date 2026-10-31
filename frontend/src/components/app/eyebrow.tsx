// The small label — 12px sans, medium, muted. It names a parent or a group;
// it is never an overline, never uppercase, never tracked. (Kept under its
// old name so nothing moves; the look is the one `.label-sm` setting.)
import { cn } from "@/lib/utils";

export function Eyebrow({ className, children, ...props }: React.ComponentProps<"p">) {
  return (
    <p className={cn("label-sm", className)} {...props}>
      {children}
    </p>
  );
}
