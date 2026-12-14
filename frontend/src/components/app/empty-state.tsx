// The two states a leaf shows when there is nothing to list: nothing matched
// (EmptyState) and the agent could not be reached (ErrorState). Both are
// quiet and centred, a tile above the words, and say what to do next.
import { Icons, type IconType } from "@/lib/icons";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon = Icons.Empty,
  title,
  description,
  action,
  className,
}: {
  icon?: IconType;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-3 py-10 text-center", className)}>
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary [&_svg]:size-5">
        <Icon aria-hidden />
      </span>
      <div className="flex min-w-0 max-w-md flex-col items-center gap-1">
        <p className="text-read font-medium text-balance text-foreground">{title}</p>
        {description ? <p className="text-ui text-balance text-muted-foreground">{description}</p> : null}
      </div>
      {action ? <div className="mt-1 flex items-center gap-2">{action}</div> : null}
    </div>
  );
}

/** The agent is down or refused: the message, and where it was expected. */
export function ErrorState({
  title = "Couldn’t reach the agent’s server.",
  message,
  hint,
  action,
  className,
}: {
  title?: React.ReactNode;
  message: React.ReactNode;
  /** The "what to do" line; defaults to where the agent's server is expected. */
  hint?: React.ReactNode;
  /** The way back, under the message: Try again. */
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div data-slot="error-state" className={cn("flex flex-col items-center gap-3 py-10 text-center", className)} role="alert">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-danger/12 text-danger [&_svg]:size-5">
        <Icons.Disconnected aria-hidden />
      </span>
      <div className="flex min-w-0 max-w-md flex-col items-center">
        <div className="min-w-0">
          <p className="text-read font-medium text-balance text-foreground">{title}</p>
          <p className="mt-1 text-ui text-balance text-muted-foreground">{message}</p>
          <p data-slot="error-hint" className="mt-2 font-mono text-xs text-muted-foreground">
            {hint ?? (
              <>
                The agent&rsquo;s server should be at{" "}
                <code className="rounded-sm bg-secondary px-1 py-1 text-foreground">
                  {process.env.VASISHTA_AGENT_URL ?? "http://127.0.0.1:8000"}
                </code>
                . Set VASISHTA_AGENT_URL to change it.
              </>
            )}
          </p>
          {action ? <div className="mt-3 flex items-center gap-2">{action}</div> : null}
        </div>
      </div>
    </div>
  );
}
