// What every tool page is built from: a titled panel, a row of key and value
// fields with room for one more, and a quiet line under a field. Layout only;
// nothing here holds state or calls the server.
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function Panel({
  title,
  aside,
  className,
  children,
}: {
  title?: React.ReactNode;
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("rounded-lg border border-border bg-card", className)}>
      {title || aside ? (
        <div className="flex min-h-10 items-center gap-3 border-b border-border px-4 py-2">
          {title ? <h2 className="text-ui font-medium text-foreground">{title}</h2> : null}
          {aside ? <div className="ml-auto flex items-center gap-2">{aside}</div> : null}
        </div>
      ) : null}
      <div className="p-4">{children}</div>
    </section>
  );
}

/** Name and value rows: the two labels once, above the columns (labels on
 *  top, as every form here); real examples as the placeholders. */
export function Pairs({
  keyLabel = "Name",
  valueLabel = "Value",
  keyHolder = "name",
  valueHolder = "value",
  rows = 1,
  noun,
}: {
  keyLabel?: string;
  valueLabel?: string;
  keyHolder?: string;
  valueHolder?: string;
  rows?: number;
  noun: string;
}) {
  const id = noun.replace(/\W+/g, "-");
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_2rem] gap-2 text-ui font-medium text-foreground" aria-hidden>
        <span id={`${id}-key`}>{keyLabel}</span>
        <span id={`${id}-value`}>{valueLabel}</span>
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_2rem] items-center gap-2">
          <Input placeholder={keyHolder} aria-label={`${keyLabel} ${i + 1}`} className="font-mono text-xs" />
          <Input placeholder={valueHolder} aria-label={`${valueLabel} ${i + 1}`} className="font-mono text-xs" />
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove this ${noun}`}>
            <Icons.Close aria-hidden />
          </Button>
        </div>
      ))}
      <div>
        <Button type="button" variant="ghost" size="sm">
          <Icons.Add aria-hidden />
          Add {noun}
        </Button>
      </div>
    </div>
  );
}

export function Hint({ className, children }: { className?: string; children: React.ReactNode }) {
  return <p className={cn("text-xs leading-5 text-muted-foreground", className)}>{children}</p>;
}
