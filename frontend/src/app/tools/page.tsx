// The tools leaf: the world's client tools the user can drive by hand (the
// same six the agent calls) on the settings section shape, in two groups by
// what they act on: the services in the world, and the sandbox. A row opens
// the tool's own page; its right-click menu opens it here or in a new window,
// or copies its name.
import type { Metadata } from "next";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { RecordList, RecordRow } from "@/components/app/record-list";
import { LinkMenu } from "@/components/app/link-menu";
import { SettingsSection } from "@/components/app/settings-section";
import { TOOLS } from "@/components/tools/catalog";

const TAGLINE = "The tools the agent uses, for you to run by hand.";

export const metadata: Metadata = {
  title: "Tools · Settings · Vasishta",
  description: TAGLINE,
};

const GROUPS: { id: string; title: string; description: string; names: string[] }[] = [
  { id: "services", title: "Services", description: "Add, remove, call and listen to your services.", names: ["install", "uninstall", "rest", "webhook"] },
  { id: "sandbox", title: "Sandbox", description: "Run code where the agent does, with no network access.", names: ["bash", "python"] },
];

export default function ToolsPage() {
  return (
    <Page>
      <PageHeader title="Tools" />
      <PageBody>
        <div className="grid gap-10">
          {GROUPS.map((group) => (
            <SettingsSection key={group.id} id={group.id} title={group.title} description={group.description}>
              <RecordList label={group.title}>
                {TOOLS.filter((t) => group.names.includes(t.name)).map(({ name, title, line, Icon }) => {
                  const href = `/tools/${name}`;
                  return (
                    <LinkMenu
                      key={name}
                      label={title}
                      items={[
                        { label: "Open", open: href, primary: true },
                        { label: "Open in new window", open: href, fresh: true },
                        "rule",
                        { label: "Copy name", copy: name },
                      ]}
                    >
                      <RecordRow href={href} icon={<Icon />} title={title} meta={line} />
                    </LinkMenu>
                  );
                })}
              </RecordList>
            </SettingsSection>
          ))}
        </div>
      </PageBody>
    </Page>
  );
}
