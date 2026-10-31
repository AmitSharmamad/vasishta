// One document, as its own page — the result a search click lands on, by the
// id search shows. `?q=&page=` remembers the results it came from, so the
// breadcrumb's "Search" returns to the exact page.
import type { Metadata } from "next";
import { document, AgentError } from "@/lib/agent";
import { searchHref } from "@/lib/search-url";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { EmptyState } from "@/components/app/empty-state";
import { DocView } from "@/components/vasishta/doc-view";

type Params = { id: string };
type Search = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { id } = await params;
  try {
    return { title: `${(await document(id)).key} · Vasishta` };
  } catch {
    return { title: `${id} · Vasishta` };
  }
}

export default async function DocPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<Search>;
}) {
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const q = one(search.q).trim();
  const page = Math.max(Number(one(search.page)) || 1, 1);
  const back = { href: q ? searchHref({ q, page }) : "/search", label: "Search" };

  let entry;
  try {
    entry = await document(id);
  } catch (error) {
    const message = error instanceof AgentError ? error.message : "the document could not be read";
    return (
      <Page>
        <PageHeader back={back} title={id} />
        <PageBody>
          <EmptyState
            title={
              <>
                No document <span className="font-mono">{id}</span>
              </>
            }
            description={message}
          />
        </PageBody>
      </Page>
    );
  }
  return (
    <Page>
      <PageHeader back={back} title={entry.key} />
      <PageBody>
        <div className="max-w-3xl">
          <DocView entry={entry} />
        </div>
      </PageBody>
    </Page>
  );
}
