// Install as a batch: one row per service — its name and the path of its
// OpenAPI document — the tool that reaches them, and a dry run that checks the
// batch without putting anything in the world. You confirm before it lands.
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/app/empty-state";
import { Hint, Pairs, Panel } from "./parts";

export function InstallTool() {
  return (
    <div className="grid gap-4">
      <Panel title="Services">
        <Pairs noun="service" keyLabel="Service" keyHolder="github" valueLabel="OpenAPI document" valueHolder="path to its OpenAPI document" />
        <Hint className="mt-2">Use lowercase letters, numbers, hyphens or underscores.</Hint>
      </Panel>
      <Panel title="How the agent calls them">
        <div className="flex flex-wrap items-end gap-6">
          <div className="grid gap-1.5">
            <Label htmlFor="install-tool">Tool</Label>
            <Select defaultValue="rest">
              <SelectTrigger id="install-tool" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="rest">REST</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2 pb-1.5">
            <Switch id="install-dry-run" />
            <Label htmlFor="install-dry-run">Dry run</Label>
          </div>
        </div>
      </Panel>
      <Panel title="Results">
        <EmptyState
          icon={Icons.Services}
          title="Nothing installed yet"
          description="Each service shows here as installed, or why it wasn’t."
          className="py-2"
        />
      </Panel>
      <div className="flex items-center justify-end gap-3">
        <Hint>You’ll confirm before anything is installed.</Hint>
        <Button type="button">
          Install
        </Button>
      </div>
    </div>
  );
}
