// One world tool's page, as the user drives it by hand: /tools/rest,
// /tools/bash … The tool's own interface sits under the shared header; an
// unknown name is a 404.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { TOOLS, toolNamed } from "@/components/tools/catalog";
import { RestTool } from "@/components/tools/rest";
import { BashTool } from "@/components/tools/bash";
import { PythonTool } from "@/components/tools/python";
import { WebhookTool } from "@/components/tools/webhook";
import { InstallTool } from "@/components/tools/install";
import { UninstallTool } from "@/components/tools/uninstall";
import { UpdateTool } from "@/components/tools/update";

type Params = { tool: string };

const FACES: Record<string, () => React.ReactNode> = {
  rest: RestTool,
  bash: BashTool,
  python: PythonTool,
  webhook: WebhookTool,
  install: InstallTool,
  uninstall: UninstallTool,
  update: UpdateTool,
};

export function generateStaticParams(): Params[] {
  return TOOLS.map((t) => ({ tool: t.name }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const entry = toolNamed((await params).tool);
  return entry ? { title: `${entry.title} · Tools · Vasishta`, description: entry.line } : {};
}

export default async function ToolPage({ params }: { params: Promise<Params> }) {
  const entry = toolNamed((await params).tool);
  const Face = entry ? FACES[entry.name] : undefined;
  if (!entry || !Face) notFound();
  return (
    <Page>
      <PageHeader
        back={{ href: "/tools", label: "Tools" }}
        title={entry.title}
      />
      <PageBody>
        <Face />
      </PageBody>
    </Page>
  );
}
