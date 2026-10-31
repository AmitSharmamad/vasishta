// One document opened out: its id as the model sees it, what search matches
// on, and the content the agent reads, as the row holds them.
import type { Rendered } from "@/lib/agent";
import { MetaList } from "@/components/app/meta-list";
import { Prose } from "@/components/vasishta/markdown";

/** The content opened out: the row's JSON text pretty-printed in a fence. */
export function asMarkdown(content: string): string {
  return "```json\n" + JSON.stringify(JSON.parse(content), null, 2) + "\n```";
}

export function DocView({ entry }: { entry: Rendered }) {
  return (
    <article className="min-w-0">
      <MetaList items={[["ID", entry.id, { mono: true }]]} className="mb-6" />
      <p className="mb-6 text-ui leading-6 text-muted-foreground">{entry.searchable}</p>
      <Prose size="reading" source={asMarkdown(entry.content)} />
    </article>
  );
}
