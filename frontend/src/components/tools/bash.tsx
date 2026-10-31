// The terminal: one inset surface, the prompt and the script, the output
// after it. The sandbox has no network; the user's mounted folders sit above
// it read-only under /host, and what a run writes under $OUT comes back as
// files below.
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Hint, Panel } from "./parts";

export function BashTool() {
  return (
    <div className="grid gap-4">
      <section className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex min-h-10 flex-wrap items-center gap-2 border-b border-border px-4 py-2">
          <Icons.Bash className="size-3.5 text-muted-foreground" aria-hidden />
          <span className="text-ui text-foreground">sh</span>
          <span className="text-ui text-muted-foreground">in the sandbox · no network</span>
          <div className="ml-auto flex items-center gap-2">
            <Button type="button" variant="ghost" size="sm">
              <Icons.HostFolder aria-hidden />
              Mount a folder
            </Button>
            <Button type="button" size="sm">
              Run
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-4 py-2">
          <span className="text-xs text-muted-foreground">Can read</span>
          <span className="text-xs text-faint">no folders mounted</span>
        </div>
        <div className="bg-inset px-4 py-3">
          <div className="flex gap-2">
            <span className="font-mono text-ui leading-6 text-foreground select-none" aria-hidden>
              $
            </span>
            <Textarea
              aria-label="Script"
              spellCheck={false}
              rows={6}
              placeholder="ls /host"
              className="min-h-36 flex-1 resize-y bg-transparent font-mono text-ui leading-6 text-foreground rounded-none border-0 px-0 shadow-none focus-visible:ring-0 md:text-ui placeholder:text-faint"
            />
          </div>
          <div className="mt-2 border-t border-border/60 pt-2">
            <p className="font-mono text-xs leading-6 text-faint">Output appears here.</p>
          </div>
        </div>
      </section>
      <Panel title="Files">
        <Hint>Files the script saves to $OUT show up here.</Hint>
      </Panel>
    </div>
  );
}
