// One event as a row that opens: its type and when it came, what became of it,
// and, opened, what arrived and what the user was told. Shared by a webhook's
// page and a timer's; neither knows which sent it.
import type { EventRow } from "@/lib/agent";
import { Icons } from "@/lib/icons";
import { State } from "@/components/app/state";
import { LocalTime } from "@/components/vasishta/local-time";

const seconds = (iso: string): number => Math.floor(Date.parse(iso) / 1000);

/** The one word the payload adds to the type, when the sender gives one (GitHub's `action`). */
function detail(payload: Record<string, unknown>): string | null {
  const action = payload.action;
  return typeof action === "string" && action ? action : null;
}

export function EventFold({ row, told, open = false }: { row: EventRow; told: string | null; /** Opened from the start: the newest event. */ open?: boolean }) {
  const action = detail(row.payload);
  return (
    <li>
      <details className="group" open={open}>
        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 transition-colors hover:bg-wash [&::-webkit-details-marker]:hidden">
          <Icons.Disclose
            className="size-3.5 shrink-0 text-faint transition-transform duration-(--motion-2) group-open:rotate-180"
            aria-hidden
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-mono text-xs text-foreground">
              {row.type}
              {action ? <span className="text-muted-foreground"> · {action}</span> : null}
            </span>
            <span className="block text-ui text-muted-foreground">
              <LocalTime seconds={seconds(row.received_at)} relative />
              {told ? <span className="text-faint"> · {told}</span> : null}
            </span>
          </span>
          <State state={row.state} />
        </summary>
        {/* What arrived, on the field under its row: no band, no second border. */}
        <div className="px-4 pb-4">
          {row.error ? <p className="mb-2 text-ui break-words text-danger">{row.error}</p> : null}
          <pre className="max-h-96 overflow-auto rounded-md bg-field px-3 py-2 font-mono text-xs leading-5 text-foreground">
            {JSON.stringify(row.payload, null, 2)}
          </pre>
        </div>
      </details>
    </li>
  );
}
