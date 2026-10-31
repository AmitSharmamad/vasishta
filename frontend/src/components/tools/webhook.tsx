// A webhook as the user sets one up: the service and a label, what each
// event does — a message to the user, or code run with the event in $EVENT
// under a permission mode — and the service's own create-webhook call. The
// server places our address and the signing secret in that call, asks first,
// and waits for the vendor's handshake.
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Hint, Pairs, Panel } from "./parts";

const MODES = [
  { value: "manual", label: "Manual: ask before every call" },
  { value: "auto", label: "Auto: ask only before changes" },
];

function Who() {
  return (
    <Panel title="Listen to">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="webhook-service">Service</Label>
          <Select defaultValue="">
            <SelectTrigger id="webhook-service" className="w-full">
              <SelectValue placeholder="Choose a service" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none" disabled>
                No services yet
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="webhook-label">Label</Label>
          <Input id="webhook-label" placeholder="new issues on my repo" />
          <Hint>One webhook per label.</Hint>
        </div>
      </div>
    </Panel>
  );
}

function Outcome() {
  return (
    <Panel title="On each event">
      <Tabs defaultValue="notify">
        <TabsList>
          <TabsTrigger value="notify">Notify me</TabsTrigger>
          <TabsTrigger value="action">Run code</TabsTrigger>
        </TabsList>
        <TabsContent value="notify" className="grid gap-1.5 pt-3">
          <Label htmlFor="webhook-message">Message</Label>
          <Textarea
            id="webhook-message"
            rows={3}
            placeholder="A new issue was opened."
          />
        </TabsContent>
        <TabsContent value="action" className="grid gap-4 pt-3">
          <div className="grid gap-1.5">
            <Label htmlFor="webhook-code">Code</Label>
            <Textarea
              id="webhook-code"
              rows={8}
              spellCheck={false}
              placeholder={
                'import json, os\nevent = json.loads(os.environ["EVENT"])\nprint(json.dumps({"done": True}))'
              }
              className="font-mono text-xs"
            />
            <Hint>
              The event arrives as JSON in $EVENT. The last line you print
              decides what happens next: done, or notify.
            </Hint>
          </div>
          <div className="grid gap-1.5 sm:max-w-sm">
            <Label htmlFor="webhook-mode">Permission</Label>
            <Select defaultValue="manual">
              <SelectTrigger id="webhook-mode">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODES.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </TabsContent>
      </Tabs>
    </Panel>
  );
}

function Registration() {
  return (
    <Panel title="Register with the service">
      <div className="grid gap-3 sm:grid-cols-[7rem_minmax(0,1fr)]">
        <div className="grid gap-1.5">
          <Label htmlFor="webhook-method">Method</Label>
          <Select defaultValue="POST">
            <SelectTrigger
              id="webhook-method"
              className="w-full font-mono text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["POST", "PUT", "PATCH"].map((m) => (
                <SelectItem key={m} value={m} className="font-mono text-xs">
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor="webhook-endpoint">Endpoint</Label>
          <Input
            id="webhook-endpoint"
            placeholder="/repos/{owner}/{repo}/hooks"
            className="font-mono text-xs"
          />
        </div>
      </div>
      <Tabs defaultValue="path" className="mt-4">
        <TabsList>
          <TabsTrigger value="path">Path</TabsTrigger>
          <TabsTrigger value="query">Query</TabsTrigger>
          <TabsTrigger value="headers">Headers</TabsTrigger>
          <TabsTrigger value="body">Body</TabsTrigger>
        </TabsList>
        <TabsContent value="path" className="pt-3">
          <Pairs
            noun="path parameter"
            keyLabel="Placeholder"
            keyHolder="owner"
            valueHolder="octocat"
          />
        </TabsContent>
        <TabsContent value="query" className="pt-3">
          <Pairs
            noun="query parameter"
            keyHolder="events"
            valueHolder="issues"
          />
        </TabsContent>
        <TabsContent value="headers" className="pt-3">
          <Pairs
            noun="header"
            keyLabel="Header"
            keyHolder="Accept"
            valueHolder="application/json"
          />
        </TabsContent>
        <TabsContent value="body" className="grid gap-1.5 pt-3">
          <Label htmlFor="webhook-body">Body</Label>
          <Textarea
            id="webhook-body"
            rows={6}
            spellCheck={false}
            placeholder={"{\n  \n}"}
            className="font-mono text-xs"
          />
        </TabsContent>
      </Tabs>
      <Hint className="mt-3">
        We add our address and signing secret for you. Leave it empty if the
        service has no such call.
      </Hint>
    </Panel>
  );
}

export function WebhookTool() {
  return (
    <div className="grid gap-4">
      <Who />
      <Outcome />
      <Registration />
      <div className="flex items-center justify-end gap-3">
        <Hint>
          You&rsquo;ll confirm first, then we wait for the service to reply.
        </Hint>
        <Button type="button">
          Create webhook
        </Button>
      </div>
    </div>
  );
}
