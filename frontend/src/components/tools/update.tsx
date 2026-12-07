// Update as a batch: one row per installed service — its name and the path of
// its new OpenAPI document — the tool that reaches them, and a dry run that
// counts what would change without writing anything. Only the operations
// change; the sign-in and the saved credentials stay. You confirm before it lands.
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/app/empty-state";
import { Hint, Pairs, Panel } from "./parts";

export function UpdateTool() {
  return (
    <div className="grid gap-4">
      <Panel title="Services">
        <Pairs noun="service" keyLabel="Service" keyHolder="github" valueLabel="OpenAPI document" valueHolder="path to its new OpenAPI document" />
        <Hint className="mt-2">Name services that are already installed.</Hint>
      </Panel>
      <Panel title="How the agent calls them">
        <div className="flex flex-wrap items-end gap-6">
          <div className="grid gap-2">
            <Label htmlFor="update-tool">Tool</Label>
            <Select defaultValue="rest">
              <SelectTrigger id="update-tool" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="rest">REST</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2 pb-2">
            <Switch id="update-dry-run" />
            <Label htmlFor="update-dry-run">Dry run</Label>
          </div>
        </div>
      </Panel>
      <Panel title="Results">
        <EmptyState
          icon={Icons.Services}
          title="Nothing updated yet"
          description="Each service shows here with what was added, changed and dropped, or why it wasn’t updated."
          className="py-2"
        />
      </Panel>
      <div className="flex items-center justify-end gap-3">
        <Hint>You’ll confirm before anything is changed. The sign-in and your saved credentials stay as they are.</Hint>
        <Button type="button">
          Update
        </Button>
      </div>
    </div>
  );
}
