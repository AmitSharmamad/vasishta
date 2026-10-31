// The settings pages' one section shape: a name and one short line, then the
// controls or values under them, in one readable column (max 768px) beside the
// settings nav, the way GitHub, Linear and Vercel lay out settings. Sections
// are spaced, never ruled. `SettingsGroup` names a run of sections
// (the console's own, the server's) once, instead of on every section.
import { cn } from "@/lib/utils";

export function SettingsSection({
  title,
  description,
  id,
  level = 2,
  className,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  id?: string;
  /** 3 inside a SettingsGroup, whose name is the h2. */
  level?: 2 | 3;
  className?: string;
  children: React.ReactNode;
}) {
  const heading = id ? `${id}-title` : undefined;
  const Heading = level === 3 ? "h3" : "h2";
  return (
    <section
      id={id}
      aria-labelledby={heading}
      className={cn("grid max-w-3xl scroll-mt-24 gap-3", className)}
    >
      <div className="min-w-0">
        <Heading id={heading} className="text-sm font-medium text-foreground">
          {title}
        </Heading>
        {description ? <p className="mt-1 text-ui text-muted-foreground">{description}</p> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

/** A run of sections under one name, with the one line that holds for all of them. */
export function SettingsGroup({
  title,
  note,
  children,
}: {
  title: React.ReactNode;
  note?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-16 max-w-3xl first:mt-0">
      <div className="mb-8">
        <h2 className="text-base font-medium text-foreground">{title}</h2>
        {note ? <p className="mt-1 text-ui text-muted-foreground">{note}</p> : null}
      </div>
      <div className="grid gap-10">{children}</div>
    </div>
  );
}

/** Read-only values on one card, a row each: the label, the value, and a copy
 *  button where the value is something you would paste elsewhere. */
export function ValueList({ children }: { children: React.ReactNode }) {
  return (
    <dl className="divide-y divide-border rounded-lg border border-border bg-card shadow-card">{children}</dl>
  );
}

export function ValueRow({
  label,
  children,
  action,
}: {
  label: React.ReactNode;
  children: React.ReactNode;
  /** A copy button, shown on the row's hover or focus (always on touch). */
  action?: React.ReactNode;
}) {
  return (
    <div className="group/value flex min-h-11 items-center gap-4 px-4 py-2 max-sm:flex-col max-sm:items-stretch max-sm:gap-0.5 max-sm:py-2.5">
      <dt className="w-32 shrink-0 text-ui text-muted-foreground max-sm:w-auto max-sm:text-xs">{label}</dt>
      <dd className="flex min-w-0 flex-1 items-center gap-4 text-ui text-foreground">
        <span className="min-w-0 flex-1 break-all">{children}</span>
        {action ? (
          <span className="shrink-0 transition-opacity pointer-fine:opacity-0 pointer-fine:group-hover/value:opacity-100 pointer-fine:focus-within:opacity-100">
            {action}
          </span>
        ) : null}
      </dd>
    </div>
  );
}
