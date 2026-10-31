// The notebook cell: the code in its input block, the output under it —
// stdout, stderr apart — and the files the run wrote under $OUT as tiles.
// The sandbox has no network.
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Hint, Panel } from "./parts";

export function PythonTool() {
  return (
    <div className="grid gap-4">
      <section className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex min-h-10 items-center gap-2 border-b border-border px-4 py-2">
          <Icons.FileCode className="size-3.5 text-muted-foreground" aria-hidden />
          <span className="text-ui text-foreground">Python</span>
          <span className="text-ui text-muted-foreground">in the sandbox · no network</span>
          <Button type="button" size="sm" className="ml-auto">
            Run
          </Button>
        </div>
        <div className="grid grid-cols-[2.75rem_1fr] bg-inset/50">
          <span className="pt-3 pr-2 text-right font-mono text-xs leading-6 text-faint" aria-hidden>
            In
          </span>
          <Textarea
            aria-label="Code"
            spellCheck={false}
            rows={10}
            placeholder={'print("hello")'}
            className="min-h-48 resize-y bg-transparent py-3 pr-4 font-mono text-ui leading-6 text-foreground rounded-none border-0 pl-0 shadow-none focus-visible:ring-0 md:text-ui placeholder:text-faint"
          />
        </div>
        <div className="grid grid-cols-[2.75rem_1fr] border-t border-border">
          <span className="pt-3 pr-2 text-right font-mono text-xs leading-6 text-faint" aria-hidden>
            Out
          </span>
          <p className="py-3 pr-4 font-mono text-xs leading-6 text-faint">Output appears here.</p>
        </div>
      </section>
      <Panel title="Files">
        <Hint>Files the code saves to $OUT show up here.</Hint>
      </Panel>
    </div>
  );
}
