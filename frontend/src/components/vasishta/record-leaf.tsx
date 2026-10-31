// Shared frame for the record leaves — /memories, /reminders, and the admin
// leaves that read like them (/admin/settings). One Page with
// one PageHeader (name, a one-line tagline or the row count, actions) over a
// PageBody; nothing about the chrome is the leaf's own business. A plain
// component (no hooks), so a client console can wear it too when the header's
// action needs its state (the "New …" button).
import type { ReactNode } from "react";
import { Page, PageBody, PageHeader } from "@/components/app/page";

export function RecordLeaf({
  name,
  tagline,
  actions,
  toolbar,
  children,
}: {
  name: string;
  tagline: string;
  actions?: ReactNode;
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Page>
      <PageHeader title={name} description={tagline} actions={actions} toolbar={toolbar} />
      <PageBody>{children}</PageBody>
    </Page>
  );
}
