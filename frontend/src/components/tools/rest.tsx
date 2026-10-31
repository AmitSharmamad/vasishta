// The REST client: find an operation in your own words, read its contract,
// and the request fills from it — the service, the method, the endpoint with
// its placeholders, then path, query, headers and body. The response comes
// back whole under it: status, headers, body. Credentials never appear here;
// the server attaches them.
import { Icons } from "@/lib/icons";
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
import { EmptyState } from "@/components/app/empty-state";
import { Hint, Pairs, Panel } from "./parts";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

function Finder() {
  return (
    <Panel title="Find an operation">
      <div className="relative">
        <Icons.Search
          className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          placeholder="What do you want to do? Try “list my open pull requests”"
          className="pl-8"
        />
      </div>
      <Hint className="mt-2">
        Pick one to see its docs and fill in the request below.
      </Hint>
    </Panel>
  );
}

/** The request's line: service, method, endpoint, each labelled above its
 *  field, and Send at the end, the same height as the fields. */
function RequestLine() {
  return (
    <div className="grid gap-3 sm:grid-cols-[10rem_7rem_minmax(0,1fr)_auto] sm:items-end">
      <div className="grid gap-1.5">
        <Label htmlFor="rest-service">Service</Label>
        <Select defaultValue="">
          <SelectTrigger id="rest-service" className="w-full">
            <SelectValue placeholder="Choose" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none" disabled>
              No services yet
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="rest-method">Method</Label>
        <Select defaultValue="GET">
          <SelectTrigger id="rest-method" className="w-full font-mono text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {METHODS.map((m) => (
              <SelectItem key={m} value={m} className="font-mono text-xs">
                {m}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid min-w-0 gap-1.5">
        <Label htmlFor="rest-endpoint">Endpoint</Label>
        <Input
          id="rest-endpoint"
          placeholder="/repos/{owner}/{repo}/pulls"
          className="font-mono text-xs"
        />
      </div>
      <Button type="button" size="lg">
        Send
      </Button>
    </div>
  );
}

function RequestParts() {
  return (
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
        <Hint className="mt-2">One value per placeholder in the endpoint.</Hint>
      </TabsContent>
      <TabsContent value="query" className="pt-3">
        <Pairs noun="query parameter" keyHolder="state" valueHolder="open" />
      </TabsContent>
      <TabsContent value="headers" className="pt-3">
        <Pairs
          noun="header"
          keyLabel="Header"
          keyHolder="Accept"
          valueHolder="application/json"
        />
        <Hint className="mt-2">
          Content-Type is always sent; other headers only if the service allows
          them. Your credentials are added for you.
        </Hint>
      </TabsContent>
      <TabsContent value="body" className="pt-3">
        <Label htmlFor="rest-body" className="mb-1.5">
          Body
        </Label>
        <Textarea
          id="rest-body"
          placeholder={"{\n  \n}"}
          rows={8}
          className="font-mono text-xs"
        />
        <Hint className="mt-2">
          Format follows Content-Type, JSON by default. Not used for GET or
          HEAD.
        </Hint>
      </TabsContent>
    </Tabs>
  );
}

function Response() {
  return (
    <Panel title="Response">
      <EmptyState
        icon={Icons.Rest}
        title="No response yet"
        description="Send the request to see the status, headers and body."
        className="py-2"
      />
    </Panel>
  );
}

export function RestTool() {
  return (
    <div className="grid gap-4">
      <Finder />
      <Panel title="Request">
        <RequestLine />
        <RequestParts />
      </Panel>
      <Response />
    </div>
  );
}
