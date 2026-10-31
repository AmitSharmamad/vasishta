// The two states a leaf shows when there is nothing to list: nothing matched
// (EmptyState) and the agent could not be reached (ErrorState). Both are
// quiet, centred, bordered, and say what to do next.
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
    <div className={cn("flex items-start gap-3 py-6", className)}>
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {description ? (
          <p className="mt-0.5 max-w-lg text-ui leading-5 text-muted-foreground">{description}</p>
        ) : null}
        {action ? <div className="mt-3 flex items-center gap-2">{action}</div> : null}
      </div>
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
    <div data-slot="error-state" className={cn("border-l-2 border-danger py-1 pl-4", className)} role="alert">
      <div className="flex items-start gap-3">
        <Icons.Disconnected className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{title}</p>
          <p className="mt-1 text-sm text-muted-foreground">{message}</p>
          <p data-slot="error-hint" className="mt-2 font-mono text-xs text-muted-foreground">
            {hint ?? (
              <>
                The agent&rsquo;s server should be at{" "}
                <code className="rounded-sm bg-secondary px-1 py-0.5 text-foreground">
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
