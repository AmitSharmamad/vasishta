// Uninstall as a batch: the installed services to take out, each a row with
// a checkbox, then one confirm. Each comes back removed, or refused with the
// reason.
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/app/empty-state";
import { Hint, Panel } from "./parts";

export function UninstallTool() {
  return (
    <div className="grid gap-4">
      <Panel title="Installed services">
        <div className="relative">
          <Icons.Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input placeholder="Filter services" className="pl-8" />
        </div>
        <EmptyState
          icon={Icons.Services}
          title="No services yet"
          description="Pick the services to remove."
          className="pt-4 pb-0"
        />
      </Panel>
      <Panel title="Results">
        <Hint>Each service shows here as removed, or why it wasn’t.</Hint>
      </Panel>
      <div className="flex items-center justify-end gap-3">
        <Hint>You’ll confirm before anything is removed.</Hint>
        <Button type="button" variant="destructive">
          Uninstall
        </Button>
      </div>
    </div>
  );
}
